import { app, startServer } from './server.js';

// Start the full server (Express + Socket.IO + all routes)
if (process.env.NODE_ENV !== 'test') {
  startServer();
}

// Re-export app for testing (supertest imports this)
export default app;
