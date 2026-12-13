import type { Request, Response } from 'express';
import { hub } from '../realtime/hub.js';

export const eventsController = {
  /**
   * GET /api/v1/events — a Server-Sent Events stream for the signed-in user.
   * The browser's EventSource reconnects by itself if the connection drops.
   */
  stream(req: Request, res: Response) {
    const auth = req.auth!;
    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform stops gzip middleware (including the Next.js proxy) from buffering the stream.
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write('retry: 4000\n\n');
    const client = hub.add(res, { userId: auth.userId, sessionId: auth.sessionId, permissions: auth.permissions });
    hub.send(client, 'ready', { userId: auth.userId });
    // Disable Node's idle socket timeout for this long-lived response.
    req.socket.setTimeout(0);
    req.socket.setKeepAlive(true);
  },
};
