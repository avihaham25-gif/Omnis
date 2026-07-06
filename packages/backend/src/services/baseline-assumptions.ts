import { existsSync, mkdirSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Filename pattern: {uuid}.json — prevents path traversal */
const SAFE_FILENAME_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.json$/i;

let cachedAssumptionsDir: string | null = null;

export interface BaselineAssumptionsDocument {
  roomId: string;
  subTopicId: string;
  capturedAt: string;
  /** Exact user-provided assumption lines from room creation — never AI-generated */
  assumptions: string[];
}

/**
 * Resolves the backend package root regardless of tsx (src/) vs compiled (dist/) runtime.
 */
function resolveBackendPackageRoot(): string {
  const cwd = process.cwd();

  const monorepoBackend = path.join(cwd, 'packages', 'backend');
  if (existsSync(path.join(monorepoBackend, 'package.json'))) {
    return monorepoBackend;
  }

  if (existsSync(path.join(cwd, 'package.json')) && existsSync(path.join(cwd, 'src'))) {
    return cwd;
  }

  // Fallback: module-relative (src/services → backend root, or dist/services → dist — last resort)
  const moduleDir = path.dirname(fileURLToPath(import.meta.url));
  const fromModule = path.resolve(moduleDir, '../..');
  if (existsSync(path.join(fromModule, 'package.json'))) {
    return fromModule;
  }

  return cwd;
}

/**
 * Directory for baseline assumption JSON files.
 * Override with ASSUMPTIONS_DIR env var (absolute or relative to cwd).
 */
export function getAssumptionsDir(): string {
  if (cachedAssumptionsDir) {
    return cachedAssumptionsDir;
  }

  if (process.env.ASSUMPTIONS_DIR) {
    cachedAssumptionsDir = path.resolve(process.env.ASSUMPTIONS_DIR);
    return cachedAssumptionsDir;
  }

  cachedAssumptionsDir = path.join(resolveBackendPackageRoot(), 'data', 'assumptions');
  return cachedAssumptionsDir;
}

/** @deprecated Use getAssumptionsDir() — kept for existing tests/imports */
export const ASSUMPTIONS_DIR = getAssumptionsDir();

/**
 * Ensures the assumptions directory exists. Safe to call on every server startup.
 */
export function ensureAssumptionsDirectory(): string {
  const dir = getAssumptionsDir();
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    console.log(`[BaselineAssumptions] Created directory: ${dir}`);
  }
  return dir;
}

export function isSafeAssumptionsFilename(filename: string): boolean {
  return SAFE_FILENAME_REGEX.test(filename);
}

export function resolveAssumptionsFilePath(filename: string): string {
  return path.join(getAssumptionsDir(), filename);
}

/**
 * Persists the user's baseline assumptions captured at room creation.
 * Writes only the supplied strings — never synthesizes content.
 *
 * @returns Filename stored in chat_rooms.baseline_assumptions_id (e.g. "{roomId}.json")
 */
export async function saveBaselineAssumptions(
  roomId: string,
  subTopicId: string,
  assumptions: string[]
): Promise<string> {
  const trimmed = assumptions.map((a) => a.trim()).filter((a) => a.length > 0);
  if (trimmed.length === 0) {
    throw new Error('Cannot save baseline assumptions: no user input provided');
  }

  const dir = ensureAssumptionsDirectory();
  const filename = `${roomId}.json`;
  const document: BaselineAssumptionsDocument = {
    roomId,
    subTopicId,
    capturedAt: new Date().toISOString(),
    assumptions: trimmed,
  };

  const filePath = path.join(dir, filename);
  await writeFile(filePath, JSON.stringify(document, null, 2), 'utf-8');
  console.log(`[BaselineAssumptions] Saved ${filename} → ${filePath}`);

  return filename;
}

/**
 * Removes a baseline assumptions JSON file (rollback on failed room creation).
 * Silently ignores missing files; refuses unsafe filenames.
 */
export async function deleteBaselineAssumptions(filename: string): Promise<void> {
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    console.warn(`[BaselineAssumptions] Refused to delete unsafe filename: "${filename}"`);
    return;
  }

  const filePath = path.join(getAssumptionsDir(), filename);
  try {
    await unlink(filePath);
    console.log(`[BaselineAssumptions] Deleted ${filename} → ${filePath}`);
  } catch (err) {
    const code = err instanceof Error && 'code' in err ? (err as NodeJS.ErrnoException).code : undefined;
    if (code !== 'ENOENT') {
      console.warn(
        `[BaselineAssumptions] Failed to delete ${filePath}: ${err instanceof Error ? err.message : err}`
      );
    }
  }
}

export interface LoadBaselineAssumptionsOptions {
  logMiss?: boolean;
  /** When the stored filename is stale, try `{chat_room_id}.json` */
  fallbackRoomId?: string | null;
}

/**
 * Empty document returned when no assumptions file can be resolved.
 * Keeps the assumptions tab usable instead of surfacing HTTP 404.
 */
export function emptyBaselineAssumptionsDocument(roomId = ''): BaselineAssumptionsDocument {
  return {
    roomId,
    subTopicId: '',
    capturedAt: new Date(0).toISOString(),
    assumptions: [],
  };
}

function roomIdFromFilename(filename: string | null | undefined): string {
  if (!filename) return '';
  return filename.replace(/\.json$/i, '');
}

async function readAssumptionsFile(
  filename: string,
  options?: LoadBaselineAssumptionsOptions
): Promise<LoadBaselineAssumptionsResult> {
  const dir = getAssumptionsDir();
  const filePath = path.join(dir, filename);
  const fileExists = existsSync(filePath);

  if (options?.logMiss) {
    console.warn(`[BaselineAssumptions] Lookup filename="${filename}"`);
    console.warn(`[BaselineAssumptions] Resolved absolute path: ${filePath}`);
    console.warn(`[BaselineAssumptions] File exists on disk: ${fileExists}`);
    console.warn(`[BaselineAssumptions] ASSUMPTIONS_DIR=${dir}`);
    console.warn(`[BaselineAssumptions] cwd=${process.cwd()}`);
  }

  if (!fileExists) {
    return { document: null, resolvedPath: filePath, reason: 'not_found' };
  }

  try {
    const raw = await readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as BaselineAssumptionsDocument;

    if (
      !parsed ||
      typeof parsed.roomId !== 'string' ||
      !Array.isArray(parsed.assumptions) ||
      parsed.assumptions.length === 0 ||
      !parsed.assumptions.every((a) => typeof a === 'string' && a.trim().length > 0)
    ) {
      if (options?.logMiss) {
        console.warn(`[BaselineAssumptions] File found but content failed validation: ${filePath}`);
      }
      return { document: null, resolvedPath: filePath, reason: 'invalid_content' };
    }

    return { document: parsed, resolvedPath: filePath, reason: 'ok' };
  } catch (err) {
    if (options?.logMiss) {
      const code = err instanceof Error && 'code' in err ? (err as NodeJS.ErrnoException).code : undefined;
      console.warn(
        `[BaselineAssumptions] Read failed for ${filePath}: ${err instanceof Error ? err.message : err}${
          code ? ` (${code})` : ''
        }`
      );
    }
    return {
      document: null,
      resolvedPath: filePath,
      reason: 'read_error',
    };
  }
}

/**
 * Loads a baseline assumptions document by its stored filename/ID.
 * Returns null if the file is missing, invalid, or the ID is unsafe.
 */
export async function loadBaselineAssumptions(
  assumptionsId: string | null | undefined,
  options?: LoadBaselineAssumptionsOptions
): Promise<BaselineAssumptionsDocument | null> {
  const result = await loadBaselineAssumptionsDetailed(assumptionsId, options);
  return result.document;
}

/**
 * Resolves baseline assumptions for API/UI consumption.
 * Never throws on ENOENT — returns an empty assumptions array when the file is missing.
 */
export async function getBaselineAssumptions(
  assumptionsId: string | null | undefined,
  options?: LoadBaselineAssumptionsOptions
): Promise<BaselineAssumptionsDocument> {
  const result = await loadBaselineAssumptionsDetailed(assumptionsId, options);
  if (result.document) {
    return result.document;
  }

  const roomId =
    options?.fallbackRoomId?.trim() ||
    roomIdFromFilename(assumptionsId) ||
    '';

  if (options?.logMiss && result.reason === 'not_found') {
    console.warn(
      `[BaselineAssumptions] No file for "${assumptionsId ?? ''}" — returning empty assumptions`
    );
  }

  return emptyBaselineAssumptionsDocument(roomId);
}

export interface LoadBaselineAssumptionsResult {
  document: BaselineAssumptionsDocument | null;
  resolvedPath: string | null;
  reason: 'ok' | 'invalid_filename' | 'not_found' | 'invalid_content' | 'read_error';
}

export async function loadBaselineAssumptionsDetailed(
  assumptionsId: string | null | undefined,
  options?: LoadBaselineAssumptionsOptions
): Promise<LoadBaselineAssumptionsResult> {
  const dir = getAssumptionsDir();

  if (!assumptionsId || !SAFE_FILENAME_REGEX.test(assumptionsId)) {
    if (options?.logMiss) {
      console.warn(
        `[BaselineAssumptions] Rejected filename "${assumptionsId ?? ''}" (failed UUID.json safety check)`
      );
      console.warn(`[BaselineAssumptions] ASSUMPTIONS_DIR=${dir}`);
      console.warn(`[BaselineAssumptions] cwd=${process.cwd()}`);
    }
    return { document: null, resolvedPath: null, reason: 'invalid_filename' };
  }

  const primary = await readAssumptionsFile(assumptionsId, options);
  if (primary.document) {
    return primary;
  }

  const fallbackRoomId = options?.fallbackRoomId?.trim();
  if (fallbackRoomId && SAFE_FILENAME_REGEX.test(`${fallbackRoomId}.json`)) {
    const fallbackFilename = `${fallbackRoomId}.json`;
    if (fallbackFilename !== assumptionsId) {
      const fallback = await readAssumptionsFile(fallbackFilename, options);
      if (fallback.document) {
        if (options?.logMiss) {
          console.warn(
            `[BaselineAssumptions] Recovered assumptions via chat_room_id fallback: ${fallbackFilename}`
          );
        }
        return fallback;
      }
    }
  }

  return primary;
}

/** Public path reference stored on summary_reports.assumptions_document_link */
export function assumptionsDocumentLink(filename: string): string {
  return `/data/assumptions/${filename}`;
}

/** Extract "{uuid}.json" from a stored document link or return null */
export function filenameFromAssumptionsLink(link: string | null | undefined): string | null {
  if (!link) return null;
  const match = link.match(/\/([0-9a-f-]{36}\.json)$/i);
  return match ? match[1] : null;
}
