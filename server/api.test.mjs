import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

test('issuer consent gates uploads and the API detects an altered signed credential', async () => {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'pramaan-api-test-'))
  process.env.PRAMAAN_DATA_DIR = dataDir
  const { createApplication } = await import('./index.mjs')
  const app = await createApplication({ databaseUrl: null })
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve))
  const address = app.server.address()
  const baseUrl = `http://127.0.0.1:${address.port}`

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
    return result.body.token
  }

  try {
    const companyToken = await login('hr@nexus.demo')
    const candidateToken = await login('candidate@pramaan.demo')
    const issuerToken = await login('issuer@bmsce.demo')
    const initialCases = await request('/api/cases', { token: companyToken })
    const health = await request('/api/health')
    assert.equal(health.status, 200)
    assert.equal(health.body.database, 'sqlite')
    const seededCase = initialCases.body.cases.find((item) => item.id === 'case-demo-001')
    assert.ok(seededCase)

    const earlyVerify = await request(`/api/cases/${seededCase.id}/verify`, { method: 'POST', token: companyToken })
    assert.equal(earlyVerify.status, 403)
    assert.equal(earlyVerify.body.error.code, 'consent_required')
    const issuerBeforeConsent = await request(`/api/cases/${seededCase.id}`, { token: issuerToken })
    assert.equal(issuerBeforeConsent.status, 404)
    const issuerListBeforeConsent = await request('/api/cases', { token: issuerToken })
    assert.equal(issuerListBeforeConsent.body.cases.some((item) => item.id === seededCase.id), false)

    const consent = await request(`/api/cases/${seededCase.id}/consent`, {
      method: 'POST',
      token: candidateToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ granted: true }),
    })
    assert.equal(consent.status, 200)
    assert.equal(consent.body.granted, true)
    const issuerListAfterConsent = await request('/api/cases', { token: issuerToken })
    assert.equal(issuerListAfterConsent.body.cases.some((item) => item.id === seededCase.id), true)

    const genuine = await request('/api/demo/credentials/genuine', { token: companyToken })
    assert.equal(genuine.status, 200)
    const genuineUpload = new FormData()
    genuineUpload.append('file', new Blob([JSON.stringify(genuine.body)], { type: 'application/json' }), 'genuine.json')
    const uploaded = await request(`/api/cases/${seededCase.id}/documents`, { method: 'POST', token: companyToken, body: genuineUpload })
    assert.equal(uploaded.status, 201)
    const verified = await request(`/api/cases/${seededCase.id}/verify`, { method: 'POST', token: companyToken })
    assert.equal(verified.status, 200)
    assert.equal(verified.body.result.outcome, 'VERIFIED')

    const issuerCannotReadEmployerCase = await request(`/api/cases/${seededCase.id}`, { token: issuerToken })
    assert.equal(issuerCannotReadEmployerCase.status, 200)

    const created = await request('/api/cases', {
      method: 'POST',
      token: companyToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        candidate_email: 'candidate@pramaan.demo',
        position: 'Graduate Engineer',
        purpose: 'Altered document demonstration',
        verification_types: ['Education'],
        required_documents: ['Academic credential'],
      }),
    })
    assert.equal(created.status, 201)
    const alteredCaseId = created.body.case.id
    const initialConsent = await request(`/api/cases/${alteredCaseId}/consent`, {
      method: 'POST',
      token: candidateToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ granted: true }),
    })
    assert.equal(initialConsent.status, 200)

    const forbiddenInstitutionChange = await request(`/api/cases/${alteredCaseId}`, {
      method: 'PATCH',
      token: issuerToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ issuer_id: 'org-northstar' }),
    })
    assert.equal(forbiddenInstitutionChange.status, 403)

    const institutionChange = await request(`/api/cases/${alteredCaseId}`, {
      method: 'PATCH',
      token: companyToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ issuer_id: 'org-northstar' }),
    })
    assert.equal(institutionChange.status, 200)
    assert.equal(institutionChange.body.case.issuer_id, 'org-northstar')
    assert.equal(institutionChange.body.case.status, 'PENDING_CONSENT')
    assert.equal(institutionChange.body.consent_reset, true)

    const consentAfterChange = await request(`/api/cases/${alteredCaseId}`, { token: companyToken })
    assert.equal(consentAfterChange.body.consent.granted, false)
    assert.ok(consentAfterChange.body.consent.revoked_at)
    const verifyBeforeReconsent = await request(`/api/cases/${alteredCaseId}/verify`, { method: 'POST', token: companyToken })
    assert.equal(verifyBeforeReconsent.status, 403)
    assert.equal(verifyBeforeReconsent.body.error.code, 'consent_required')

    const completedCaseChange = await request(`/api/cases/${seededCase.id}`, {
      method: 'PATCH',
      token: companyToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ issuer_id: 'org-northstar' }),
    })
    assert.equal(completedCaseChange.status, 409)

    const restoredInstitution = await request(`/api/cases/${alteredCaseId}`, {
      method: 'PATCH',
      token: companyToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ issuer_id: 'org-bmsce' }),
    })
    assert.equal(restoredInstitution.status, 200)
    assert.equal(restoredInstitution.body.case.issuer_id, 'org-bmsce')

    const alteredConsent = await request(`/api/cases/${alteredCaseId}/consent`, {
      method: 'POST',
      token: candidateToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ granted: true }),
    })
    assert.equal(alteredConsent.status, 200)

    const altered = await request('/api/demo/credentials/altered', { token: companyToken })
    const alteredUpload = new FormData()
    alteredUpload.append('file', new Blob([JSON.stringify(altered.body)], { type: 'application/json' }), 'altered.json')
    const uploadAltered = await request(`/api/cases/${alteredCaseId}/documents`, { method: 'POST', token: companyToken, body: alteredUpload })
    assert.equal(uploadAltered.status, 201)
    const mismatch = await request(`/api/cases/${alteredCaseId}/verify`, { method: 'POST', token: companyToken })
    assert.equal(mismatch.status, 200)
    assert.equal(mismatch.body.result.outcome, 'RECORD MISMATCH')
    assert.ok(mismatch.body.result.mismatches.some((item) => item.field === 'cgpa' && item.submitted === '9.72' && item.issuer === '8.72'))
    assert.equal(mismatch.body.result.checks.find((item) => item.check === 'Credential signature').result, 'SIGNATURE INVALID')

    const report = await request(`/api/cases/${alteredCaseId}/report`, { token: companyToken })
    assert.equal(report.status, 200)
    assert.ok(report.body.timeline.some((event) => event.action === 'consent.granted'))
    assert.ok(report.body.timeline.some((event) => event.action === 'verification.completed'))
  } finally {
    await app.db.close()
    await new Promise((resolve) => app.server.close(resolve))
    await rm(dataDir, { recursive: true, force: true })
    delete process.env.PRAMAAN_DATA_DIR
  }
})
