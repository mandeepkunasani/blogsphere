import http from 'node:http';
import { createApp } from './app.ts';
import { env } from './config/env.ts';
import { initSocket } from './lib/socket.ts';
import { startScheduler } from './jobs/scheduler.ts';
import { prisma } from './lib/prisma.ts';

const app = createApp();
const server = http.createServer(app);
initSocket(server);
if (env.ENABLE_SCHEDULER) startScheduler();

server.listen(env.PORT, () => {
  console.info(`🚀 BlogSphere API listening on http://localhost:${env.PORT}`);
});

const shutdown = async (signal: string) => {
  console.info(`${signal} received, shutting down`);
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
