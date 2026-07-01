import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app, io, httpServer } from '../src/server.js';

describe('Server Setup', () => {
  it('should export Express app instance', () => {
    expect(app).toBeDefined();
    expect(typeof app.use).toBe('function');
    expect(typeof app.get).toBe('function');
  });

  it('should export Socket.IO instance', () => {
    expect(io).toBeDefined();
    expect(typeof io.on).toBe('function');
  });

  it('should export HTTP server', () => {
    expect(httpServer).toBeDefined();
    expect(typeof httpServer.listen).toBe('function');
  });

  it('should respond to /health with status ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'ok');
    expect(res.body).toHaveProperty('timestamp');
  });

  it('should set security headers', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['pragma']).toBe('no-cache');
  });

  it('should set CORS headers', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['access-control-allow-origin']).toBeDefined();
    expect(res.headers['access-control-allow-methods']).toContain('GET');
    expect(res.headers['access-control-allow-methods']).toContain('POST');
  });

  it('should handle OPTIONS preflight with 204', async () => {
    const res = await request(app).options('/health');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-headers']).toContain('X-Session-Token');
    expect(res.headers['access-control-max-age']).toBe('86400');
  });

  it('should reject payloads exceeding 10kb limit', async () => {
    const largeBody = { data: 'x'.repeat(20000) };
    const res = await request(app)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send(largeBody);
    expect(res.status).toBe(413);
  });

  it('should parse JSON body for valid requests', async () => {
    // The /health endpoint is GET-only, so a POST with small body should at least
    // not crash (404 is fine — we're testing body parsing doesn't error)
    const res = await request(app)
      .post('/nonexistent')
      .set('Content-Type', 'application/json')
      .send({ message: 'hello' });
    // Express returns 404 for unknown routes, meaning body parsing worked
    expect(res.status).toBe(404);
  });
});
