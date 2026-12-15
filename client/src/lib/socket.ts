import { io, type Socket } from 'socket.io-client';
import { API_BASE } from './api';

let socket: Socket | null = null;
let currentToken: string | null = null;

/** One shared connection; reconnects with the new token when the user changes. */
export function getSocket(token: string | null) {
  if (socket && currentToken === token) return socket;
  socket?.disconnect();
  currentToken = token;
  // Socket.IO connects straight to the API host (Vercel rewrites don't carry WebSockets).
  const url = (import.meta.env.VITE_SOCKET_URL as string | undefined) || API_BASE || window.location.origin;
  socket = io(url, { auth: token ? { token } : {}, transports: ['websocket', 'polling'] });
  return socket;
}
