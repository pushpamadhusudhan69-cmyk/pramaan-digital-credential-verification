import type { AuditEvent, TrustDocument } from './types'

export const initialDocuments: TrustDocument[] = [
  { id: 'TG-2026-00124', name: 'BMSCE Degree Certificate', category: 'Academic', issuer: 'BMS College of Engineering', issueDate: '2026-05-18', registeredDate: '2026-05-18 14:32:09', fingerprint: 'a7f3c9e1d82b6a45...91c0', status: 'Verified', type: 'PDF', owner: 'Arjun Mehta', size: '2.4 MB', confidence: 99 },
  { id: 'TG-2026-00123', name: 'Senior Engineer Offer Letter', category: 'Employment', issuer: 'Meridian Labs', issueDate: '2026-05-17', registeredDate: '2026-05-17 11:08:41', fingerprint: 'b82d49a0f71c33e6...7e14', status: 'Verified', type: 'PDF', owner: 'Priya Shah', size: '1.1 MB', confidence: 98 },
  { id: 'TG-2026-00122', name: 'ISO 27001 Certificate', category: 'Certification', issuer: 'Nexa Assurance', issueDate: '2026-05-16', registeredDate: '2026-05-16 09:22:18', fingerprint: '19ce73ab08d4f260...b921', status: 'Requires Review', type: 'PDF', owner: 'Nexa Systems', size: '3.8 MB', confidence: 76 },
  { id: 'TG-2026-00121', name: 'Passport Identity Copy', category: 'Identity', issuer: 'Regional Passport Office', issueDate: '2026-04-29', registeredDate: '2026-05-15 16:44:52', fingerprint: 'c01aa96f258e4bd7...33a8', status: 'Verified', type: 'JPG', owner: 'Dev Kapoor', size: '840 KB', confidence: 97 },
  { id: 'TG-2026-00120', name: 'Admission Authorization', category: 'Government', issuer: 'State Education Board', issueDate: '2026-05-14', registeredDate: '2026-05-15 10:13:37', fingerprint: '44b7ea12d9018cf5...6d40', status: 'Modified', type: 'PDF', owner: 'Ananya Rao', size: '4.2 MB', confidence: 52 },
  { id: 'TG-2026-00119', name: 'Professional Reference', category: 'Employment', issuer: 'Arcadia Technologies', issueDate: '2026-05-12', registeredDate: '2026-05-13 13:51:06', fingerprint: 'e3b629c0ad7f8211...a43d', status: 'Verified', type: 'PDF', owner: 'Rohan Das', size: '976 KB', confidence: 96 },
  { id: 'TG-2026-00118', name: 'Medical Fitness Record', category: 'Medical', issuer: 'City Health Authority', issueDate: '2026-05-11', registeredDate: '2026-05-12 08:47:29', fingerprint: '8d4f0c72be139ae5...4fc1', status: 'Verified', type: 'PDF', owner: 'Meera Iyer', size: '1.7 MB', confidence: 99 },
  { id: 'TG-2026-00117', name: 'Bank Account Verification', category: 'Financial', issuer: 'Northern Trust Bank', issueDate: '2026-05-09', registeredDate: '2026-05-10 15:16:20', fingerprint: 'f2a81e34bc596d70...1bd8', status: 'Requires Review', type: 'PDF', owner: 'Vikram Singh', size: '2.1 MB', confidence: 81 },
  { id: 'TG-2026-00116', name: 'Course Completion Badge', category: 'Academic', issuer: 'Institute of Digital Skills', issueDate: '2026-05-08', registeredDate: '2026-05-09 12:03:44', fingerprint: '61c2de08a743f9b5...ec20', status: 'Verified', type: 'PNG', owner: 'Sara Khan', size: '680 KB', confidence: 100 },
  { id: 'TG-2026-00115', name: 'Vendor Compliance Report', category: 'Compliance', issuer: 'Aster Compliance Group', issueDate: '2026-05-07', registeredDate: '2026-05-08 17:25:11', fingerprint: 'a03de4f7c8192b66...78ef', status: 'Modified', type: 'PDF', owner: 'Nikhil Bose', size: '5.6 MB', confidence: 64 },
]

export const initialAudit: AuditEvent[] = [
  { id: 'AE-8821', type: 'Mismatch', title: 'Fingerprint mismatch detected', detail: 'Submitted fingerprint differs from the registered document DNA.', documentId: 'TG-2026-00120', timestamp: '2026-05-18 14:42:17', severity: 'critical' },
  { id: 'AE-8820', type: 'Verification', title: 'Integrity verification completed', detail: 'Submitted file matched the registered SHA-256 fingerprint.', documentId: 'TG-2026-00124', timestamp: '2026-05-18 14:38:02', severity: 'success' },
  { id: 'AE-8819', type: 'Investigation', title: 'Forensic investigation initiated', detail: 'Side-by-side comparison workspace opened.', documentId: 'TG-2026-00122', timestamp: '2026-05-18 13:55:43', severity: 'warning' },
  { id: 'AE-8818', type: 'Registration', title: 'Document registered', detail: 'Document identity and content fingerprint were created.', documentId: 'TG-2026-00124', timestamp: '2026-05-18 14:32:09', severity: 'neutral' },
  { id: 'AE-8817', type: 'Report', title: 'Forensic report generated', detail: 'Investigation report TG-RPT-0149 was exported.', documentId: 'TG-2026-00115', timestamp: '2026-05-18 12:19:35', severity: 'neutral' },
]
