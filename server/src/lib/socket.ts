import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { allowedOrigins } from '../config/env.ts';
import { verifyAccessToken } from './jwt.ts';

let io: Server | null = null;

export function initSocket(server: HttpServer) {
  io = new Server(server, { cors: { origin: allowedOrigins, credentials: true } });

  io.on('connection', (socket) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (token) {
      try {
        const payload = verifyAccessToken(token);
        socket.join(`user:${payload.sub}`);
      } catch {
        /* anonymous connection */
      }
    }
    socket.on('article:join', (articleId: unknown) => {
      if (typeof articleId === 'string' && articleId.length < 40) socket.join(`article:${articleId}`);
    });
    socket.on('article:leave', (articleId: unknown) => {
      if (typeof articleId === 'string') socket.leave(`article:${articleId}`);
    });
  });
  return io;
}

export const emitToUser = (userId: string, event: string, data: unknown) => io?.to(`user:${userId}`).emit(event, data);
export const emitToArticle = (articleId: string, event: string, data: unknown) =>
  io?.to(`article:${articleId}`).emit(event, data);
