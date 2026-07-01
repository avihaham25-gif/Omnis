import fs from 'node:fs';
import path from 'node:path';
import { pool } from './connection.js';

// In CJS context (no "type": "module" in package.json), __dirname is available.
// We use path.resolve to construct the migrations directory path.
const MIGRATIONS_DIR = path.resolve(__dirname, 'migrations');

/**
 * Simple migration runner.
 * - Reads .sql files from the migrations/ directory
 * - Executes them in alphabetical order
 * - Tracks applied migrations in a `_migrations` table
 */
async function ensureMigrationsTable(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);
}

async function getAppliedMigrations(): Promise<Set<string>> {
  const result = await pool.query('SELECT name FROM _migrations ORDER BY id');
  return new Set(result.rows.map((row: { name: string }) => row.name));
}

async function getMigrationFiles(): Promise<string[]> {
  const files = fs.readdirSync(MIGRATIONS_DIR);
  return files
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

async function runMigrations(): Promise<void> {
  console.log('Starting migrations...');

  await ensureMigrationsTable();
  const applied = await getAppliedMigrations();
  const files = await getMigrationFiles();

  let count = 0;

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`  [skip] ${file} (already applied)`);
      continue;
    }

    const filePath = path.join(MIGRATIONS_DIR, file);
    const sql = fs.readFileSync(filePath, 'utf-8');

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO _migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      console.log(`  [done] ${file}`);
      count++;
    } catch (error) {
      await client.query('ROLLBACK');
      console.error(`  [FAIL] ${file}:`, error instanceof Error ? error.message : error);
      throw error;
    } finally {
      client.release();
    }
  }

  if (count === 0) {
    console.log('No new migrations to apply.');
  } else {
    console.log(`Applied ${count} migration(s).`);
  }
}

runMigrations()
  .then(() => {
    console.log('Migrations complete.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Migration failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
