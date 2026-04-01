import { readdir } from 'fs/promises';
import { join, resolve, dirname } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import { platform } from 'os';
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { SessionManager } from './sessionManager.js';
import type { ClientMessage, ServerMessage } from './wsProtocol.js';

export interface ServerOptions {
  port?: number;
  cwd?: string;
  open?: boolean;
}

export function startServer(options: ServerOptions = {}) {
  const PORT = options.port ?? Number(process.env.PORT ?? 3001);
  const DEFAULT_CWD = options.cwd ?? process.env.AGORA_CWD ?? process.cwd();

  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clients = new Set<WebSocket>();

  function broadcast(msg: ServerMessage) {
    const data = JSON.stringify(msg);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    }
  }

  const sessionManager = new SessionManager(broadcast, DEFAULT_CWD);

  app.use(express.json());

  // Serve static frontend files (production / npx mode)
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const distPath = resolve(__dirname, '../../dist');
  app.use(express.static(distPath));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/dirs', async (req, res) => {
    const dir = (req.query.path as string) || homedir();
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      const dirs = entries
        .filter(e => e.isDirectory() && !e.name.startsWith('.'))
        .map(e => ({ name: e.name, path: join(dir, e.name) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      res.json({ current: dir, dirs });
    } catch {
      res.json({ current: dir, dirs: [] });
    }
  });

  wss.on('connection', (ws) => {
    clients.add(ws);
    console.log(`[agora] Client connected (${clients.size} total)`);

    // Send current sessions on connect
    const sessions = sessionManager.getAllSessions();
    ws.send(JSON.stringify({ type: 'session_list', sessions } satisfies ServerMessage));

    ws.on('message', async (raw) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid JSON' } satisfies ServerMessage));
        return;
      }

      try {
        switch (msg.type) {
          case 'create_session': {
            const session = await sessionManager.createSession(msg.name, msg.prompt, msg.cwd);
            broadcast({ type: 'session_created', requestId: msg.requestId, session });
            break;
          }
          case 'send_message': {
            await sessionManager.sendMessage(msg.threadId, msg.prompt);
            break;
          }
          case 'fork_session': {
            const session = await sessionManager.forkSessionFrom(
              msg.sourceThreadId,
              msg.activityId,
              msg.prompt,
            );
            broadcast({ type: 'session_created', requestId: msg.requestId, session });
            break;
          }
          case 'remove_session': {
            sessionManager.removeSession(msg.threadId);
            break;
          }
        }
      } catch (err: any) {
        const errorMsg: ServerMessage = {
          type: 'error',
          requestId: 'requestId' in msg ? msg.requestId : undefined,
          message: err?.message ?? 'Unknown error',
        };
        ws.send(JSON.stringify(errorMsg));
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      console.log(`[agora] Client disconnected (${clients.size} total)`);
    });
  });

  // SPA fallback — serve index.html for all non-API/non-asset routes
  app.use((_req, res) => {
    res.sendFile(resolve(distPath, 'index.html'));
  });

  server.listen(PORT, () => {
    const url = `http://localhost:${PORT}`;
    console.log(`[agora] Server running on ${url}`);
    console.log(`[agora] WebSocket at ws://localhost:${PORT}/ws`);
    console.log(`[agora] Default CWD: ${DEFAULT_CWD}`);

    if (options.open !== false) {
      const cmd = platform() === 'darwin' ? 'open' : platform() === 'win32' ? 'start' : 'xdg-open';
      exec(`${cmd} ${url}`);
    }
  });

  return server;
}
