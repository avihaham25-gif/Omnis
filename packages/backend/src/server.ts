import { createServer } from 'node:http';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import sessionRouter from './routes/session.js';
import roomsRouter from './routes/rooms.js';
import heatmapRouter from './routes/heatmap.js';
import knowledgeRouter from './routes/knowledge.js';
import reputationRouter from './routes/reputation.js';
import suggestRouter from './routes/suggest.js';
import trendsRouter from './routes/trends.js';
import { requireSession } from './middleware/auth.js';
import { registerChatEvents } from './events/chat-events.js';
import { registerVotingReputationEvents } from './events/voting-reputation-events.js';
import { registerHeatmapEvents } from './events/heatmap-events.js';

/**
 * Express application instance.
 * Configured with JSON body parser, CORS, and security middleware.
 *
 * PRIVACY: No IP logging, no user-agent tracking, no identifying headers stored.
 */
const app = express();

// --- Body parsing ---
app.use(express.json({ limit: '10kb' })); // Small limit — messages are short

// --- CORS middleware ---
app.use((_req, res, next) => {
  const origin = process.env.CORS_ORIGIN || 'http://localhost:5174';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Session-Token');
  res.setHeader('Access-Control-Max-Age', '86400');

  if (_req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// --- Security headers ---
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  // PRIVACY: Prevent caching of API responses
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  next();
});

// --- Health check endpoint ---
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Public routes (no auth required) ---
app.use('/api/session', sessionRouter);
app.use('/api/heatmap', heatmapRouter);
app.use('/api/trends', trendsRouter);
app.use('/api', knowledgeRouter); // /api/reports, /api/consensus/:subTopicId

// --- Protected routes (require valid session) ---
app.use('/api/rooms', requireSession, roomsRouter);
app.use('/api/reputation', requireSession, reputationRouter);
app.use('/api/suggest', requireSession, suggestRouter);

// --- Global error handler (catches unhandled errors from async routes) ---
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(`[Server] Unhandled error: ${err.name}`);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * HTTP server wrapping Express.
 */
const httpServer = createServer(app);

/**
 * Socket.IO server for real-time communication.
 *
 * SECURITY:
 * - CORS configured to match Express CORS
 * - No IP logging in connection handlers
 * - Session-based authentication via X-Session-Token header
 */
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: process.env.CORS_ORIGIN || 'http://localhost:5174',
    methods: ['GET', 'POST'],
  },
  // PRIVACY: Don't serve client bundle (reduces surface area)
  serveClient: false,
  // Connection settings
  pingTimeout: 20000,
  pingInterval: 25000,
});

// Register WebSocket event handlers
registerChatEvents(io);
registerVotingReputationEvents(io);
registerHeatmapEvents(io);

/**
 * Starts the HTTP + WebSocket server on the specified port.
 * PRIVACY: Does NOT log IP addresses or connection details.
 */
function startServer(port?: number): void {
  const serverPort = port || parseInt(process.env.PORT || '3000', 10);

  httpServer.listen(serverPort, () => {
    console.log(`[Server] Listening on port ${serverPort}`);
    console.log(`[Server] WebSocket ready`);
  });
}

export { app, httpServer, io, startServer };
