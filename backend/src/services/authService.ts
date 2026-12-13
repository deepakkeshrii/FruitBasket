import { hub } from '../realtime/hub.js';
import bcrypt from 'bcryptjs';
import type { Request } from 'express';
import type { z } from 'zod';
import { env } from '../config/env.js';
import { ROLES } from '../config/rbac.js';
import { execute, queryOne, withTransaction, pool } from '../db/pool.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { userRepository, mapAddress } from '../repositories/userRepository.js';
import type { AuthContext } from '../types/auth.js';
import { audit } from '../utils/audit.js';
import { AppError, badRequest, conflict, notFound, unauthorized } from '../utils/errors.js';
import { randomToken, sha256 } from '../utils/helpers.js';
import type {
  addressSchema,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
  wholesaleRegisterSchema,
} from '../validators/authValidators.js';

// A real bcrypt hash used to keep login timing similar whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-password', 10);

export const hashPassword = (plain: string) => bcrypt.hash(plain, env.BCRYPT_ROUNDS);

async function assertEmailFree(email: string) {
  if (await userRepository.findByEmail(email)) {
    throw conflict('An account with this email already exists. Try logging in instead.');
  }
}

async function createSession(userId: number, req: Request) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600 * 1000);
  await sessionRepository.create(pool, {
    idHash: sha256(token),
    userId,
    ip: req.ip ?? null,
    userAgent: req.get('user-agent') ?? null,
    expiresAt,
  });
  return { token, expiresAt };
}

export const authService = {
  /** Build the request auth context for a user (used right after login/registration). */
  async buildAuthContext(userId: number, sessionIdHash: string): Promise<AuthContext> {
    const user = await userRepository.findById(userId);
    if (!user) throw notFound('User not found.');
    const [{ roles, permissions, isStaff }, wholesale] = await Promise.all([
      sessionRepository.rolesAndPermissions(userId),
      queryOne<{ status: AuthContext['wholesaleStatus'] }>(pool, 'SELECT status FROM wholesale_profiles WHERE user_id = ?', [userId]),
    ]);
    return {
      userId,
      sessionId: sessionIdHash,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      roles,
      permissions,
      isStaff,
      wholesaleStatus: wholesale?.status ?? null,
    };
  },

  async registerRetail(input: z.infer<typeof registerSchema>) {
    await assertEmailFree(input.email);
    const passwordHash = await hashPassword(input.password);
    return withTransaction(async (conn) => {
      const userId = await userRepository.create(conn, { ...input, passwordHash });
      await userRepository.assignRoles(conn, userId, [ROLES.RETAIL_CUSTOMER]);
      await userRepository.createCustomerProfile(conn, userId);
      return userId;
    });
  },

  /**
   * Wholesale applicants get both customer roles. Until a wholesale manager approves the
   * application they shop at retail prices; afterwards their cart switches to the wholesale channel.
   */
  async registerWholesale(input: z.infer<typeof wholesaleRegisterSchema>) {
    await assertEmailFree(input.email);
    if (input.gstNumber) {
      const gstTaken = await queryOne(pool, 'SELECT user_id FROM wholesale_profiles WHERE gst_number = ?', [input.gstNumber]);
      if (gstTaken) throw conflict('This GSTIN is already registered with another wholesale account.');
    }
    const passwordHash = await hashPassword(input.password);
    return withTransaction(async (conn) => {
      const userId = await userRepository.create(conn, { ...input, passwordHash });
      await userRepository.assignRoles(conn, userId, [ROLES.RETAIL_CUSTOMER, ROLES.WHOLESALE_CUSTOMER]);
      await userRepository.createCustomerProfile(conn, userId);
      await execute(
        conn,
        `INSERT INTO wholesale_profiles (user_id, business_name, business_type, gst_number, business_address, city, state, pincode,
                                         expected_monthly_volume_kg)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId, input.businessName, input.businessType, input.gstNumber ?? null, input.businessAddress,
          input.city, input.state, input.pincode, input.expectedMonthlyVolumeKg ?? null,
        ],
      );
      return userId;
    });
  },

  async login(input: z.infer<typeof loginSchema>, req: Request) {
    const user = await userRepository.findByEmail(input.email);
    const ok = await bcrypt.compare(input.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) throw unauthorized('Incorrect email or password.');
    if (user.status !== 'active') {
      throw new AppError(403, 'This account has been suspended. Please contact support.', 'ACCOUNT_SUSPENDED');
    }
    const session = await createSession(user.id, req);
    await userRepository.touchLogin(user.id);
    return { userId: user.id, ...session };
  },

  /** Start a session for a freshly registered user. */
  startSession: createSession,

  async logout(sessionIdHash: string | undefined) {
    if (sessionIdHash) {
      await sessionRepository.delete(sessionIdHash);
      hub.closeSession(sessionIdHash);
    }
  },

  async me(auth: AuthContext) {
    const [profile, wholesale] = await Promise.all([
      userRepository.getCustomerProfile(auth.userId),
      queryOne<{ business_name: string; status: string; review_notes: string | null }>(
        pool,
        'SELECT business_name, status, review_notes FROM wholesale_profiles WHERE user_id = ?',
        [auth.userId],
      ),
    ]);
    return {
      id: auth.userId,
      email: auth.email,
      fullName: auth.fullName,
      phone: auth.phone,
      roles: auth.roles,
      permissions: [...auth.permissions].sort(),
      isStaff: auth.isStaff,
      channel: auth.roles.includes('wholesale_customer') && auth.wholesaleStatus === 'approved' ? 'wholesale' : 'retail',
      profile: profile
        ? {
            alternatePhone: profile.alternate_phone,
            dateOfBirth: profile.date_of_birth ?? null,
            newsletterOptIn: !!profile.newsletter_opt_in,
          }
        : null,
      wholesale: wholesale
        ? { businessName: wholesale.business_name, status: wholesale.status, reviewNotes: wholesale.review_notes }
        : null,
    };
  },

  async changePassword(auth: AuthContext, input: z.infer<typeof changePasswordSchema>, req: Request) {
    const user = await userRepository.findById(auth.userId);
    if (!user) throw notFound('User not found.');
    if (!(await bcrypt.compare(input.currentPassword, user.password_hash))) {
      throw badRequest('Current password is incorrect.', [{ path: 'currentPassword', message: 'Current password is incorrect.' }]);
    }
    const hash = await hashPassword(input.newPassword);
    await withTransaction(async (conn) => {
      await userRepository.updatePassword(conn, auth.userId, hash);
      // Sign out every other device; keep the current session.
      await sessionRepository.deleteForUser(conn, auth.userId, auth.sessionId);
      await audit(req, 'user.password_changed', 'user', auth.userId, undefined, conn);
    });
    hub.closeUser(auth.userId, auth.sessionId);
  },

  async updateProfile(auth: AuthContext, input: z.infer<typeof updateProfileSchema>) {
    await withTransaction((conn) =>
      userRepository.updateProfile(conn, auth.userId, {
        fullName: input.fullName,
        phone: input.phone,
        alternatePhone: input.alternatePhone ?? null,
        dateOfBirth: input.dateOfBirth ?? null,
        newsletterOptIn: input.newsletterOptIn,
      }),
    );
  },

  // ---- Address book ----
  async listAddresses(userId: number) {
    return (await userRepository.listAddresses(userId)).map(mapAddress);
  },

  async createAddress(userId: number, input: z.infer<typeof addressSchema>) {
    return withTransaction(async (conn) => {
      const count = await userRepository.countAddresses(userId, conn);
      if (count >= 20) throw badRequest('You can save up to 20 addresses.');
      const id = await userRepository.createAddress(conn, userId, { ...input, isDefault: input.isDefault || count === 0 });
      return mapAddress((await userRepository.findAddress(userId, id, conn))!);
    });
  },

  async updateAddress(userId: number, addressId: number, input: z.infer<typeof addressSchema>) {
    return withTransaction(async (conn) => {
      if (!(await userRepository.findAddress(userId, addressId, conn))) throw notFound('Address not found.');
      await userRepository.updateAddress(conn, userId, addressId, input);
      return mapAddress((await userRepository.findAddress(userId, addressId, conn))!);
    });
  },

  async deleteAddress(userId: number, addressId: number) {
    await withTransaction(async (conn) => {
      const address = await userRepository.findAddress(userId, addressId, conn);
      if (!address) throw notFound('Address not found.');
      await userRepository.softDeleteAddress(conn, userId, addressId);
      if (address.is_default) {
        await execute(
          conn,
          `UPDATE customer_addresses SET is_default = 1
            WHERE user_id = ? AND is_deleted = 0 ORDER BY updated_at DESC LIMIT 1`,
          [userId],
        );
      }
    });
  },
};
