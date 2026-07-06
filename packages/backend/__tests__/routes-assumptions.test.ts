import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import assumptionsRouter from '../src/routes/assumptions.js';
import { getAssumptionsDir } from '../src/services/baseline-assumptions.js';

function buildApp() {
  const app = express();
  app.use('/data', assumptionsRouter);
  return app;
}

describe('GET /data/assumptions/:filename', () => {
  const app = buildApp();
  const createdFiles: string[] = [];

  beforeEach(async () => {
    await mkdir(getAssumptionsDir(), { recursive: true });
  });

  afterEach(async () => {
    const dir = getAssumptionsDir();
    for (const file of createdFiles) {
      await rm(path.join(dir, file), { force: true });
    }
    createdFiles.length = 0;
  });

  it('should return the JSON document when the file exists', async () => {
    const roomId = randomUUID();
    const filename = `${roomId}.json`;
    const document = {
      roomId,
      subTopicId: randomUUID(),
      capturedAt: new Date().toISOString(),
      assumptions: ['הנחת יסוד מהמשתמש'],
    };

    await writeFile(path.join(getAssumptionsDir(), filename), JSON.stringify(document), 'utf-8');
    createdFiles.push(filename);

    const res = await request(app).get(`/data/assumptions/${filename}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.assumptions).toEqual(['הנחת יסוד מהמשתמש']);
    expect(res.body.roomId).toBe(roomId);
  });

  it('should return empty assumptions when the file does not exist', async () => {
    const res = await request(app).get(`/data/assumptions/${randomUUID()}.json`);
    expect(res.status).toBe(200);
    expect(res.body.assumptions).toEqual([]);
  });

  it('should recover via roomId query when stored filename is stale', async () => {
    const roomId = randomUUID();
    const staleId = randomUUID();
    const filename = `${roomId}.json`;
    const document = {
      roomId,
      subTopicId: randomUUID(),
      capturedAt: new Date().toISOString(),
      assumptions: ['הנחה שהוחזרה מגיבוי'],
    };

    await writeFile(path.join(getAssumptionsDir(), filename), JSON.stringify(document), 'utf-8');
    createdFiles.push(filename);

    const res = await request(app)
      .get(`/data/assumptions/${staleId}.json`)
      .query({ roomId });

    expect(res.status).toBe(200);
    expect(res.body.assumptions).toEqual(['הנחה שהוחזרה מגיבוי']);
    expect(res.body.roomId).toBe(roomId);
  });

  it('should return 404 for invalid filename (path traversal)', async () => {
    const res = await request(app).get('/data/assumptions/../../../etc/passwd');
    expect(res.status).toBe(404);
  });
});
