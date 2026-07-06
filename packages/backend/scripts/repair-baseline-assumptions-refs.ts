/**
 * Scans data/assumptions/*.json and repairs stale DB references.
 *
 * Usage (from repo root):
 *   npx tsx packages/backend/scripts/repair-baseline-assumptions-refs.ts
 *
 * Updates:
 *   - chat_rooms.baseline_assumptions_id
 *   - summary_reports.assumptions_document_link
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pool } from '../src/db/index.js';
import {
  assumptionsDocumentLink,
  getAssumptionsDir,
  isSafeAssumptionsFilename,
} from '../src/services/baseline-assumptions.js';

interface AssumptionsFileEntry {
  filename: string;
  roomId: string;
}

async function scanAssumptionsFiles(): Promise<AssumptionsFileEntry[]> {
  const dir = getAssumptionsDir();
  const names = await readdir(dir);
  const entries: AssumptionsFileEntry[] = [];

  for (const filename of names) {
    if (!isSafeAssumptionsFilename(filename)) continue;
    try {
      const raw = await readFile(path.join(dir, filename), 'utf-8');
      const parsed = JSON.parse(raw) as { roomId?: string };
      if (typeof parsed.roomId === 'string' && parsed.roomId.length > 0) {
        entries.push({ filename, roomId: parsed.roomId });
      }
    } catch {
      console.warn(`[repair] Skipping unreadable file: ${filename}`);
    }
  }

  return entries;
}

async function main(): Promise<void> {
  const entries = await scanAssumptionsFiles();
  console.log(`[repair] Found ${entries.length} assumptions file(s) in ${getAssumptionsDir()}`);

  let roomsUpdated = 0;
  let reportsUpdated = 0;

  for (const { filename, roomId } of entries) {
    const link = assumptionsDocumentLink(filename);

    const roomResult = await pool.query(
      `UPDATE chat_rooms
       SET baseline_assumptions_id = $1
       WHERE id = $2
         AND (baseline_assumptions_id IS DISTINCT FROM $1)`,
      [filename, roomId]
    );
    roomsUpdated += roomResult.rowCount ?? 0;

    const reportResult = await pool.query(
      `UPDATE summary_reports
       SET assumptions_document_link = $1
       WHERE chat_room_id = $2
         AND (assumptions_document_link IS DISTINCT FROM $1)`,
      [link, roomId]
    );
    reportsUpdated += reportResult.rowCount ?? 0;
  }

  console.log(`[repair] Updated ${roomsUpdated} chat_rooms row(s)`);
  console.log(`[repair] Updated ${reportsUpdated} summary_reports row(s)`);
  await pool.end();
}

main().catch((err) => {
  console.error('[repair] Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
