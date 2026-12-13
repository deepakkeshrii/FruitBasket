import { execute, pool, queryOne, queryRows, type Queryable } from '../db/pool.js';
import type { AddressInput } from '../validators/authValidators.js';

export interface UserRow {
  id: number;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  status: 'active' | 'suspended';
  last_login_at: Date | null;
  created_at: Date;
}

export interface AddressRow {
  id: number;
  user_id: number;
  label: string;
  full_name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: number;
}

export const mapAddress = (a: AddressRow) => ({
  id: a.id,
  label: a.label,
  fullName: a.full_name,
  phone: a.phone,
  line1: a.line1,
  line2: a.line2,
  landmark: a.landmark,
  city: a.city,
  state: a.state,
  pincode: a.pincode,
  isDefault: !!a.is_default,
});

export const userRepository = {
  findByEmail(email: string, db: Queryable = pool) {
    return queryOne<UserRow>(db, 'SELECT * FROM users WHERE email = ?', [email]);
  },

  findById(id: number, db: Queryable = pool) {
    return queryOne<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [id]);
  },

  async create(db: Queryable, data: { email: string; passwordHash: string; fullName: string; phone: string | null }) {
    const result = await execute(
      db,
      'INSERT INTO users (email, password_hash, full_name, phone) VALUES (?, ?, ?, ?)',
      [data.email, data.passwordHash, data.fullName, data.phone],
    );
    return result.insertId;
  },

  async assignRoles(db: Queryable, userId: number, roleCodes: string[], assignedBy: number | null = null) {
    if (roleCodes.length === 0) return;
    await execute(
      db,
      `INSERT IGNORE INTO user_roles (user_id, role_id, assigned_by)
       SELECT ?, id, ? FROM roles WHERE code IN (?)`,
      [userId, assignedBy, roleCodes],
    );
  },

  async replaceRoles(db: Queryable, userId: number, roleCodes: string[], assignedBy: number | null) {
    await execute(db, 'DELETE FROM user_roles WHERE user_id = ?', [userId]);
    await this.assignRoles(db, userId, roleCodes, assignedBy);
  },

  async roleCodes(userId: number, db: Queryable = pool) {
    const rows = await queryRows<{ code: string }>(
      db,
      'SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ?',
      [userId],
    );
    return rows.map((r) => r.code);
  },

  createCustomerProfile(db: Queryable, userId: number) {
    return execute(db, 'INSERT IGNORE INTO customer_profiles (user_id) VALUES (?)', [userId]);
  },

  getCustomerProfile(userId: number) {
    return queryOne<{ alternate_phone: string | null; date_of_birth: string | null; newsletter_opt_in: number }>(
      pool,
      'SELECT alternate_phone, date_of_birth, newsletter_opt_in FROM customer_profiles WHERE user_id = ?',
      [userId],
    );
  },

  updatePassword(db: Queryable, userId: number, passwordHash: string) {
    return execute(db, 'UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
  },

  touchLogin(userId: number) {
    return execute(pool, 'UPDATE users SET last_login_at = NOW() WHERE id = ?', [userId]);
  },

  async updateProfile(
    db: Queryable,
    userId: number,
    data: { fullName: string; phone: string; alternatePhone: string | null; dateOfBirth: string | null; newsletterOptIn: boolean },
  ) {
    await execute(db, 'UPDATE users SET full_name = ?, phone = ? WHERE id = ?', [data.fullName, data.phone, userId]);
    await execute(
      db,
      `INSERT INTO customer_profiles (user_id, alternate_phone, date_of_birth, newsletter_opt_in) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE alternate_phone = VALUES(alternate_phone), date_of_birth = VALUES(date_of_birth),
                               newsletter_opt_in = VALUES(newsletter_opt_in)`,
      [userId, data.alternatePhone, data.dateOfBirth, data.newsletterOptIn ? 1 : 0],
    );
  },

  setStatus(db: Queryable, userId: number, status: 'active' | 'suspended') {
    return execute(db, 'UPDATE users SET status = ? WHERE id = ?', [status, userId]);
  },

  // ---- Addresses ----
  listAddresses(userId: number) {
    return queryRows<AddressRow>(
      pool,
      'SELECT * FROM customer_addresses WHERE user_id = ? AND is_deleted = 0 ORDER BY is_default DESC, updated_at DESC',
      [userId],
    );
  },

  findAddress(userId: number, addressId: number, db: Queryable = pool) {
    return queryOne<AddressRow>(
      db,
      'SELECT * FROM customer_addresses WHERE id = ? AND user_id = ? AND is_deleted = 0',
      [addressId, userId],
    );
  },

  async countAddresses(userId: number, db: Queryable = pool) {
    const row = await queryOne<{ n: number }>(
      db,
      'SELECT COUNT(*) AS n FROM customer_addresses WHERE user_id = ? AND is_deleted = 0',
      [userId],
    );
    return row?.n ?? 0;
  },

  async createAddress(db: Queryable, userId: number, a: AddressInput) {
    if (a.isDefault) await execute(db, 'UPDATE customer_addresses SET is_default = 0 WHERE user_id = ?', [userId]);
    const result = await execute(
      db,
      `INSERT INTO customer_addresses (user_id, label, full_name, phone, line1, line2, landmark, city, state, pincode, is_default)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [userId, a.label, a.fullName, a.phone, a.line1, a.line2, a.landmark, a.city, a.state, a.pincode, a.isDefault ? 1 : 0],
    );
    return result.insertId;
  },

  async updateAddress(db: Queryable, userId: number, addressId: number, a: AddressInput) {
    if (a.isDefault) await execute(db, 'UPDATE customer_addresses SET is_default = 0 WHERE user_id = ?', [userId]);
    await execute(
      db,
      `UPDATE customer_addresses SET label = ?, full_name = ?, phone = ?, line1 = ?, line2 = ?, landmark = ?, city = ?,
              state = ?, pincode = ?, is_default = ? WHERE id = ? AND user_id = ?`,
      [a.label, a.fullName, a.phone, a.line1, a.line2, a.landmark, a.city, a.state, a.pincode, a.isDefault ? 1 : 0, addressId, userId],
    );
  },

  /** Soft delete so historic orders keep a valid source_address_id reference. */
  softDeleteAddress(db: Queryable, userId: number, addressId: number) {
    return execute(
      db,
      'UPDATE customer_addresses SET is_deleted = 1, is_default = 0 WHERE id = ? AND user_id = ?',
      [addressId, userId],
    );
  },
};
