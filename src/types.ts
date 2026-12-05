export type DocumentStatus = 'Verified' | 'Requires Review' | 'Modified' | 'Unregistered'

export interface TrustDocument {
  id: string
  name: string
  category: string
  issuer: string
  issueDate: string
  registeredDate: string
  fingerprint: string
  status: DocumentStatus
  type: 'PDF' | 'PNG' | 'JPG'
  owner: string
  size: string
  confidence: number
}

export interface AuditEvent {
  id: string
  type: 'Registration' | 'Verification' | 'Mismatch' | 'Investigation' | 'Report'
  title: string
  detail: string
  documentId: string
  timestamp: string
  severity: 'neutral' | 'success' | 'warning' | 'critical'
}
