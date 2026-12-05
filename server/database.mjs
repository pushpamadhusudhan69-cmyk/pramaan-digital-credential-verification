import { AsyncLocalStorage } from 'node:async_hooks'
import { DatabaseSync } from 'node:sqlite'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const { Pool } = pg
const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations')

export function compilePostgresQuery(sql) {
  let index = 0
  let translated = sql.replace(/\?/g, () => `$${++index}`)
  if (/INSERT OR IGNORE INTO/i.test(translated)) {
    translated = translated.replace(/INSERT OR IGNORE INTO/i, 'INSERT INTO')
    if (!/ON CONFLICT/i.test(translated)) translated = `${translated} ON CONFLICT DO NOTHING`
  }
  return translated
}

export class SqliteDatabase {
  constructor(filename) {
    this.connection = new DatabaseSync(filename)
    this.mode = 'sqlite'
  }

  prepare(sql) {
    return this.connection.prepare(sql)
  }

  exec(sql) {
    this.connection.exec(sql)
  }

  withContext(_context, callback) {
    return callback()
  }

  async health() {
    this.connection.prepare('SELECT 1').get()
    return { status: 'ok', database: 'sqlite' }
  }

  close() {
    this.connection.close()
  }
}

export class PostgresDatabase {
  constructor(connectionString) {
    this.pool = new Pool({ connectionString, max: 8 })
    this.context = new AsyncLocalStorage()
    this.mode = 'postgres'
  }

  prepare(sql) {
    const queryText = compilePostgresQuery(sql)
    return {
      get: async (...values) => {
        const result = await this.query(queryText, values)
        return result.rows[0]
      },
      all: async (...values) => {
        const result = await this.query(queryText, values)
        return result.rows
      },
      run: async (...values) => {
        const result = await this.query(queryText, values)
        return { changes: result.rowCount }
      },
    }
  }

  withContext(context, callback) {
    return this.context.run(context, callback)
  }

  async query(sql, values = []) {
    const client = await this.pool.connect()
    const context = this.context.getStore() || {}
    try {
      await client.query('BEGIN')
      await client.query('SET LOCAL search_path TO public, pg_temp')
      await client.query(
        `SELECT
          set_config('pramaan.user_id', $1, true),
          set_config('pramaan.organization_id', $2, true),
          set_config('pramaan.role', $3, true),
          set_config('pramaan.login_username', $4, true)`,
        [
          context.userId || context.id || '',
          context.organizationId || context.organization_id || '',
          context.role || '',
          context.loginUsername || '',
        ],
      )
      const result = await client.query(sql, values)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  }

  async health() {
    const result = await this.query('SELECT 1 AS connected')
    if (result.rows[0]?.connected !== 1) throw new Error('PostgreSQL health query returned an unexpected result.')
    return { status: 'ok', database: 'postgres' }
  }

  async runMigrations() {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(742931, 1)')
      await client.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`)
      const files = (await readdir(MIGRATIONS_DIR))
        .filter((name) => /^\d+_.+\.sql$/.test(name))
        .sort()
      for (const filename of files) {
        const version = filename.slice(0, filename.indexOf('_'))
        const existing = await client.query('SELECT 1 FROM public.schema_migrations WHERE version = $1', [version])
        if (existing.rowCount) continue
        await client.query(await readFile(path.join(MIGRATIONS_DIR, filename), 'utf8'))
        await client.query('INSERT INTO public.schema_migrations(version) VALUES($1)', [version])
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }
  }

  async close() {
    await this.pool.end()
  }
}

export async function createPostgresDatabase(connectionString) {
  const database = new PostgresDatabase(connectionString)
  try {
    const identity = await database.pool.query(
      `SELECT current_user AS role,
        (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypasses_rls`,
    )
    if (identity.rows[0]?.role !== 'pramaan_runtime' || identity.rows[0]?.bypasses_rls) {
      throw new Error('PRAMAAN_DATABASE_URL must connect as the non-superuser pramaan_runtime role.')
    }
    const migrations = await database.pool.query(
      `SELECT version FROM public.schema_migrations ORDER BY version DESC LIMIT 1`,
    ).catch((error) => {
      if (error.code === '42P01') return { rows: [] }
      throw error
    })
    if (!migrations.rows.length) {
      throw new Error('Supabase schema is not migrated. Run "npm run db:migrate" before starting the API.')
    }
    await database.health()
    return database
  } catch (error) {
    await database.close()
    throw error
  }
}

export async function migratePostgres(migrationConnectionString, runtimeConnectionString = null) {
  const database = new PostgresDatabase(migrationConnectionString)
  try {
    await database.pool.query('SELECT 1')
    await database.runMigrations()
  } finally {
    await database.close()
  }
  if (runtimeConnectionString) {
    const runtimeDatabase = await createPostgresDatabase(runtimeConnectionString)
    await runtimeDatabase.close()
  }
}

export function createSqliteDatabase(filename) {
  return new SqliteDatabase(filename)
}
