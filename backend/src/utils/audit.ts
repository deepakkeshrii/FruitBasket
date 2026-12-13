import type { Request } from 'express';
import { execute, pool, type Queryable } from '../db/pool.js';

/**
 * Record a sensitive action in audit_logs. Pass the transaction connection when the action is part
 * of a transaction so the log entry commits or rolls back with it.
 */
export async function audit(
  req: Request | null,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details?: Record<string, unknown>,
  db: Queryable = pool,
): Promise<void> {
  await execute(
    db,
    'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
    [
      req?.auth?.userId ?? null,
      action,
      entityType,
      entityId === null ? null : String(entityId),
      details ? JSON.stringify(details) : null,
      req?.ip ?? null,
    ],
  );
}
