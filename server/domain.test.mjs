import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import {
  canonicalJson,
  compareCredential,
  extractCredential,
  sha256,
  signPayload,
  verifyPayload,
} from './domain.mjs'

test('canonical signing is stable and detects a modified credential', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const payload = { student_id: '1BM23EC001', cgpa: '8.72', issuer_id: 'BMSCE-SANDBOX' }
  const reordered = { issuer_id: 'BMSCE-SANDBOX', cgpa: '8.72', student_id: '1BM23EC001' }
  const signature = signPayload(payload, privateKey)

  assert.equal(canonicalJson(payload), canonicalJson(reordered))
  assert.equal(verifyPayload(reordered, signature, publicKey), true)
  assert.equal(verifyPayload({ ...payload, cgpa: '9.72' }, signature, publicKey), false)
})

test('comparison returns only exact issuer-record differences', () => {
  const issuer = { student_id: '1BM23EC001', student_name: 'Rahul Sharma', cgpa: '8.72' }
  const uploaded = { student_id: '1BM23EC001', student_name: 'Rahul Sharma', cgpa: '9.72' }

  assert.deepEqual(compareCredential(uploaded, issuer), [
    { field: 'cgpa', submitted: '9.72', issuer: '8.72' },
  ])
})

test('credential extraction distinguishes structured, text and unsupported documents', () => {
  const json = Buffer.from(JSON.stringify({ payload: { credential_id: 'BMS-2026-001' }, signature: 'abc' }))
  const text = Buffer.from('Credential ID: BMS-2026-001\nCGPA: 8.72')
  const image = Buffer.from('not OCR readable')

  assert.equal(extractCredential(json, 'credential.json').extraction, 'STRUCTURED')
  assert.equal(extractCredential(text, 'credential.txt').payload.cgpa, '8.72')
  assert.equal(extractCredential(image, 'scan.png').extraction, 'UNAVAILABLE')
  assert.match(sha256(text), /^[a-f0-9]{64}$/)
})

