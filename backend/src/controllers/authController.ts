import { notify } from '../realtime/notify.js';
import type { Request, Response } from 'express';
import { SESSION_COOKIE, sessionCookieOptions } from '../middleware/auth.js';
import { parse } from '../middleware/validate.js';
import { authService } from '../services/authService.js';
import { sha256 } from '../utils/helpers.js';
import { idParam } from '../validators/common.js';
import {
  addressSchema,
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
  wholesaleRegisterSchema,
} from '../validators/authValidators.js';

/** Set the session cookie and respond with the signed-in user's profile. */
async function respondWithSession(req: Request, res: Response, userId: number, token: string, status = 200) {
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  req.auth = await authService.buildAuthContext(userId, sha256(token));
  res.status(status).json({ user: await authService.me(req.auth) });
}

export const authController = {
  async register(req: Request, res: Response) {
    const userId = await authService.registerRetail(parse(registerSchema, req.body));
    if (req.auth) await authService.logout(req.auth.sessionId);
    const { token } = await authService.startSession(userId, req);
    await respondWithSession(req, res, userId, token, 201);
  },

  async registerWholesale(req: Request, res: Response) {
    const input = parse(wholesaleRegisterSchema, req.body);
    const userId = await authService.registerWholesale(input);
    void notify.wholesaleApplied(input.businessName);
    if (req.auth) await authService.logout(req.auth.sessionId);
    const { token } = await authService.startSession(userId, req);
    await respondWithSession(req, res, userId, token, 201);
  },

  async login(req: Request, res: Response) {
    const input = parse(loginSchema, req.body);
    const { userId, token } = await authService.login(input, req);
    // Rotate: drop any previous session on this browser (prevents session fixation).
    if (req.auth) await authService.logout(req.auth.sessionId);
    await respondWithSession(req, res, userId, token);
  },

  async logout(req: Request, res: Response) {
    await authService.logout(req.auth?.sessionId);
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
    res.status(204).end();
  },

  async me(req: Request, res: Response) {
    res.json({ user: await authService.me(req.auth!) });
  },

  async changePassword(req: Request, res: Response) {
    await authService.changePassword(req.auth!, parse(changePasswordSchema, req.body), req);
    res.json({ message: 'Password updated. Other devices have been signed out.' });
  },

  async updateProfile(req: Request, res: Response) {
    const input = parse(updateProfileSchema, req.body);
    await authService.updateProfile(req.auth!, input);
    req.auth!.fullName = input.fullName;
    req.auth!.phone = input.phone;
    res.json({ user: await authService.me(req.auth!) });
  },

  async listAddresses(req: Request, res: Response) {
    res.json({ data: await authService.listAddresses(req.auth!.userId) });
  },

  async createAddress(req: Request, res: Response) {
    res.status(201).json({ data: await authService.createAddress(req.auth!.userId, parse(addressSchema, req.body)) });
  },

  async updateAddress(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    res.json({ data: await authService.updateAddress(req.auth!.userId, id, parse(addressSchema, req.body)) });
  },

  async deleteAddress(req: Request, res: Response) {
    const { id } = parse(idParam, req.params);
    await authService.deleteAddress(req.auth!.userId, id);
    res.status(204).end();
  },
};
