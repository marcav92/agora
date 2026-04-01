import { readdir, stat } from 'fs/promises';
import { join } from 'path';
import { homedir } from 'os';
import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { SessionManager } from './sessionManager.js';
import type { ClientMessage, ServerMessage } from './wsProtocol.js';

const PORT = Number(process.env.PORT ?? 3001);
const DEFAULT_CWD = process.env.AGORA_CWD ?? process.cwd();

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

server.listen(PORT, () => {
  console.log(`[agora] Server running on http://localhost:${PORT}`);
  console.log(`[agora] WebSocket at ws://localhost:${PORT}/ws`);
  console.log(`[agora] Default CWD: ${DEFAULT_CWD}`);
});
