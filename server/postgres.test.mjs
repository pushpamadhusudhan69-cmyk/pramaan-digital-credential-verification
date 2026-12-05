import 'dotenv/config'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { parse as parseEnv } from 'dotenv'
import pg from 'pg'
import { createApplication } from './index.mjs'
import { migratePostgres } from './database.mjs'

const connectionString = process.env.PRAMAAN_POSTGRES_TEST_DATABASE_URL
let testMigrationEnv = {}
try {
  testMigrationEnv = parseEnv(await readFile(new URL('../.env.test.migrate', import.meta.url), 'utf8'))
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
const migrationConnectionString = testMigrationEnv.PRAMAAN_POSTGRES_TEST_MIGRATION_DATABASE_URL
const { Pool } = pg
const enabled = process.env.PRAMAAN_POSTGRES_TESTS === 'true'
  && Boolean(connectionString)
  && Boolean(migrationConnectionString)

test('Supabase PostgreSQL CRUD, organisation isolation and consent gating', {
  skip: enabled ? false : 'Set the dedicated test database URL and PRAMAAN_POSTGRES_TESTS=true to run.',
}, async () => {
  await migratePostgres(migrationConnectionString, connectionString)
  const app = await createApplication({ databaseUrl: connectionString })
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const address = app.server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`
  const cleanupPool = new Pool({ connectionString: migrationConnectionString })
  let caseId = null

  async function request(url, { method = 'GET', token, body, headers = {} } = {}) {
    const requestHeaders = { ...headers }
    if (token) requestHeaders.Authorization = `Bearer ${token}`
    const response = await fetch(`${baseUrl}${url}`, { method, headers: requestHeaders, body })
    const responseBody = await response.json()
    return { status: response.status, body: responseBody }
  }

  async function login(username) {
    const result = await request('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'DemoPass!26' }),
    })
    assert.equal(result.status, 200)
    return result.body
  }

  try {
    const employer = await login('hr@nexus.demo')
    const candidate = await login('candidate@pramaan.demo')
    const issuer = await login('issuer@bmsce.demo')
    const created = await request('/api/cases', {
      method: 'POST',
      token: employer.token,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        candidate_email: candidate.user.username,
        position: 'PostgreSQL integration test',
        purpose: 'Synthetic consent and RLS test',
        verification_types: ['Education'],
        required_documents: ['Academic credential'],
      }),
    })
    assert.equal(created.status, 201)
    caseId = created.body.case.id

    const blockedVerification = await request(`/api/cases/${caseId}/verify`, { method: 'POST', token: employer.token })
    assert.equal(blockedVerification.status, 403)
    const hiddenFromIssuer = await request(`/api/cases/${caseId}`, { token: issuer.token })
    assert.equal(hiddenFromIssuer.status, 404)

    const companyContext = { ...employer.user }
    const privateRecordBeforeConsent = await app.db.withContext(companyContext, () =>
      app.db.prepare(`SELECT credential_id FROM credentials WHERE credential_id = ? AND organization_id = ?`)
        .get('BMS-2026-001', 'org-bmsce'),
    )
    assert.equal(privateRecordBeforeConsent, undefined)

    const consent = await request(`/api/cases/${caseId}/consent`, {
      method: 'POST',
      token: candidate.token,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ granted: true }),
    })
    assert.equal(consent.status, 200)
    assert.equal((await request(`/api/cases/${caseId}`, { token: issuer.token })).status, 200)
    const privateRecordAfterConsent = await app.db.withContext(companyContext, () =>
      app.db.prepare(`SELECT credential_id FROM credentials WHERE credential_id = ? AND organization_id = ?`)
        .get('BMS-2026-001', 'org-bmsce'),
    )
    assert.equal(privateRecordAfterConsent.credential_id, 'BMS-2026-001')

    const foreignContext = { userId: 'unrelated-user', organizationId: 'org-other', role: 'company_admin' }
    const foreignCase = await app.db.withContext(foreignContext, () =>
      app.db.prepare(`SELECT id FROM cases WHERE id = ?`).get(caseId),
    )
    assert.equal(foreignCase, undefined)

    const genuine = await request('/api/demo/credentials/genuine', { token: employer.token })
    const upload = new FormData()
    upload.append('file', new Blob([JSON.stringify(genuine.body)], { type: 'application/json' }), 'genuine.json')
    const uploaded = await request(`/api/cases/${caseId}/documents`, { method: 'POST', token: employer.token, body: upload })
    assert.equal(uploaded.status, 201)
    const verified = await request(`/api/cases/${caseId}/verify`, { method: 'POST', token: employer.token })
    assert.equal(verified.status, 200)
    assert.equal(verified.body.result.outcome, 'VERIFIED')

    const revoked = await request(`/api/cases/${caseId}/consent`, {
      method: 'POST',
      token: candidate.token,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ granted: false }),
    })
    assert.equal(revoked.status, 200)
    assert.equal((await request(`/api/cases/${caseId}`, { token: issuer.token })).status, 404)
    const privateRecordAfterRevocation = await app.db.withContext(companyContext, () =>
      app.db.prepare(`SELECT credential_id FROM credentials WHERE credential_id = ? AND organization_id = ?`)
        .get('BMS-2026-001', 'org-bmsce'),
    )
    assert.equal(privateRecordAfterRevocation, undefined)
  } finally {
    if (caseId) {
      const documents = await cleanupPool.query('SELECT storage_name FROM public.documents WHERE case_id = $1', [caseId])
      for (const document of documents.rows) {
        await rm(path.join(app.dataDir, 'uploads', document.storage_name), { force: true })
      }
      await cleanupPool.query('DELETE FROM public.audit_events WHERE case_id = $1', [caseId])
      await cleanupPool.query('DELETE FROM public.verification_results WHERE case_id = $1', [caseId])
      await cleanupPool.query('DELETE FROM public.issuer_responses WHERE case_id = $1', [caseId])
      await cleanupPool.query('DELETE FROM public.documents WHERE case_id = $1', [caseId])
      await cleanupPool.query('DELETE FROM public.consents WHERE case_id = $1', [caseId])
      await cleanupPool.query('DELETE FROM public.cases WHERE id = $1', [caseId])
    }
    await cleanupPool.end()
    await new Promise((resolve) => app.server.close(resolve))
    await app.db.close()
  }
})
