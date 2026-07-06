import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  getAssumptionsDir,
  saveBaselineAssumptions,
  loadBaselineAssumptions,
  loadBaselineAssumptionsDetailed,
  getBaselineAssumptions,
  emptyBaselineAssumptionsDocument,
  deleteBaselineAssumptions,
  assumptionsDocumentLink,
  ensureAssumptionsDirectory,
} from '../src/services/baseline-assumptions.js';

describe('baseline-assumptions', () => {
  const createdFiles: string[] = [];

  beforeEach(async () => {
    await ensureAssumptionsDirectory();
  });

  afterEach(async () => {
    const dir = getAssumptionsDir();
    for (const file of createdFiles) {
      await rm(path.join(dir, file), { force: true });
    }
    createdFiles.length = 0;
  });

  it('should resolve assumptions dir under backend package (stable for tsx and dist)', () => {
    const dir = getAssumptionsDir();
    expect(dir.replace(/\\/g, '/')).toMatch(/packages\/backend\/data\/assumptions$/);
  });

  it('should save exact user-provided assumptions as JSON', async () => {
    const roomId = randomUUID();
    const subTopicId = randomUUID();
    const userInput = ['הנחה ראשונה', 'הנחה שנייה'];

    const filename = await saveBaselineAssumptions(roomId, subTopicId, userInput);
    createdFiles.push(filename);

    expect(filename).toBe(`${roomId}.json`);

    const raw = await readFile(path.join(getAssumptionsDir(), filename), 'utf-8');
    const doc = JSON.parse(raw);

    expect(doc.roomId).toBe(roomId);
    expect(doc.subTopicId).toBe(subTopicId);
    expect(doc.assumptions).toEqual(userInput);
    expect(doc.capturedAt).toBeTruthy();
  });

  it('should load a saved baseline assumptions document', async () => {
    const roomId = randomUUID();
    const subTopicId = randomUUID();
    const filename = await saveBaselineAssumptions(roomId, subTopicId, ['רעיון אחד']);
    createdFiles.push(filename);

    const loaded = await loadBaselineAssumptions(filename);
    expect(loaded).not.toBeNull();
    expect(loaded!.assumptions).toEqual(['רעיון אחד']);
  });

  it('should reject saving when no user input is provided', async () => {
    const roomId = randomUUID();
    const subTopicId = randomUUID();

    await expect(saveBaselineAssumptions(roomId, subTopicId, ['', '   '])).rejects.toThrow(
      'no user input provided'
    );
  });

  it('should return null for path traversal attempts', async () => {
    expect(await loadBaselineAssumptions('../../../etc/passwd')).toBeNull();
    expect(await loadBaselineAssumptions('not-a-uuid.json')).toBeNull();
  });

  it('should return null for missing files', async () => {
    expect(await loadBaselineAssumptions(`${randomUUID()}.json`)).toBeNull();
  });

  it('should return empty assumptions from getBaselineAssumptions when file is missing', async () => {
    const roomId = randomUUID();
    const doc = await getBaselineAssumptions(`${roomId}.json`);
    expect(doc).toEqual(emptyBaselineAssumptionsDocument(roomId));
    expect(doc.assumptions).toEqual([]);
  });

  it('should recover assumptions via chat_room_id fallback when stored filename is stale', async () => {
    const roomId = randomUUID();
    const staleId = randomUUID();
    const filename = await saveBaselineAssumptions(roomId, randomUUID(), ['recovered assumption']);
    createdFiles.push(filename);

    const staleResult = await loadBaselineAssumptionsDetailed(`${staleId}.json`, {
      fallbackRoomId: roomId,
    });

    expect(staleResult.document?.assumptions).toEqual(['recovered assumption']);
    expect(staleResult.reason).toBe('ok');
  });

  it('should build a public document link path', () => {
    const roomId = randomUUID();
    expect(assumptionsDocumentLink(`${roomId}.json`)).toBe(`/data/assumptions/${roomId}.json`);
  });

  it('should delete an existing assumptions file', async () => {
    const roomId = randomUUID();
    const filename = await saveBaselineAssumptions(roomId, randomUUID(), ['to delete']);
    createdFiles.push(filename);

    await deleteBaselineAssumptions(filename);

    const loaded = await loadBaselineAssumptions(filename);
    expect(loaded).toBeNull();
  });
});
