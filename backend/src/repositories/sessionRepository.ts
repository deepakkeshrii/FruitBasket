import { execute, pool, queryOne, queryRows, type Queryable } from '../db/pool.js';

export interface SessionUserRow {
  session_id: string;
  expires_at: Date;
  last_seen_at: Date;
  user_id: number;
  email: string;
  full_name: string;
  phone: string | null;
  status: 'active' | 'suspended';
  wholesale_status: 'pending' | 'approved' | 'rejected' | 'suspended' | null;
}

export const sessionRepository = {
  async create(db: Queryable, data: { idHash: string; userId: number; ip: string | null; userAgent: string | null; expiresAt: Date }) {
    await execute(
      db,
      'INSERT INTO sessions (id, user_id, ip_address, user_agent, expires_at) VALUES (?, ?, ?, ?, ?)',
      [data.idHash, data.userId, data.ip, data.userAgent?.slice(0, 255) ?? null, data.expiresAt],
    );
  },

  findWithUser(idHash: string) {
    return queryOne<SessionUserRow>(
      pool,
      `SELECT s.id AS session_id, s.expires_at, s.last_seen_at,
              u.id AS user_id, u.email, u.full_name, u.phone, u.status,
              wp.status AS wholesale_status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         LEFT JOIN wholesale_profiles wp ON wp.user_id = u.id
        WHERE s.id = ?`,
      [idHash],
    );
  },

  async rolesAndPermissions(userId: number) {
    const rows = await queryRows<{ role_code: string; is_staff: number; permission_code: string | null }>(
      pool,
      `SELECT r.code AS role_code, r.is_staff, p.code AS permission_code
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
         LEFT JOIN role_permissions rp ON rp.role_id = r.id
         LEFT JOIN permissions p ON p.id = rp.permission_id
        WHERE ur.user_id = ?`,
      [userId],
    );
    const roles = new Set<string>();
    const permissions = new Set<string>();
    let isStaff = false;
    for (const r of rows) {
      roles.add(r.role_code);
      if (r.is_staff) isStaff = true;
      if (r.permission_code) permissions.add(r.permission_code);
    }
    return { roles: [...roles], permissions, isStaff };
  },

  touch(idHash: string) {
    return execute(pool, 'UPDATE sessions SET last_seen_at = NOW() WHERE id = ?', [idHash]);
  },

  delete(idHash: string) {
    return execute(pool, 'DELETE FROM sessions WHERE id = ?', [idHash]);
  },

  deleteForUser(db: Queryable, userId: number, exceptIdHash?: string) {
    return exceptIdHash
      ? execute(db, 'DELETE FROM sessions WHERE user_id = ? AND id <> ?', [userId, exceptIdHash])
      : execute(db, 'DELETE FROM sessions WHERE user_id = ?', [userId]);
  },

  deleteExpired() {
    return execute(pool, 'DELETE FROM sessions WHERE expires_at < NOW()');
  },
};
