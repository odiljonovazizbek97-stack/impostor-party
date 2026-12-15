import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { GameServer } from './game.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.get('/health', (_req, res) => res.json({ ok: true, service: 'impostor-party' }));
  app.use(express.static(PUBLIC_DIR, {
    index: 'index.html',
    maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
  }));
  return app;
}

export async function startServer(
  port = Number(process.env.PORT) || 3000,
  host = process.env.HOST || '0.0.0.0'
) {
  const app = createApp();
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: true, methods: ['GET', 'POST'] }
  });
  const game = new GameServer();
  game.attach(io);

  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, host, resolve);
  });

  return { app, httpServer, io, game, port: httpServer.address().port };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  startServer()
    .then(({ port }) => {
      console.log(`IMPOSTOR PARTY is running on http://localhost:${port}`);
      console.log('Share this server URL with friends to play together.');
    })
    .catch((error) => {
      console.error('Failed to start IMPOSTOR PARTY:', error);
      process.exitCode = 1;
    });
}
