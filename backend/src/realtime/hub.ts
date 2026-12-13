import type { Response } from 'express';

/**
 * In-process publish/subscribe hub for Server-Sent Events.
 *
 * Every connected browser tab holds one open HTTP response here. Events are routed either to
 * specific users or to everyone holding one of a list of permissions, so a customer never receives
 * staff events and vice versa.
 *
 * Limitation: connections live in this Node process. Run a single API process (the supported setup);
 * running several would need a shared bus such as Redis, which this project deliberately avoids.
 */

export interface Target {
  userIds?: number[];
  /** Staff holding at least one of these permissions receive the event. */
  permissions?: string[];
}

export interface RealtimeEvent {
  type: string;
  data: Record<string, unknown>;
}

interface Client {
  id: number;
  userId: number;
  sessionId: string;
  permissions: Set<string>;
  res: Response;
}

const MAX_CONNECTIONS_PER_USER = 5;
const HEARTBEAT_MS = 25_000;

const clients = new Set<Client>();
let nextClientId = 1;
let nextEventId = 1;

function write(client: Client, chunk: string) {
  try {
    client.res.write(chunk);
  } catch {
    remove(client);
  }
}

function remove(client: Client) {
  if (!clients.delete(client)) return;
  try {
    client.res.end();
  } catch {
    /* socket already gone */
  }
}

export const hub = {
  /** Register an authenticated connection. The oldest connection is dropped when a user has too many tabs open. */
  add(res: Response, who: { userId: number; sessionId: string; permissions: Set<string> }) {
    const mine = [...clients].filter((c) => c.userId === who.userId);
    while (mine.length >= MAX_CONNECTIONS_PER_USER) remove(mine.shift()!);
    const client: Client = { id: nextClientId++, ...who, res };
    clients.add(client);
    res.on('close', () => clients.delete(client));
    return client;
  },

  send(client: { id: number }, type: string, data: Record<string, unknown> = {}) {
    const target = [...clients].find((c) => c.id === client.id);
    if (target) write(target, `id: ${nextEventId++}\nevent: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  },

  /** Deliver an event to matching connections. Never throws, so a notification can never break a request. */
  publish(event: RealtimeEvent, target: Target) {
    const wantedUsers = new Set(target.userIds ?? []);
    const wantedPerms = target.permissions ?? [];
    const payload = `id: ${nextEventId++}\nevent: ${event.type}\ndata: ${JSON.stringify({ ...event.data, at: new Date().toISOString() })}\n\n`;
    for (const client of [...clients]) {
      const match = wantedUsers.has(client.userId) || wantedPerms.some((p) => client.permissions.has(p));
      if (match) write(client, payload);
    }
  },

  /** End every stream that belongs to a session (logout) or a user (suspension, password reset). */
  closeSession(sessionId: string) {
    for (const c of [...clients]) if (c.sessionId === sessionId) remove(c);
  },
  closeUser(userId: number, exceptSessionId?: string) {
    for (const c of [...clients]) if (c.userId === userId && c.sessionId !== exceptSessionId) remove(c);
  },
  closeAll() {
    for (const c of [...clients]) remove(c);
  },

  count: () => clients.size,
};

// Keeps proxies and browsers from closing idle connections, and clears dead sockets.
const heartbeat = setInterval(() => {
  for (const c of [...clients]) write(c, `: keep-alive ${Date.now()}\n\n`);
}, HEARTBEAT_MS);
heartbeat.unref();
