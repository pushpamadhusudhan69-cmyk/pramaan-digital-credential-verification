import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { compilePostgresQuery } from './database.mjs'

const migrationSql = await readFile(new URL('./migrations/001_initial.sql', import.meta.url), 'utf8')

test('PostgreSQL adapter numbers positional placeholders', () => {
  assert.equal(
    compilePostgresQuery('SELECT * FROM users WHERE id = ? AND username = ?'),
    'SELECT * FROM users WHERE id = $1 AND username = $2',
  )
})

test('PostgreSQL adapter preserves idempotent seed inserts', () => {
  assert.equal(
    compilePostgresQuery('INSERT OR IGNORE INTO organizations(id, name) VALUES(?, ?)'),
    'INSERT INTO organizations(id, name) VALUES($1, $2) ON CONFLICT DO NOTHING',
  )
})

test('active-consent SECURITY DEFINER function is restricted to the runtime role', () => {
  const functionDefinition = migrationSql.match(
    /CREATE OR REPLACE FUNCTION public\.pramaan_has_active_consent\(case_key TEXT\) RETURNS BOOLEAN([\s\S]*?)\n\$\$;/,
  )
  assert.ok(functionDefinition)
  assert.match(functionDefinition[1], /SECURITY DEFINER SET search_path = pg_catalog, pg_temp/)
  assert.match(functionDefinition[1], /FROM public\.consents\b/)

  const revoke = migrationSql.indexOf('REVOKE EXECUTE ON FUNCTION public.pramaan_has_active_consent(TEXT) FROM PUBLIC;')
  const grant = migrationSql.indexOf('GRANT EXECUTE ON FUNCTION public.pramaan_has_active_consent(TEXT) TO pramaan_runtime;')
  assert.ok(revoke >= 0)
  assert.ok(grant > revoke)
})
