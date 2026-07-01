import pg from 'pg';

const { Pool } = pg;

/**
 * PostgreSQL connection pool.
 * Configured via DATABASE_URL or individual PG_* environment variables.
 * SECURITY: Never logs connection strings or credentials.
 */
const pool = new Pool(
  process.env.DATABASE_URL
    ? { connectionString: process.env.DATABASE_URL }
    : {
        host: process.env.PG_HOST || 'localhost',
        port: parseInt(process.env.PG_PORT || '5432', 10),
        database: process.env.PG_DATABASE || 'omnis_dev',
        user: process.env.PG_USER || 'postgres',
        password: process.env.PG_PASSWORD || '',
      }
);

export { pool };
