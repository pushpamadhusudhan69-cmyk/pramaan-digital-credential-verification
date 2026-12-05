import { createHash, sign, verify } from 'node:crypto'

export const COMPARISON_FIELDS = [
  'student_id',
  'student_name',
  'issuer_id',
  'programme',
  'academic_year',
  'qualification',
  'cgpa',
  'credential_id',
  'status',
]

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

export function signPayload(payload, privateKey) {
  return sign(null, Buffer.from(canonicalJson(payload)), privateKey).toString('base64')
}

export function verifyPayload(payload, signature, publicKey) {
  try {
    return verify(null, Buffer.from(canonicalJson(payload)), publicKey, Buffer.from(signature, 'base64'))
  } catch {
    return false
  }
}

export function compareCredential(uploaded, original) {
  const mismatches = []
  for (const field of COMPARISON_FIELDS) {
    const submitted = normalizeField(field, uploaded?.[field])
    const issuer = normalizeField(field, original?.[field])
    if (submitted !== issuer) mismatches.push({ field, submitted: uploaded?.[field] ?? null, issuer: original?.[field] ?? null })
  }
  return mismatches
}

function normalizeField(field, value) {
  if (value === undefined || value === null) return ''
  const normalized = String(value).trim()
  return field === 'cgpa' ? Number.isFinite(Number(normalized)) ? Number(normalized).toFixed(2) : normalized : normalized.toLowerCase()
}

export function extractCredential(buffer, filename) {
  const extension = filename.split('.').pop()?.toLowerCase()
  if (extension === 'json') {
    let parsed
    try {
      parsed = JSON.parse(buffer.toString('utf8'))
    } catch {
      return { payload: null, signature: null, extraction: 'FAILED', reason: 'Uploaded JSON is malformed.' }
    }
    const payload = parsed?.payload ?? parsed
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { payload: null, signature: null, extraction: 'FAILED', reason: 'Credential fields were not found in the JSON file.' }
    }
    return { payload, signature: typeof parsed.signature === 'string' ? parsed.signature : null, extraction: 'STRUCTURED' }
  }

  if (extension === 'txt' || extension === 'csv') {
    const content = buffer.toString('utf8')
    const fields = {
      student_id: /(?:student[_ ]?id)\s*[:=]\s*(.+)/i,
      student_name: /(?:student[_ ]?name|name)\s*[:=]\s*(.+)/i,
      issuer_id: /(?:issuer[_ ]?id|institution)\s*[:=]\s*(.+)/i,
      programme: /programme\s*[:=]\s*(.+)/i,
      academic_year: /academic[_ ]?year\s*[:=]\s*(.+)/i,
      qualification: /qualification\s*[:=]\s*(.+)/i,
      cgpa: /cgpa\s*[:=]\s*([0-9.]+)/i,
      credential_id: /credential[_ ]?id\s*[:=]\s*(.+)/i,
      status: /status\s*[:=]\s*(.+)/i,
    }
    const payload = {}
    for (const [field, pattern] of Object.entries(fields)) {
      const match = content.match(pattern)
      if (match) payload[field] = match[1].trim()
    }
    if (!Object.keys(payload).length) return { payload: null, signature: null, extraction: 'FAILED', reason: 'No supported credential fields were found in the text file.' }
    return { payload, signature: null, extraction: 'TEXT' }
  }

  return { payload: null, signature: null, extraction: 'UNAVAILABLE', reason: 'This prototype extracts structured JSON and text credentials. OCR for scanned files is not configured.' }
}

export function createEvidenceChecks({ uploaded, original, credentialSignatureValid, issuerResponseValid, fingerprint, extraction }) {
  const mismatches = compareCredential(uploaded, original)
  return {
    mismatches,
    checks: [
      {
        check: 'File fingerprint',
        result: 'RECORDED',
        evidence: `SHA-256 ${fingerprint}`,
        source: 'Uploaded document bytes',
        explanation: 'A SHA-256 digest was generated for this uploaded file. A file digest identifies these bytes; it does not prove who issued the credential.',
        limitation: 'No trusted original file digest was registered for this credential.',
      },
      {
        check: 'Issuer response signature',
        result: issuerResponseValid ? 'VERIFIED' : 'SIGNATURE INVALID',
        evidence: `Signed response for ${original.credential_id}`,
        source: 'Local issuer connector · registered issuer public key',
        explanation: issuerResponseValid ? 'The issuer response signature is valid under the public key registered to this sandbox issuer.' : 'The issuer response could not be authenticated with its registered public key.',
        limitation: 'This confirms the response key, not the underlying truth beyond the issuer record.',
      },
      {
        check: 'Credential signature',
        result: credentialSignatureValid === null ? 'UNVERIFIED' : credentialSignatureValid ? 'VERIFIED' : 'SIGNATURE INVALID',
        evidence: credentialSignatureValid === null ? 'No credential signature supplied' : `Credential ${uploaded.credential_id}`,
        source: 'Credential payload · registered issuer public key',
        explanation: credentialSignatureValid === null ? 'The uploaded file did not contain a signed credential.' : credentialSignatureValid ? 'The uploaded credential payload matches its issuer signature.' : 'The uploaded payload does not match the issuer signature; the content may have changed.',
        limitation: 'A valid signature is attributable only to this registered sandbox key and does not alone prove academic claims.',
      },
      {
        check: 'Original record comparison',
        result: mismatches.length ? 'RECORD MISMATCH' : 'VERIFIED',
        evidence: mismatches.length ? mismatches.map(({ field, submitted, issuer: issuerValue }) => `${field}: submitted "${submitted ?? 'missing'}", issuer "${issuerValue ?? 'missing'}"`).join('; ') : `Compared ${COMPARISON_FIELDS.length} credential fields with ${original.issuer_id}`,
        source: 'Issuer connector · original academic record',
        explanation: mismatches.length ? 'One or more submitted fields differ from the record held by the issuing sandbox institution.' : 'The extracted credential fields match the record returned by the issuer connector.',
        limitation: extraction === 'STRUCTURED' ? 'Structured fields were read from the uploaded JSON credential.' : 'Only fields available in the uploaded text were compared.',
      },
      {
        check: 'OCR and visual inspection',
        result: extraction === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'NOT RUN',
        evidence: extraction === 'UNAVAILABLE' ? 'Unsupported scan format' : 'No OCR or image-analysis service is configured',
        source: 'Document analysis service',
        explanation: 'No OCR or visual-forensics result is inferred for this document.',
        limitation: 'Install and configure an OCR/image-analysis service before relying on scan-based extraction.',
      },
    ],
  }
}
