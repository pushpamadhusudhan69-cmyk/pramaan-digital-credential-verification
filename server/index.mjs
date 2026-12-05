import 'dotenv/config'
import { createServer } from 'node:http'
import {
  createHmac,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto'
import { mkdir, readFile, writeFile, chmod, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Busboy from 'busboy'
import {
  createEvidenceChecks,
  extractCredential,
  sha256,
  signPayload,
  verifyPayload,
} from './domain.mjs'
import { createPostgresDatabase, createSqliteDatabase } from './database.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA_DIR = path.resolve(process.env.PRAMAAN_DATA_DIR || path.join(ROOT, 'data'))
const FRONTEND_DIR = path.join(ROOT, 'dist')
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
const KEY_DIR = path.join(DATA_DIR, 'issuer-keys')
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const DEMO_PASSWORD = 'DemoPass!26'
const DEMO_ACCOUNTS = [
  { username: 'admin@pramaan.demo', role: 'platform_admin', orgId: 'org-pramaan' },
  { username: 'issuer@bmsce.demo', role: 'institution_admin', orgId: 'org-bmsce' },
  { username: 'records@bmsce.demo', role: 'institution_records_officer', orgId: 'org-bmsce' },
  { username: 'company@nexus.demo', role: 'company_admin', orgId: 'org-nexus' },
  { username: 'hr@nexus.demo', role: 'hr_verification_officer', orgId: 'org-nexus' },
  { username: 'candidate@pramaan.demo', role: 'candidate', orgId: null },
]

export class ApiError extends Error {
  constructor(status, message, code = 'request_failed') {
    super(message)
    this.status = status
    this.code = code
  }
}

function now() {
  return new Date().toISOString()
}

function asJson(value) {
  return JSON.stringify(value)
}

function parseJson(value, fallback = null) {
  try {
    return JSON.parse(value)
  } catch {
    return fallback
  }
}

function passwordDigest(password, salt) {
  return scryptSync(password, salt, 64).toString('hex')
}

function passwordMatches(password, stored) {
  const [salt, digest] = String(stored || '').split(':')
  if (!salt || !digest) return false
  const actual = Buffer.from(passwordDigest(password, salt), 'hex')
  const expected = Buffer.from(digest, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

function canonicalBase64(value) {
  return Buffer.from(value).toString('base64url')
}

function safeEqualText(left, right) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

async function loadSecret() {
  const configured = process.env.PRAMAAN_JWT_SECRET
  if (configured && configured.length >= 32) return Buffer.from(configured)
  if (configured) throw new Error('PRAMAAN_JWT_SECRET must contain at least 32 characters.')
  const secretPath = path.join(DATA_DIR, '.jwt-secret')
  try {
    return await readFile(secretPath)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const secret = randomBytes(48)
    await writeFile(secretPath, secret, { flag: 'wx', mode: 0o600 })
    try { await chmod(secretPath, 0o600) } catch { /* Windows ACLs are managed by the host. */ }
    return secret
  }
}

function createSchema(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('platform','issuer','company')),
      sandbox INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      organization_id TEXT REFERENCES organizations(id),
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL,
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS issuer_keys (
      organization_id TEXT PRIMARY KEY REFERENCES organizations(id),
      public_key_pem TEXT NOT NULL,
      key_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id),
      student_id TEXT NOT NULL,
      full_name TEXT NOT NULL,
      programme TEXT NOT NULL,
      academic_year TEXT NOT NULL,
      qualification TEXT NOT NULL,
      cgpa TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(organization_id, student_id)
    );
    CREATE TABLE IF NOT EXISTS credentials (
      credential_id TEXT PRIMARY KEY,
      organization_id TEXT NOT NULL REFERENCES organizations(id),
      student_record_id TEXT NOT NULL REFERENCES students(id),
      payload_json TEXT NOT NULL,
      signature TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('ISSUED','REVOKED')),
      issued_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      company_id TEXT NOT NULL REFERENCES organizations(id),
      issuer_id TEXT NOT NULL REFERENCES organizations(id),
      candidate_user_id TEXT NOT NULL REFERENCES users(id),
      candidate_name TEXT NOT NULL,
      position TEXT NOT NULL,
      verification_types_json TEXT NOT NULL,
      required_documents_json TEXT NOT NULL,
      purpose TEXT NOT NULL,
      status TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS consents (
      case_id TEXT PRIMARY KEY REFERENCES cases(id),
      candidate_user_id TEXT NOT NULL REFERENCES users(id),
      granted INTEGER NOT NULL,
      scope_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL REFERENCES cases(id),
      uploaded_by TEXT NOT NULL REFERENCES users(id),
      original_name TEXT NOT NULL,
      content_type TEXT NOT NULL,
      storage_name TEXT NOT NULL UNIQUE,
      sha256 TEXT NOT NULL,
      extraction_json TEXT NOT NULL,
      extraction_status TEXT NOT NULL,
      uploaded_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS issuer_responses (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL REFERENCES cases(id),
      credential_id TEXT NOT NULL,
      issuer_id TEXT NOT NULL REFERENCES organizations(id),
      response_json TEXT NOT NULL,
      signature TEXT NOT NULL,
      signature_valid INTEGER NOT NULL,
      received_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS verification_results (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL REFERENCES cases(id),
      document_id TEXT NOT NULL REFERENCES documents(id),
      outcome TEXT NOT NULL,
      checks_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      organization_id TEXT REFERENCES organizations(id),
      actor_user_id TEXT REFERENCES users(id),
      case_id TEXT REFERENCES cases(id),
      action TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_cases_company ON cases(company_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_cases_candidate ON cases(candidate_user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_cases_issuer ON cases(issuer_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_students_issuer ON students(organization_id, student_id);
    CREATE INDEX IF NOT EXISTS idx_credentials_issuer ON credentials(organization_id, credential_id);
    CREATE INDEX IF NOT EXISTS idx_documents_case ON documents(case_id, uploaded_at);
    CREATE INDEX IF NOT EXISTS idx_audit_org ON audit_events(organization_id, created_at);
  `)
}

async function loadOrCreateIssuerKey(db, organizationId) {
  const publicFile = path.join(KEY_DIR, `${organizationId}.public.pem`)
  const privateFile = path.join(KEY_DIR, `${organizationId}.private.pem`)
  let publicKey
  let privateKey
  try {
    publicKey = await readFile(publicFile, 'utf8')
    privateKey = await readFile(privateFile, 'utf8')
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const pair = generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    })
    publicKey = pair.publicKey
    privateKey = pair.privateKey
    await writeFile(privateFile, privateKey, { flag: 'wx', mode: 0o600 })
    await writeFile(publicFile, publicKey, { flag: 'wx', mode: 0o644 })
    try { await chmod(privateFile, 0o600) } catch { /* Windows ACLs are managed by the host. */ }
  }
  await db.prepare(`INSERT OR IGNORE INTO issuer_keys(organization_id, public_key_pem, key_id, created_at)
    VALUES(?, ?, ?, ?)`).run(organizationId, publicKey, `${organizationId}-ed25519-v1`, now())
  return { publicKey, privateKey }
}

async function recordAudit(db, { organizationId = null, actorUserId = null, caseId = null, action, detail = {} }) {
  await db.prepare(`INSERT INTO audit_events(id, organization_id, actor_user_id, case_id, action, detail_json, created_at)
    VALUES(?, ?, ?, ?, ?, ?, ?)`).run(randomUUID(), organizationId, actorUserId, caseId, action, asJson(detail), now())
}

async function seedData(db, keys) {
  const createdAt = now()
  const organizations = [
    ['org-pramaan', 'PRAMAAN Network Sandbox', 'platform'],
    ['org-bmsce', 'BMSCE University Sandbox', 'issuer'],
    ['org-nexus', 'Nexus Technologies Sandbox', 'company'],
    ['org-northstar', 'Northstar Institute Sandbox', 'issuer'],
  ]
  const addOrganization = db.prepare(`INSERT OR IGNORE INTO organizations(id, name, kind, created_at) VALUES(?, ?, ?, ?)`)
  for (const [id, name, kind] of organizations) await addOrganization.run(id, name, kind, createdAt)

  const addUser = db.prepare(`INSERT OR IGNORE INTO users(id, username, display_name, role, organization_id, password_hash, created_at)
    VALUES(?, ?, ?, ?, ?, ?, ?)`)
  const accountDetails = [
    ['user-admin', 'admin@pramaan.demo', 'PRAMAAN Network Admin', 'platform_admin', 'org-pramaan'],
    ['user-issuer-admin', 'issuer@bmsce.demo', 'BMSCE Issuer Admin', 'institution_admin', 'org-bmsce'],
    ['user-records', 'records@bmsce.demo', 'BMSCE Records Officer', 'institution_records_officer', 'org-bmsce'],
    ['user-company-admin', 'company@nexus.demo', 'Nexus Company Admin', 'company_admin', 'org-nexus'],
    ['user-hr', 'hr@nexus.demo', 'Nexus HR Officer', 'hr_verification_officer', 'org-nexus'],
    ['user-candidate', 'candidate@pramaan.demo', 'Rahul Sharma', 'candidate', null],
  ]
  const salt = 'pramaan-demo-account-salt-v1'
  for (const [id, username, displayName, role, orgId] of accountDetails) {
    await addUser.run(id, username, displayName, role, orgId, `${salt}:${passwordDigest(DEMO_PASSWORD, salt)}`, createdAt)
  }

  const addStudent = db.prepare(`INSERT OR IGNORE INTO students
    (id, organization_id, student_id, full_name, programme, academic_year, qualification, cgpa, created_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  await addStudent.run('student-bms-rahul', 'org-bmsce', '1BM23EC001', 'Rahul Sharma', 'B.E. ECE', '2023–2027', 'Bachelor of Engineering', '8.72', createdAt)
  await addStudent.run('student-bms-ananya', 'org-bmsce', '1BM23CS018', 'Ananya Rao', 'B.E. CSE', '2023–2027', 'Bachelor of Engineering', '9.10', createdAt)
  await addStudent.run('student-northstar-mira', 'org-northstar', 'NSU-2024-009', 'Mira Patel', 'B.Sc. Data Science', '2024–2027', 'Bachelor of Science', '8.41', createdAt)

  const addCredential = db.prepare(`INSERT OR IGNORE INTO credentials
    (credential_id, organization_id, student_record_id, payload_json, signature, status, issued_at)
    VALUES(?, ?, ?, ?, ?, 'ISSUED', ?)`)
  const credentialSeeds = [
    ['BMS-2026-001', 'org-bmsce', 'student-bms-rahul', '1BM23EC001', 'Rahul Sharma', 'B.E. ECE', '2023–2027', 'Bachelor of Engineering', '8.72'],
    ['BMS-2026-002', 'org-bmsce', 'student-bms-ananya', '1BM23CS018', 'Ananya Rao', 'B.E. CSE', '2023–2027', 'Bachelor of Engineering', '9.10'],
    ['NSU-2026-001', 'org-northstar', 'student-northstar-mira', 'NSU-2024-009', 'Mira Patel', 'B.Sc. Data Science', '2024–2027', 'Bachelor of Science', '8.41'],
  ]
  for (const [credentialId, orgId, studentRecordId, studentId, studentName, programme, academicYear, qualification, cgpa] of credentialSeeds) {
    const issuedAt = '2026-12-01T10:00:00.000Z'
    const payload = {
      academic_year: academicYear,
      cgpa,
      credential_id: credentialId,
      issued_at: issuedAt,
      issuer_id: orgId === 'org-bmsce' ? 'BMSCE-SANDBOX' : 'NORTHSTAR-SANDBOX',
      programme,
      qualification,
      status: 'ISSUED',
      student_id: studentId,
      student_name: studentName,
    }
    await addCredential.run(credentialId, orgId, studentRecordId, asJson(payload), signPayload(payload, keys.get(orgId).privateKey), issuedAt)
  }

  await db.prepare(`INSERT OR IGNORE INTO cases
    (id, company_id, issuer_id, candidate_user_id, candidate_name, position, verification_types_json, required_documents_json, purpose, status, created_by, created_at, updated_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    'case-demo-001',
    'org-nexus',
    'org-bmsce',
    'user-candidate',
    'Rahul Sharma',
    'Graduate Engineer',
    asJson(['Education']),
    asJson(['Academic credential']),
    'Pre-employment education verification',
    'PENDING_CONSENT',
    'user-hr',
    createdAt,
    createdAt,
  )
}

function sendJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(data)
}

function sendError(res, error) {
  const status = error instanceof ApiError ? error.status : 500
  if (status === 500) console.error('[pramaan-api] request failed:', error)
  sendJson(res, status, {
    error: {
      code: error instanceof ApiError ? error.code : 'internal_error',
      message: status === 500 ? 'An unexpected server error occurred.' : error.message,
    },
  })
}

async function readJson(req, limit = 1024 * 1024) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new ApiError(413, 'Request body exceeds the allowed size.', 'body_too_large')
    chunks.push(chunk)
  }
  if (!size) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new ApiError(400, 'Request body must contain valid JSON.', 'invalid_json')
  }
}

function signToken(payload, secret) {
  const header = canonicalBase64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = canonicalBase64(JSON.stringify(payload))
  const unsigned = `${header}.${body}`
  const signature = createHmac('sha256', secret).update(unsigned).digest('base64url')
  return `${unsigned}.${signature}`
}

function validateToken(token, secret) {
  const parts = token.split('.')
  if (parts.length !== 3) throw new ApiError(401, 'Session is invalid. Sign in again.', 'invalid_session')
  const unsigned = `${parts[0]}.${parts[1]}`
  const expected = createHmac('sha256', secret).update(unsigned).digest('base64url')
  if (!safeEqualText(expected, parts[2])) throw new ApiError(401, 'Session is invalid. Sign in again.', 'invalid_session')
  let payload
  try { payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) } catch {
    throw new ApiError(401, 'Session is invalid. Sign in again.', 'invalid_session')
  }
  if (!payload.sub || !payload.jti || payload.exp < Date.now() / 1000) throw new ApiError(401, 'Session has expired. Sign in again.', 'session_expired')
  return payload
}

async function getUserFromRequest(req, db, secret, required = true) {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) {
    if (!required) return null
    throw new ApiError(401, 'Sign in is required.', 'authentication_required')
  }
  const payload = validateToken(header.slice(7), secret)
  return db.withContext({ userId: payload.sub }, async () => {
  const session = await db.prepare(`SELECT id, user_id, expires_at, revoked_at FROM sessions WHERE id = ?`).get(payload.jti)
  if (!session || session.revoked_at || session.expires_at < Date.now() / 1000 || session.user_id !== payload.sub) {
    throw new ApiError(401, 'Session is no longer active. Sign in again.', 'session_revoked')
  }
  const user = await db.prepare(`SELECT id, username, display_name, role, organization_id, active FROM users WHERE id = ?`).get(payload.sub)
  if (!user || !user.active) throw new ApiError(401, 'Account is inactive.', 'account_inactive')
  return user
  })
}

function requireRoles(user, roles) {
  if (!roles.includes(user.role)) throw new ApiError(403, 'Your role is not permitted to perform this action.', 'forbidden')
}

async function getCase(db, caseId) {
  const row = await db.prepare(`SELECT * FROM cases WHERE id = ?`).get(caseId)
  if (!row) throw new ApiError(404, 'Verification case was not found.', 'case_not_found')
  return row
}

async function canAccessCase(db, user, caseRow) {
  if (user.role === 'platform_admin') return true
  if (user.role === 'candidate') return caseRow.candidate_user_id === user.id
  if (['company_admin', 'hr_verification_officer'].includes(user.role)) return caseRow.company_id === user.organization_id
  if (['institution_admin', 'institution_records_officer'].includes(user.role) && caseRow.issuer_id === user.organization_id) {
    const consent = await db.prepare(`SELECT granted, revoked_at FROM consents WHERE case_id = ?`).get(caseRow.id)
    return Boolean(consent?.granted && !consent.revoked_at)
  }
  return false
}

async function requireCaseAccess(db, user, caseRow) {
  if (!await canAccessCase(db, user, caseRow)) throw new ApiError(404, 'Verification case was not found.', 'case_not_found')
}

function publicCase(row) {
  return {
    id: row.id,
    company_id: row.company_id,
    issuer_id: row.issuer_id,
    candidate_user_id: row.candidate_user_id,
    candidate_name: row.candidate_name,
    position: row.position,
    verification_types: parseJson(row.verification_types_json, []),
    required_documents: parseJson(row.required_documents_json, []),
    purpose: row.purpose,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

async function getConsent(db, caseId) {
  return await db.prepare(`SELECT * FROM consents WHERE case_id = ?`).get(caseId) || null
}

async function ensureConsent(db, caseRow) {
  const consent = await getConsent(db, caseRow.id)
  if (!consent || !consent.granted || consent.revoked_at) {
    throw new ApiError(403, 'Issuer verification is blocked until the candidate grants current consent.', 'consent_required')
  }
  return consent
}

function safeFilename(filename) {
  const base = path.basename(String(filename || 'credential')).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120)
  return base || 'credential'
}

async function saveMultipart(req, storageDir) {
  if (!req.headers['content-type']?.toLowerCase().startsWith('multipart/form-data')) {
    throw new ApiError(415, 'Upload must use multipart/form-data.', 'invalid_upload_type')
  }
  const parser = Busboy({ headers: req.headers, limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4 } })
  let result = null
  let fileError = null
  const done = new Promise((resolve, reject) => {
    parser.on('file', (field, stream, info) => {
      if (field !== 'file' || result) {
        fileError = new ApiError(400, 'Provide one document using the "file" field.', 'invalid_upload')
        stream.resume()
        return
      }
      const originalName = safeFilename(info.filename)
      const extension = path.extname(originalName).toLowerCase()
      const allowedExtensions = new Set(['.json', '.txt', '.csv', '.pdf', '.png', '.jpg', '.jpeg'])
      if (!allowedExtensions.has(extension)) {
        fileError = new ApiError(415, 'Supported uploads are JSON, TXT, CSV, PDF, PNG and JPG.', 'unsupported_file_type')
        stream.resume()
        return
      }
      const chunks = []
      let bytes = 0
      stream.on('data', (chunk) => {
        bytes += chunk.length
        chunks.push(chunk)
      })
      stream.on('limit', () => { fileError = new ApiError(413, 'Document exceeds the 5 MB upload limit.', 'file_too_large') })
      stream.on('end', () => {
        if (!fileError) result = { originalName, extension, contentType: info.mimeType || 'application/octet-stream', buffer: Buffer.concat(chunks), bytes }
      })
    })
    parser.on('error', reject)
    parser.on('finish', resolve)
    req.on('aborted', () => reject(new ApiError(400, 'Upload was interrupted.', 'upload_interrupted')))
  })
  req.pipe(parser)
  await done
  if (fileError) throw fileError
  if (!result || !result.bytes) throw new ApiError(400, 'Choose a non-empty document to upload.', 'empty_upload')
  await mkdir(storageDir, { recursive: true })
  result.storageName = `${randomUUID()}.bin`
  await writeFile(path.join(storageDir, result.storageName), result.buffer, { flag: 'wx', mode: 0o600 })
  return result
}

async function issuerPublicKey(db, organizationId) {
  const key = await db.prepare(`SELECT public_key_pem, key_id FROM issuer_keys WHERE organization_id = ?`).get(organizationId)
  if (!key) throw new ApiError(503, 'Issuer public key is not registered.', 'issuer_key_missing')
  return key
}

async function issuerPrivateKey(organizationId) {
  try {
    return await readFile(path.join(KEY_DIR, `${organizationId}.private.pem`), 'utf8')
  } catch {
    throw new ApiError(503, 'Issuer signing key is unavailable.', 'issuer_unavailable')
  }
}

function issuerResponsePayload(credential) {
  return {
    academic_year: credential.payload.academic_year,
    cgpa: credential.payload.cgpa,
    credential_id: credential.payload.credential_id,
    issued_at: credential.payload.issued_at,
    issuer_id: credential.payload.issuer_id,
    programme: credential.payload.programme,
    qualification: credential.payload.qualification,
    status: credential.status,
    student_id: credential.payload.student_id,
    student_name: credential.payload.student_name,
  }
}

async function verifyCase(db, caseRow, documentRow, secretData) {
  if (process.env.PRAMAAN_DEMO_ISSUER_UNAVAILABLE === 'true') {
    throw new ApiError(503, 'The local issuer connector is currently unavailable. No verification result was created.', 'issuer_unavailable')
  }
  const extraction = parseJson(documentRow.extraction_json, {})
  const uploaded = extraction.payload
  const credentialId = uploaded?.credential_id
  if (!credentialId) throw new ApiError(422, 'The uploaded file does not contain a credential identifier. No issuer lookup was attempted.', 'credential_id_missing')
  const credentialRow = await db.prepare(`SELECT * FROM credentials WHERE credential_id = ? AND organization_id = ?`).get(credentialId, caseRow.issuer_id)
  if (!credentialRow) throw new ApiError(404, 'The issuer connector has no matching original record for this credential.', 'issuer_record_not_found')

  const original = parseJson(credentialRow.payload_json)
  const signedResponse = issuerResponsePayload({ payload: original, status: credentialRow.status })
  const privateKey = await issuerPrivateKey(caseRow.issuer_id)
  const responseSignature = signPayload(signedResponse, privateKey)
  const publicKey = await issuerPublicKey(db, caseRow.issuer_id)
  const issuerResponseValid = verifyPayload(signedResponse, responseSignature, publicKey.public_key_pem)
  const credentialSignatureValid = extraction.signature
    ? verifyPayload(uploaded, extraction.signature, publicKey.public_key_pem)
    : null
  const resultSet = createEvidenceChecks({
    uploaded,
    original,
    credentialSignatureValid,
    issuerResponseValid,
    fingerprint: documentRow.sha256,
    extraction: extraction.extraction_status,
  })

  let outcome = 'INCONCLUSIVE'
  if (!issuerResponseValid) outcome = 'UNVERIFIED'
  else if (resultSet.mismatches.length) outcome = 'RECORD MISMATCH'
  else if (credentialSignatureValid === false) outcome = 'SIGNATURE INVALID'
  else if (credentialRow.status === 'REVOKED') outcome = 'RECORD MISMATCH'
  else if (extraction.payload && extraction.extraction_status !== 'UNAVAILABLE') outcome = 'VERIFIED'
  else outcome = 'UNVERIFIED'

  const timestamp = now()
  const responseId = randomUUID()
  await db.prepare(`INSERT INTO issuer_responses(id, case_id, credential_id, issuer_id, response_json, signature, signature_valid, received_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?)`).run(responseId, caseRow.id, credentialId, caseRow.issuer_id, asJson(signedResponse), responseSignature, issuerResponseValid ? 1 : 0, timestamp)
  const resultId = randomUUID()
  await db.prepare(`INSERT INTO verification_results(id, case_id, document_id, outcome, checks_json, created_at)
    VALUES(?, ?, ?, ?, ?, ?)`).run(resultId, caseRow.id, documentRow.id, outcome, asJson(resultSet.checks), timestamp)
  await db.prepare(`UPDATE cases SET status = ?, updated_at = ? WHERE id = ?`).run('COMPLETED', timestamp, caseRow.id)
  await recordAudit(db, {
    organizationId: caseRow.company_id,
    actorUserId: secretData.userId,
    caseId: caseRow.id,
    action: 'verification.completed',
    detail: { resultId, outcome, credentialId, issuerResponseValid, mismatchCount: resultSet.mismatches.length },
  })
  await recordAudit(db, {
    organizationId: caseRow.issuer_id,
    actorUserId: null,
    caseId: caseRow.id,
    action: 'issuer.response.signed',
    detail: { resultId, credentialId, companyId: caseRow.company_id },
  })
  return { id: resultId, case_id: caseRow.id, outcome, checks: resultSet.checks, mismatches: resultSet.mismatches, created_at: timestamp }
}

async function listCasesForUser(db, user) {
  let rows
  if (user.role === 'platform_admin') {
    rows = await db.prepare(`SELECT * FROM cases ORDER BY created_at DESC`).all()
  } else if (user.role === 'candidate') {
    rows = await db.prepare(`SELECT * FROM cases WHERE candidate_user_id = ? ORDER BY created_at DESC`).all(user.id)
  } else if (['institution_admin', 'institution_records_officer'].includes(user.role)) {
    rows = await db.prepare(`SELECT c.* FROM cases c JOIN consents x ON x.case_id = c.id
      WHERE c.issuer_id = ? AND x.granted = 1 AND x.revoked_at IS NULL ORDER BY c.created_at DESC`).all(user.organization_id)
  } else {
    rows = await db.prepare(`SELECT * FROM cases WHERE company_id = ? ORDER BY created_at DESC`).all(user.organization_id)
  }
  return rows.map(publicCase)
}

async function serveFile(res, storagePath, filename, contentType) {
  let buffer
  try {
    buffer = await readFile(storagePath)
  } catch {
    throw new ApiError(404, 'Stored document is unavailable.', 'document_unavailable')
  }
  res.writeHead(200, {
    'Content-Type': contentType || 'application/octet-stream',
    'Content-Length': buffer.length,
    'Content-Disposition': `attachment; filename="${safeFilename(filename)}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(buffer)
}

async function getResult(db, caseId) {
  const row = await db.prepare(`SELECT * FROM verification_results WHERE case_id = ? ORDER BY created_at DESC LIMIT 1`).get(caseId)
  return row ? {
    id: row.id,
    case_id: row.case_id,
    outcome: row.outcome,
    checks: parseJson(row.checks_json, []),
    created_at: row.created_at,
  } : null
}

async function getDocuments(db, caseId) {
  const rows = await db.prepare(`SELECT id, case_id, uploaded_by, original_name, content_type, sha256, extraction_json, extraction_status, uploaded_at
    FROM documents WHERE case_id = ? ORDER BY uploaded_at DESC`).all(caseId)
  return rows.map((row) => ({
    id: row.id,
    case_id: row.case_id,
    uploaded_by: row.uploaded_by,
    original_name: row.original_name,
    content_type: row.content_type,
    sha256: row.sha256,
    extracted: parseJson(row.extraction_json, {}),
    extraction_status: row.extraction_status,
    uploaded_at: row.uploaded_at,
  }))
}

async function getTimeline(db, caseId) {
  const rows = await db.prepare(`SELECT id, actor_user_id, action, detail_json, created_at FROM audit_events
    WHERE case_id = ? ORDER BY created_at ASC, id ASC`).all(caseId)
  return rows.map((row) => ({
    id: row.id,
    actor_user_id: row.actor_user_id,
    action: row.action,
    detail: parseJson(row.detail_json, {}),
    created_at: row.created_at,
  }))
}

async function getIssuerInfo(db, orgId) {
  const org = await db.prepare(`SELECT id, name, kind, sandbox FROM organizations WHERE id = ? AND kind = 'issuer'`).get(orgId)
  if (!org) throw new ApiError(404, 'Sandbox issuer was not found.', 'issuer_not_found')
  const key = await issuerPublicKey(db, orgId)
  return { ...org, key_id: key.key_id, public_key_pem: key.public_key_pem }
}

function setCors(req, res) {
  const configured = (process.env.PRAMAAN_CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173').split(',').map((item) => item.trim())
  const origin = req.headers.origin
  if (origin && configured.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  res.setHeader('Access-Control-Max-Age', '600')
}

async function serveFrontend(req, res, pathname) {
  if (process.env.NODE_ENV !== 'production' || !['GET', 'HEAD'].includes(req.method || '')) return false
  if (pathname === '/api' || pathname.startsWith('/api/')) return false

  let decodedPath
  try {
    decodedPath = decodeURIComponent(pathname)
  } catch {
    return false
  }
  if (decodedPath.includes('\0')) return false

  const requestedPath = path.resolve(FRONTEND_DIR, `.${decodedPath}`)
  if (requestedPath !== FRONTEND_DIR && !requestedPath.startsWith(`${FRONTEND_DIR}${path.sep}`)) return false

  let filePath = requestedPath
  try {
    const fileInfo = await stat(filePath)
    if (fileInfo.isDirectory()) filePath = path.join(filePath, 'index.html')
    else if (!fileInfo.isFile()) return false
  } catch (error) {
    if (error.code !== 'ENOENT' || path.extname(decodedPath)) return false
    filePath = path.join(FRONTEND_DIR, 'index.html')
  }

  let body
  try {
    body = await readFile(filePath)
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }

  const contentTypes = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.ico': 'image/x-icon',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
  }
  res.writeHead(200, {
    'Content-Length': body.length,
    'Content-Type': contentTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(req.method === 'HEAD' ? undefined : body)
  return true
}

export async function createApplication(options = {}) {
  await mkdir(UPLOAD_DIR, { recursive: true })
  await mkdir(KEY_DIR, { recursive: true })
  const secret = await loadSecret()
  const dbPath = path.join(DATA_DIR, process.env.PRAMAAN_DB_FILE || 'pramaan.sqlite')
  const databaseUrl = options.databaseUrl === undefined ? process.env.PRAMAAN_DATABASE_URL : options.databaseUrl
  const db = databaseUrl ? await createPostgresDatabase(databaseUrl) : createSqliteDatabase(dbPath)
  if (db.mode === 'sqlite') createSchema(db)
  const keys = new Map()
  await db.withContext({ userId: 'pramaan-seed', role: 'platform_admin' }, async () => {
    const addOrganization = db.prepare(`INSERT OR IGNORE INTO organizations(id, name, kind, created_at) VALUES(?, ?, ?, ?)`)
    await addOrganization.run('org-pramaan', 'PRAMAAN Network Sandbox', 'platform', now())
    await addOrganization.run('org-bmsce', 'BMSCE University Sandbox', 'issuer', now())
    await addOrganization.run('org-nexus', 'Nexus Technologies Sandbox', 'company', now())
    await addOrganization.run('org-northstar', 'Northstar Institute Sandbox', 'issuer', now())
    for (const orgId of ['org-bmsce', 'org-northstar']) keys.set(orgId, await loadOrCreateIssuerKey(db, orgId))
    await seedData(db, keys)
    if (db.mode === 'postgres') {
      const addMembership = db.prepare(`INSERT INTO organization_memberships
        (id, organization_id, user_id, role, created_at) VALUES(?, ?, ?, ?, ?)
        ON CONFLICT (organization_id, user_id) DO NOTHING`)
      const memberships = await db.prepare(`SELECT id, organization_id, role FROM users WHERE organization_id IS NOT NULL`).all()
      for (const member of memberships) {
        await addMembership.run(randomUUID(), member.organization_id, member.id, member.role, now())
      }
    }
  })
  const loginFailures = new Map()

  async function handle(req, res) {
    setCors(req, res)
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)
    const pathname = url.pathname.replace(/\/+$/, '') || '/'
    const method = req.method || 'GET'

    if (method === 'GET' && pathname === '/api/health') {
      const health = await db.health()
      sendJson(res, 200, { ...health, service: 'pramaan-local-network' })
      return
    }
    if (method === 'GET' && pathname === '/api/demo/accounts') {
      if (process.env.NODE_ENV === 'production' && process.env.ENABLE_DEMO_ACCOUNTS !== 'true') {
        throw new ApiError(404, 'Demo account listing is disabled.', 'not_found')
      }
      sendJson(res, 200, { accounts: DEMO_ACCOUNTS.map(({ username, role, orgId }) => ({ username, role, organization_id: orgId, password: DEMO_PASSWORD })) })
      return
    }
    if (method === 'POST' && pathname === '/api/auth/login') {
      const address = req.socket.remoteAddress || 'unknown'
      const attempts = loginFailures.get(address) || { count: 0, until: 0 }
      if (attempts.until > Date.now() && attempts.count >= 8) throw new ApiError(429, 'Too many sign-in attempts. Try again later.', 'rate_limited')
      const body = await readJson(req)
      const username = String(body.username || '').trim().toLowerCase()
      const user = await db.withContext({ loginUsername: username }, () => db.prepare(`SELECT * FROM users WHERE username = ?`).get(username))
      if (!user || !user.active || !passwordMatches(String(body.password || ''), user.password_hash)) {
        const next = attempts.until <= Date.now() ? { count: 1, until: Date.now() + 15 * 60 * 1000 } : { ...attempts, count: attempts.count + 1 }
        loginFailures.set(address, next)
        throw new ApiError(401, 'Email or password is incorrect.', 'invalid_credentials')
      }
      loginFailures.delete(address)
      const sessionId = randomUUID()
      const expiresAt = Math.floor(Date.now() / 1000) + 8 * 60 * 60
      await db.withContext(user, async () => {
        await db.prepare(`INSERT INTO sessions(id, user_id, expires_at) VALUES(?, ?, ?)`).run(sessionId, user.id, expiresAt)
        await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, action: 'auth.login', detail: { role: user.role } })
      })
      const token = signToken({ sub: user.id, jti: sessionId, exp: expiresAt }, secret)
      sendJson(res, 200, { token, expires_at: new Date(expiresAt * 1000).toISOString(), user: { id: user.id, username: user.username, display_name: user.display_name, role: user.role, organization_id: user.organization_id } })
      return
    }

    if (await serveFrontend(req, res, pathname)) return

    const user = await getUserFromRequest(req, db, secret)
    await db.withContext(user, async () => {
    if (method === 'GET' && pathname === '/api/auth/me') {
      sendJson(res, 200, { id: user.id, username: user.username, display_name: user.display_name, role: user.role, organization_id: user.organization_id })
      return
    }
    if (method === 'POST' && pathname === '/api/auth/logout') {
      const token = validateToken(req.headers.authorization.slice(7), secret)
      await db.prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?`).run(now(), token.jti, user.id)
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, action: 'auth.logout' })
      sendJson(res, 200, { status: 'signed_out' })
      return
    }
    if (method === 'GET' && pathname === '/api/issuers') {
      const issuers = await db.prepare(`SELECT id, name, sandbox, created_at FROM organizations WHERE kind = 'issuer' ORDER BY name`).all()
      sendJson(res, 200, { issuers })
      return
    }
    if (method === 'GET' && pathname === '/api/issuer/profile') {
      requireRoles(user, ['institution_admin', 'institution_records_officer'])
      const org = await db.prepare(`SELECT id, name, kind, sandbox, created_at FROM organizations WHERE id = ?`).get(user.organization_id)
      const key = await issuerPublicKey(db, user.organization_id)
      sendJson(res, 200, { ...org, key_id: key.key_id, public_key_pem: key.public_key_pem, sandbox: true })
      return
    }
    if (method === 'GET' && pathname === '/api/issuer/students') {
      requireRoles(user, ['institution_admin', 'institution_records_officer'])
      const students = await db.prepare(`SELECT id, student_id, full_name, programme, academic_year, qualification, cgpa, created_at
        FROM students WHERE organization_id = ? ORDER BY full_name`).all(user.organization_id)
      sendJson(res, 200, { students })
      return
    }
    if (method === 'POST' && pathname === '/api/issuer/students') {
      requireRoles(user, ['institution_admin', 'institution_records_officer'])
      const body = await readJson(req)
      const studentId = String(body.student_id || '').trim()
      const fullName = String(body.full_name || '').trim()
      const programme = String(body.programme || '').trim()
      const academicYear = String(body.academic_year || '').trim()
      const qualification = String(body.qualification || 'Degree').trim()
      const cgpa = String(body.cgpa || '').trim()
      if (!studentId || !fullName || !programme || !academicYear || !/^(?:[0-9](?:\.[0-9]{1,2})?|10(?:\.0{1,2})?)$/.test(cgpa)) {
        throw new ApiError(400, 'Enter a student ID, name, programme, academic year and CGPA between 0 and 10.', 'invalid_student')
      }
      const id = randomUUID()
      try {
        await db.prepare(`INSERT INTO students(id, organization_id, student_id, full_name, programme, academic_year, qualification, cgpa, created_at)
          VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, user.organization_id, studentId, fullName, programme, academicYear, qualification, cgpa, now())
      } catch (error) {
        if (error.code === '23505' || String(error.message).includes('UNIQUE')) throw new ApiError(409, 'That student ID already exists for your institution.', 'duplicate_student')
        throw error
      }
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, action: 'issuer.student.created', detail: { studentId } })
      sendJson(res, 201, { student: { id, student_id: studentId, full_name: fullName, programme, academic_year: academicYear, qualification, cgpa } })
      return
    }
    const issueCredentialMatch = pathname.match(/^\/api\/issuer\/students\/([^/]+)\/credentials$/)
    if (method === 'POST' && issueCredentialMatch) {
      requireRoles(user, ['institution_admin', 'institution_records_officer'])
      const student = await db.prepare(`SELECT * FROM students WHERE id = ? AND organization_id = ?`).get(decodeURIComponent(issueCredentialMatch[1]), user.organization_id)
      if (!student) throw new ApiError(404, 'Student record was not found in your institution.', 'student_not_found')
      const serial = Number((await db.prepare(`SELECT COUNT(*) AS count FROM credentials WHERE organization_id = ?`).get(user.organization_id)).count) + 1
      const prefix = user.organization_id === 'org-bmsce' ? 'BMS' : 'NSU'
      const credentialId = `${prefix}-2026-${String(serial).padStart(3, '0')}`
      const issuedAt = now()
      const profile = await db.prepare(`SELECT id FROM organizations WHERE id = ?`).get(user.organization_id)
      const issuerId = profile.id === 'org-bmsce' ? 'BMSCE-SANDBOX' : 'NORTHSTAR-SANDBOX'
      const payload = {
        academic_year: student.academic_year,
        cgpa: student.cgpa,
        credential_id: credentialId,
        issued_at: issuedAt,
        issuer_id: issuerId,
        programme: student.programme,
        qualification: student.qualification,
        status: 'ISSUED',
        student_id: student.student_id,
        student_name: student.full_name,
      }
      const signature = signPayload(payload, await issuerPrivateKey(user.organization_id))
      await db.prepare(`INSERT INTO credentials(credential_id, organization_id, student_record_id, payload_json, signature, status, issued_at)
        VALUES(?, ?, ?, ?, ?, 'ISSUED', ?)`).run(credentialId, user.organization_id, student.id, asJson(payload), signature, issuedAt)
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, action: 'issuer.credential.issued', detail: { credentialId, studentId: student.student_id } })
      sendJson(res, 201, { credential: { payload, signature, key_id: (await issuerPublicKey(db, user.organization_id)).key_id } })
      return
    }
    if (method === 'GET' && pathname === '/api/issuer/credentials') {
      requireRoles(user, ['institution_admin', 'institution_records_officer'])
      const credentials = await db.prepare(`SELECT credential_id, student_record_id, payload_json, signature, status, issued_at, revoked_at
        FROM credentials WHERE organization_id = ? ORDER BY issued_at DESC`).all(user.organization_id)
      sendJson(res, 200, { credentials: credentials.map((item) => ({ credential_id: item.credential_id, payload: parseJson(item.payload_json), signature: item.signature, status: item.status, issued_at: item.issued_at, revoked_at: item.revoked_at })) })
      return
    }
    const revokeMatch = pathname.match(/^\/api\/issuer\/credentials\/([^/]+)\/revoke$/)
    if (method === 'POST' && revokeMatch) {
      requireRoles(user, ['institution_admin'])
      const credentialId = decodeURIComponent(revokeMatch[1])
      const row = await db.prepare(`SELECT credential_id FROM credentials WHERE credential_id = ? AND organization_id = ?`).get(credentialId, user.organization_id)
      if (!row) throw new ApiError(404, 'Credential was not found in your institution.', 'credential_not_found')
      await db.prepare(`UPDATE credentials SET status = 'REVOKED', revoked_at = ? WHERE credential_id = ?`).run(now(), credentialId)
      const payload = parseJson((await db.prepare(`SELECT payload_json FROM credentials WHERE credential_id = ?`).get(credentialId)).payload_json)
      payload.status = 'REVOKED'
      await db.prepare(`UPDATE credentials SET payload_json = ? WHERE credential_id = ?`).run(asJson(payload), credentialId)
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, action: 'issuer.credential.revoked', detail: { credentialId } })
      sendJson(res, 200, { credential_id: credentialId, status: 'REVOKED' })
      return
    }
    if (method === 'GET' && pathname === '/api/issuer/requests') {
      requireRoles(user, ['institution_admin', 'institution_records_officer'])
      const requests = await db.prepare(`SELECT c.* FROM cases c JOIN consents x ON x.case_id = c.id
        WHERE c.issuer_id = ? AND x.granted = 1 AND x.revoked_at IS NULL ORDER BY c.created_at DESC`).all(user.organization_id)
      sendJson(res, 200, { requests: requests.map(publicCase) })
      return
    }

    if (method === 'GET' && pathname === '/api/cases') {
      sendJson(res, 200, { cases: await listCasesForUser(db, user) })
      return
    }
    if (method === 'POST' && pathname === '/api/cases') {
      requireRoles(user, ['company_admin', 'hr_verification_officer'])
      const body = await readJson(req)
      const candidateUsername = String(body.candidate_email || '').trim().toLowerCase()
      const candidate = await db.withContext({ ...user, loginUsername: candidateUsername }, () =>
        db.prepare(`SELECT id, display_name, role FROM users WHERE username = ?`).get(candidateUsername),
      )
      if (!candidate || candidate.role !== 'candidate') throw new ApiError(404, 'No sandbox candidate account matches that email.', 'candidate_not_found')
      const issuerId = String(body.issuer_id || 'org-bmsce')
      const issuer = await db.prepare(`SELECT id FROM organizations WHERE id = ? AND kind = 'issuer'`).get(issuerId)
      if (!issuer) throw new ApiError(400, 'Choose a registered sandbox issuer.', 'invalid_issuer')
      const candidateName = String(body.candidate_name || candidate.display_name).trim()
      const position = String(body.position || '').trim()
      const purpose = String(body.purpose || '').trim()
      const verificationTypes = Array.isArray(body.verification_types) ? body.verification_types.filter((item) => typeof item === 'string').slice(0, 8) : []
      const requiredDocuments = Array.isArray(body.required_documents) ? body.required_documents.filter((item) => typeof item === 'string').slice(0, 8) : ['Academic credential']
      if (!candidateName || !position || !purpose || !verificationTypes.length) throw new ApiError(400, 'Candidate, position, purpose and at least one verification type are required.', 'invalid_case')
      const id = `case-${randomUUID()}`
      const timestamp = now()
      await db.prepare(`INSERT INTO cases(id, company_id, issuer_id, candidate_user_id, candidate_name, position, verification_types_json, required_documents_json, purpose, status, created_by, created_at, updated_at)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_CONSENT', ?, ?, ?)`).run(id, user.organization_id, issuerId, candidate.id, candidateName, position, asJson(verificationTypes), asJson(requiredDocuments), purpose, user.id, timestamp, timestamp)
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, caseId: id, action: 'case.created', detail: { candidateId: candidate.id, issuerId, position } })
      await recordAudit(db, { organizationId: candidate.organization_id, actorUserId: user.id, caseId: id, action: 'consent.requested', detail: { companyId: user.organization_id, purpose, scope: verificationTypes } })
      sendJson(res, 201, { case: publicCase(await getCase(db, id)) })
      return
    }
    const caseMatch = pathname.match(/^\/api\/cases\/([^/]+)$/)
    if (method === 'PATCH' && caseMatch) {
      requireRoles(user, ['company_admin', 'hr_verification_officer'])
      const caseId = decodeURIComponent(caseMatch[1])
      const caseRow = await getCase(db, caseId)
      await requireCaseAccess(db, user, caseRow)
      const body = await readJson(req)
      const issuerId = typeof body.issuer_id === 'string' ? body.issuer_id.trim() : ''
      if (!issuerId) throw new ApiError(400, 'Choose a registered sandbox issuer.', 'invalid_issuer')
      const issuer = await db.prepare(`SELECT id FROM organizations WHERE id = ? AND kind = 'issuer'`).get(issuerId)
      if (!issuer) throw new ApiError(400, 'Choose a registered sandbox issuer.', 'invalid_issuer')
      if (issuerId === caseRow.issuer_id) {
        sendJson(res, 200, { case: publicCase(caseRow), consent_reset: false })
        return
      }

      const evidence = await db.prepare(`SELECT
        (SELECT COUNT(*) FROM documents WHERE case_id = ?) AS documents,
        (SELECT COUNT(*) FROM issuer_responses WHERE case_id = ?) AS issuer_responses,
        (SELECT COUNT(*) FROM verification_results WHERE case_id = ?) AS results`).get(caseId, caseId, caseId)
      if (Number(evidence.documents) || Number(evidence.issuer_responses) || Number(evidence.results)) {
        throw new ApiError(409, 'The institution cannot be changed after document evidence or verification has been recorded.', 'case_already_started')
      }

      const timestamp = now()
      const consent = await getConsent(db, caseId)
      const consentReset = Boolean(consent?.granted && !consent.revoked_at)
      await db.prepare(`UPDATE cases SET issuer_id = ?, status = 'PENDING_CONSENT', updated_at = ? WHERE id = ?`)
        .run(issuerId, timestamp, caseId)
      if (consentReset) {
        await db.prepare(`UPDATE consents SET granted = 0, revoked_at = ? WHERE case_id = ?`).run(timestamp, caseId)
        await recordAudit(db, {
          organizationId: caseRow.company_id,
          actorUserId: user.id,
          caseId,
          action: 'consent.invalidated',
          detail: { reason: 'issuer_changed', previousIssuerId: caseRow.issuer_id, issuerId },
        })
      }
      await recordAudit(db, {
        organizationId: caseRow.company_id,
        actorUserId: user.id,
        caseId,
        action: 'case.institution.updated',
        detail: { previousIssuerId: caseRow.issuer_id, issuerId, consentReset },
      })
      sendJson(res, 200, { case: publicCase(await getCase(db, caseId)), consent_reset: consentReset })
      return
    }
    if (method === 'GET' && caseMatch) {
      const caseRow = await getCase(db, decodeURIComponent(caseMatch[1]))
      await requireCaseAccess(db, user, caseRow)
      const consent = await getConsent(db, caseRow.id)
      const documents = await getDocuments(db, caseRow.id)
      sendJson(res, 200, {
        case: publicCase(caseRow),
        consent: consent ? { granted: Boolean(consent.granted), scope: parseJson(consent.scope_json, []), created_at: consent.created_at, revoked_at: consent.revoked_at } : null,
        documents,
        result: await getResult(db, caseRow.id),
      })
      return
    }
    const consentMatch = pathname.match(/^\/api\/cases\/([^/]+)\/consent$/)
    if (method === 'POST' && consentMatch) {
      requireRoles(user, ['candidate'])
      const caseId = decodeURIComponent(consentMatch[1])
      const caseRow = await getCase(db, caseId)
      await requireCaseAccess(db, user, caseRow)
      const body = await readJson(req)
      if (typeof body.granted !== 'boolean') throw new ApiError(400, 'Consent decision must be true or false.', 'invalid_consent')
      const existing = await getConsent(db, caseId)
      const timestamp = now()
      const scope = parseJson(caseRow.verification_types_json, [])
      await db.prepare(`INSERT INTO consents(case_id, candidate_user_id, granted, scope_json, created_at, revoked_at)
        VALUES(?, ?, ?, ?, ?, ?)
        ON CONFLICT(case_id) DO UPDATE SET granted = excluded.granted, scope_json = excluded.scope_json, created_at = excluded.created_at, revoked_at = excluded.revoked_at`).run(
        caseId, user.id, body.granted ? 1 : 0, asJson(scope), timestamp, body.granted ? null : timestamp,
      )
      const status = body.granted ? 'CONSENT_GRANTED' : 'CONSENT_REJECTED'
      await db.prepare(`UPDATE cases SET status = ?, updated_at = ? WHERE id = ?`).run(status, timestamp, caseId)
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, caseId, action: body.granted ? 'consent.granted' : 'consent.rejected', detail: { scope } })
      await recordAudit(db, { organizationId: caseRow.company_id, actorUserId: user.id, caseId, action: body.granted ? 'consent.granted' : 'consent.rejected', detail: { scope } })
      sendJson(res, 200, { case_id: caseId, granted: body.granted, scope, created_at: timestamp, previous_consent: Boolean(existing?.granted) })
      return
    }
    const uploadMatch = pathname.match(/^\/api\/cases\/([^/]+)\/documents$/)
    if (method === 'POST' && uploadMatch) {
      requireRoles(user, ['company_admin', 'hr_verification_officer'])
      const caseRow = await getCase(db, decodeURIComponent(uploadMatch[1]))
      await requireCaseAccess(db, user, caseRow)
      await ensureConsent(db, caseRow)
      const upload = await saveMultipart(req, UPLOAD_DIR)
      const extracted = extractCredential(upload.buffer, upload.originalName)
      const documentId = randomUUID()
      const timestamp = now()
      await db.prepare(`INSERT INTO documents(id, case_id, uploaded_by, original_name, content_type, storage_name, sha256, extraction_json, extraction_status, uploaded_at)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        documentId, caseRow.id, user.id, upload.originalName, upload.contentType, upload.storageName,
        sha256(upload.buffer), asJson({ payload: extracted.payload, signature: extracted.signature, reason: extracted.reason || null }),
        extracted.extraction, timestamp,
      )
      await db.prepare(`UPDATE cases SET status = 'DOCUMENT_RECEIVED', updated_at = ? WHERE id = ?`).run(timestamp, caseRow.id)
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, caseId: caseRow.id, action: 'document.received', detail: { documentId, filename: upload.originalName, sha256: sha256(upload.buffer), extraction: extracted.extraction } })
      sendJson(res, 201, { document: { id: documentId, case_id: caseRow.id, original_name: upload.originalName, content_type: upload.contentType, sha256: sha256(upload.buffer), extracted_fields: extracted.payload, extraction_status: extracted.extraction, uploaded_at: timestamp } })
      return
    }
    const verifyMatch = pathname.match(/^\/api\/cases\/([^/]+)\/verify$/)
    if (method === 'POST' && verifyMatch) {
      requireRoles(user, ['company_admin', 'hr_verification_officer'])
      const caseRow = await getCase(db, decodeURIComponent(verifyMatch[1]))
      await requireCaseAccess(db, user, caseRow)
      await ensureConsent(db, caseRow)
      const documentRow = await db.prepare(`SELECT * FROM documents WHERE case_id = ? ORDER BY uploaded_at DESC LIMIT 1`).get(caseRow.id)
      if (!documentRow) throw new ApiError(409, 'Upload a candidate-authorized document before starting verification.', 'document_required')
      await db.prepare(`UPDATE cases SET status = 'ISSUER_CONTACTED', updated_at = ? WHERE id = ?`).run(now(), caseRow.id)
      await recordAudit(db, { organizationId: user.organization_id, actorUserId: user.id, caseId: caseRow.id, action: 'issuer.request.sent', detail: { issuerId: caseRow.issuer_id, credentialId: parseJson(documentRow.extraction_json, {}).payload?.credential_id || null } })
      const result = await verifyCase(db, caseRow, documentRow, { userId: user.id })
      sendJson(res, 200, { result })
      return
    }
    const reportMatch = pathname.match(/^\/api\/cases\/([^/]+)\/report$/)
    if (method === 'GET' && reportMatch) {
      const caseRow = await getCase(db, decodeURIComponent(reportMatch[1]))
      await requireCaseAccess(db, user, caseRow)
      const result = await getResult(db, caseRow.id)
      if (!result) throw new ApiError(404, 'No completed verification report is available yet.', 'report_not_ready')
      const issuerResponse = await db.prepare(`SELECT credential_id, response_json, signature, signature_valid, received_at FROM issuer_responses
        WHERE case_id = ? ORDER BY received_at DESC LIMIT 1`).get(caseRow.id)
      sendJson(res, 200, {
        case: publicCase(caseRow),
        result,
        documents: await getDocuments(db, caseRow.id),
        issuer_response: issuerResponse ? { credential_id: issuerResponse.credential_id, record: parseJson(issuerResponse.response_json), signature: issuerResponse.signature, signature_valid: Boolean(issuerResponse.signature_valid), received_at: issuerResponse.received_at } : null,
        timeline: await getTimeline(db, caseRow.id),
        generated_at: now(),
      })
      return
    }
    const eventsMatch = pathname.match(/^\/api\/cases\/([^/]+)\/events$/)
    if (method === 'GET' && eventsMatch) {
      const caseRow = await getCase(db, decodeURIComponent(eventsMatch[1]))
      await requireCaseAccess(db, user, caseRow)
      sendJson(res, 200, { events: await getTimeline(db, caseRow.id) })
      return
    }
    const downloadMatch = pathname.match(/^\/api\/documents\/([^/]+)\/download$/)
    if (method === 'GET' && downloadMatch) {
      const row = await db.prepare(`SELECT d.*, c.company_id, c.issuer_id, c.candidate_user_id FROM documents d JOIN cases c ON c.id = d.case_id WHERE d.id = ?`).get(decodeURIComponent(downloadMatch[1]))
      if (!row) throw new ApiError(404, 'Document was not found.', 'document_not_found')
      await requireCaseAccess(db, user, row)
      await serveFile(res, path.join(UPLOAD_DIR, row.storage_name), row.original_name, row.content_type)
      return
    }

    if (method === 'GET' && pathname === '/api/demo/credentials/genuine') {
      const row = await db.prepare(`SELECT payload_json, signature FROM credentials WHERE credential_id = 'BMS-2026-001'`).get()
      res.setHeader('Content-Disposition', 'attachment; filename="BMS-2026-001-genuine.json"')
      sendJson(res, 200, { payload: parseJson(row.payload_json), signature: row.signature })
      return
    }
    if (method === 'GET' && pathname === '/api/demo/credentials/altered') {
      const row = await db.prepare(`SELECT payload_json, signature FROM credentials WHERE credential_id = 'BMS-2026-001'`).get()
      const payload = parseJson(row.payload_json)
      payload.cgpa = '9.72'
      res.setHeader('Content-Disposition', 'attachment; filename="BMS-2026-001-altered.json"')
      sendJson(res, 200, { payload, signature: row.signature })
      return
    }
    if (method === 'GET' && pathname === '/api/audit') {
      let rows
      if (user.role === 'platform_admin') {
        rows = await db.prepare(`SELECT * FROM audit_events ORDER BY created_at DESC LIMIT 250`).all()
      } else if (user.role === 'candidate') {
        rows = await db.prepare(`SELECT * FROM audit_events WHERE actor_user_id = ? OR case_id IN (SELECT id FROM cases WHERE candidate_user_id = ?) ORDER BY created_at DESC LIMIT 100`).all(user.id, user.id)
      } else {
        rows = await db.prepare(`SELECT * FROM audit_events WHERE organization_id = ? ORDER BY created_at DESC LIMIT 250`).all(user.organization_id)
      }
      sendJson(res, 200, { events: rows.map((row) => ({ id: row.id, actor_user_id: row.actor_user_id, case_id: row.case_id, action: row.action, detail: parseJson(row.detail_json, {}), created_at: row.created_at })) })
      return
    }
    if (method === 'GET' && pathname === '/api/network/overview') {
      requireRoles(user, ['platform_admin'])
      const organizations = await db.prepare(`SELECT kind, COUNT(*) AS count FROM organizations GROUP BY kind`).all()
      const cases = await db.prepare(`SELECT status, COUNT(*) AS count FROM cases GROUP BY status`).all()
      const credentials = await db.prepare(`SELECT status, COUNT(*) AS count FROM credentials GROUP BY status`).all()
      sendJson(res, 200, {
        organizations: organizations.map((item) => ({ ...item, count: Number(item.count) })),
        cases: cases.map((item) => ({ ...item, count: Number(item.count) })),
        credentials: credentials.map((item) => ({ ...item, count: Number(item.count) })),
        sandbox: true,
      })
      return
    }
    throw new ApiError(404, 'API endpoint was not found.', 'not_found')
    })
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (!res.headersSent) sendError(res, error)
      else res.destroy()
    })
  })
  return { server, db, dataDir: DATA_DIR }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { server } = await createApplication()
  const port = Number(process.env.PORT || process.env.API_PORT || 8787)
  const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1')
  server.listen(port, host, () => {
    console.log(`[pramaan-api] listening on http://${host}:${port}`)
    if (process.env.NODE_ENV !== 'production') {
      console.log('[pramaan-api] local sandbox accounts are available at GET /api/demo/accounts')
    }
  })
  const shutdown = () => server.close(async () => {
    try {
      await db.close()
      process.exit(0)
    } catch (error) {
      console.error('[pramaan-api] database shutdown failed:', error)
      process.exit(1)
    }
  })
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
