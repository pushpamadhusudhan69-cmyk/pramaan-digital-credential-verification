import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BadgeCheck, Building2,
  Check, CheckCircle2, CircleAlert, ClipboardList, FileCheck2, FileText,
  Fingerprint, GraduationCap, Landmark, LockKeyhole, LogOut, Network,
  Plus, Search, ShieldCheck, Signature, UserRound, X,
} from 'lucide-react'

type Role = 'platform_admin' | 'institution_admin' | 'institution_records_officer' | 'company_admin' | 'hr_verification_officer' | 'candidate'
type User = { id: string; username: string; display_name: string; role: Role; organization_id: string | null }
type DemoAccount = { username: string; role: Role; organization_id: string | null; password: string }
type VerificationCase = {
  id: string
  company_id: string
  issuer_id: string
  candidate_user_id: string
  candidate_name: string
  position: string
  verification_types: string[]
  required_documents: string[]
  purpose: string
  status: string
  created_at: string
  updated_at: string
}
type Document = {
  id: string
  original_name: string
  sha256: string
  extraction_status: string
  extracted: { payload?: Record<string, string>; signature?: string; reason?: string | null }
  uploaded_at: string
}
type Check = { check: string; result: string; evidence: string; source: string; explanation: string; limitation: string }
type Result = { id: string; case_id: string; outcome: string; checks: Check[]; mismatches?: { field: string; submitted: string | null; issuer: string | null }[]; created_at: string }
type CaseDetail = { case: VerificationCase; consent: { granted: boolean; scope: string[]; created_at: string; revoked_at: string | null } | null; documents: Document[]; result: Result | null }
type TimelineEvent = { id: string; action: string; detail: Record<string, string | number | boolean | null>; created_at: string }
type Report = { case: VerificationCase; result: Result; documents: Document[]; issuer_response: { credential_id: string; record: Record<string, string>; signature_valid: boolean; received_at: string } | null; timeline: TimelineEvent[]; generated_at: string }
type Student = { id: string; student_id: string; full_name: string; programme: string; academic_year: string; qualification: string; cgpa: string; created_at: string }
type Credential = { credential_id: string; payload: Record<string, string>; signature: string; status: string; issued_at: string; revoked_at: string | null }
type Issuer = { id: string; name: string; sandbox: number }
type Workspace = { cases: VerificationCase[]; students: Student[]; credentials: Credential[]; issuers: Issuer[]; overview: { organizations: { kind: string; count: number }[]; cases: { status: string; count: number }[]; credentials: { status: string; count: number }[] } | null }

const roleTitles: Record<Role, string> = {
  platform_admin: 'Network administrator',
  institution_admin: 'Institution administrator',
  institution_records_officer: 'Records officer',
  company_admin: 'Company administrator',
  hr_verification_officer: 'HR verification officer',
  candidate: 'Document holder',
}

const roleIcons: Record<Role, typeof UserRound> = {
  platform_admin: Network,
  institution_admin: Landmark,
  institution_records_officer: FileCheck2,
  company_admin: Building2,
  hr_verification_officer: ClipboardList,
  candidate: UserRound,
}

async function api<T>(url: string, token?: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const response = await fetch(url, { ...init, headers })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message = (body as { error?: { message?: string } } | null)?.error?.message
    throw new Error(message || `Request failed (${response.status}).`)
  }
  return body as T
}

async function loadWorkspace(token: string, user: User): Promise<Workspace> {
  const [caseResponse, issuerResponse] = await Promise.all([
    api<{ cases: VerificationCase[] }>('/api/cases', token),
    api<{ issuers: Issuer[] }>('/api/issuers', token),
  ])
  const workspace: Workspace = { cases: caseResponse.cases, issuers: issuerResponse.issuers, students: [], credentials: [], overview: null }
  if (user.role === 'institution_admin' || user.role === 'institution_records_officer') {
    const [students, credentials] = await Promise.all([
      api<{ students: Student[] }>('/api/issuer/students', token),
      api<{ credentials: Credential[] }>('/api/issuer/credentials', token),
    ])
    workspace.students = students.students
    workspace.credentials = credentials.credentials
  }
  if (user.role === 'platform_admin') workspace.overview = await api<NonNullable<Workspace['overview']>>('/api/network/overview', token)
  return workspace
}

export function NetworkPortal() {
  const [token, setToken] = useState(() => sessionStorage.getItem('pramaan_network_token') || '')
  const [user, setUser] = useState<User | null>(null)
  const [accounts, setAccounts] = useState<DemoAccount[]>([])
  const [workspace, setWorkspace] = useState<Workspace>({ cases: [], issuers: [], students: [], credentials: [], overview: null })
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('DemoPass!26')
  const [view, setView] = useState('overview')
  const [selectedCaseId, setSelectedCaseId] = useState('')
  const [caseDetail, setCaseDetail] = useState<CaseDetail | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    api<{ accounts: DemoAccount[] }>('/api/demo/accounts')
      .then(({ accounts: demoAccounts }) => { if (active) setAccounts(demoAccounts) })
      .catch((cause: unknown) => {
        if (active) {
          setAccounts([])
          setError(cause instanceof Error ? cause.message : 'Demo accounts could not be loaded.')
        }
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!token) return
    let active = true
    api<User>('/api/auth/me', token)
      .then((activeUser) => { if (active) setUser(activeUser) })
      .catch(() => {
        if (active) {
          sessionStorage.removeItem('pramaan_network_token')
          setToken('')
          setUser(null)
        }
      })
    return () => { active = false }
  }, [token])

  const refresh = useCallback(async (accessToken: string, activeUser: User) => {
    return loadWorkspace(accessToken, activeUser)
  }, [])

  useEffect(() => {
    if (!token || !user) return
    let active = true
    refresh(token, user).then((next) => {
      if (active) setWorkspace(next)
    })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load the workspace.') })
    return () => { active = false }
  }, [token, user, refresh])

  useEffect(() => {
    if (!token || !selectedCaseId) return
    let active = true
    Promise.all([
      api<CaseDetail>(`/api/cases/${encodeURIComponent(selectedCaseId)}`, token),
      api<{ events: TimelineEvent[] }>(`/api/cases/${encodeURIComponent(selectedCaseId)}/events`, token),
    ]).then(([detail, timeline]) => {
      if (active) {
        setCaseDetail(detail)
        setEvents(timeline.events)
      }
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load this case.')
    })
    return () => { active = false }
  }, [token, selectedCaseId])

  const signIn = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const session = await api<{ token: string; user: User }>('/api/auth/login', undefined, {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      })
      sessionStorage.setItem('pramaan_network_token', session.token)
      setToken(session.token)
      setUser(session.user)
      setView('overview')
      setSelectedCaseId('')
      setNotice(`Signed in as ${roleTitles[session.user.role]}.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in failed.')
    } finally {
      setLoading(false)
    }
  }

  const signOut = async () => {
    let signOutError = ''
    if (token) {
      try {
        await api('/api/auth/logout', token, { method: 'POST' })
      } catch {
        signOutError = 'The server could not invalidate this session. Local credentials have been cleared; the session will expire automatically.'
      }
    }
    sessionStorage.removeItem('pramaan_network_token')
    setError(signOutError)
    setNotice('')
    setToken('')
    setUser(null)
    setSelectedCaseId('')
    setCaseDetail(null)
    setReport(null)
    setWorkspace({ cases: [], issuers: [], students: [], credentials: [], overview: null })
  }

  const openCase = (id: string) => {
    setError('')
    setReport(null)
    setSelectedCaseId(id)
    setView('cases')
  }

  const refreshCurrent = async () => {
    if (token && user) setWorkspace(await refresh(token, user))
    if (selectedCaseId && token) {
      const [detail, timeline] = await Promise.all([
        api<CaseDetail>(`/api/cases/${encodeURIComponent(selectedCaseId)}`, token),
        api<{ events: TimelineEvent[] }>(`/api/cases/${encodeURIComponent(selectedCaseId)}/events`, token),
      ])
      setCaseDetail(detail)
      setEvents(timeline.events)
    }
  }

  const currentRole = user?.role
  const nav = useMemo(() => {
    if (!currentRole) return []
    if (currentRole === 'platform_admin') return [
      { id: 'overview', label: 'Network overview', icon: Network },
      { id: 'organisations', label: 'Organisations', icon: Building2 },
      { id: 'audit', label: 'Audit events', icon: Activity },
    ]
    if (currentRole === 'institution_admin' || currentRole === 'institution_records_officer') return [
      { id: 'overview', label: 'Institution overview', icon: Landmark },
      { id: 'students', label: 'Student records', icon: GraduationCap },
      { id: 'credentials', label: 'Credentials', icon: Signature },
      { id: 'requests', label: 'Verification requests', icon: ClipboardList },
      { id: 'audit', label: 'Audit trail', icon: Activity },
    ]
    if (currentRole === 'candidate') return [
      { id: 'overview', label: 'My requests', icon: ClipboardList },
      { id: 'credentials', label: 'My credentials', icon: FileCheck2 },
      { id: 'audit', label: 'Consent history', icon: ShieldCheck },
    ]
    return [
      { id: 'overview', label: 'Overview', icon: Network },
      { id: 'cases', label: 'Verification cases', icon: ClipboardList },
      { id: 'reports', label: 'Reports', icon: FileText },
      { id: 'audit', label: 'Audit trail', icon: Activity },
    ]
  }, [currentRole])

  if (!user || !token) {
    return <LoginScreen
      accounts={accounts}
      username={username}
      password={password}
      loading={loading}
      error={error}
      notice={notice}
      onUsername={setUsername}
      onPassword={setPassword}
      onSignIn={signIn}
    />
  }

  const RoleIcon = roleIcons[user.role]
  const activeCase = workspace.cases.find((item) => item.id === selectedCaseId) || caseDetail?.case
  const caseDetailMatches = caseDetail?.case.id === selectedCaseId
  const title = selectedCaseId ? 'Case evidence' : nav.find((item) => item.id === view)?.label || 'Overview'

  return (
    <div className="network-app">
      <aside className="network-sidebar">
        <a className="network-brand" href="/" aria-label="PRAMAAN homepage"><span><Fingerprint size={21}/></span><b>PRAMAAN<small>TRUST NETWORK</small></b></a>
        <div className="network-org"><span>WORKSPACE</span><strong><RoleIcon size={16}/>{user.organization_id ? workspace.issuers.find((issuer) => issuer.id === user.organization_id)?.name || roleTitles[user.role] : 'Personal evidence vault'}</strong></div>
        <nav aria-label="Workspace navigation">
          {nav.map(({ id, label, icon: Icon }) => (
            <button key={id} className={view === id && !selectedCaseId ? 'selected' : ''} onClick={() => { setView(id); setSelectedCaseId(''); setCaseDetail(null); setReport(null); setError('') }}>
              <Icon size={17}/><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="network-sidebar-bottom"><span className="sandbox-pill"><i/>SANDBOX NETWORK</span><small>Signed responses · synthetic records</small></div>
      </aside>
      <main className="network-main">
        <header className="network-topbar">
          <div className="network-breadcrumb">PRAMAAN <span>/</span> {title}</div>
          <div className="network-user"><div className="network-user-icon"><RoleIcon size={16}/></div><span><b>{user.display_name}</b><small>{roleTitles[user.role]}</small></span><button aria-label="Sign out" onClick={signOut}><LogOut size={16}/></button></div>
        </header>
        <div className="network-content">
          {error && <div className="network-alert error" role="alert"><CircleAlert size={18}/><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error"><X size={15}/></button></div>}
          {notice && <div className="network-alert success" role="status"><CheckCircle2 size={18}/><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss message"><X size={15}/></button></div>}
          {loading && <div className="network-loading"><span/>Loading secure workspace…</div>}
          {selectedCaseId && activeCase && caseDetailMatches && (
            <CaseView
              token={token}
              user={user}
              item={activeCase}
              issuers={workspace.issuers}
              detail={caseDetail}
              report={report}
              events={events}
              onBack={() => { setSelectedCaseId(''); setCaseDetail(null); setReport(null) }}
              onError={setError}
              onNotice={setNotice}
              onRefresh={refreshCurrent}
              onReport={async () => {
                try { setReport(await api<Report>(`/api/cases/${encodeURIComponent(activeCase.id)}/report`, token)) }
                catch (cause) { setError(cause instanceof Error ? cause.message : 'Report is not available yet.') }
              }}
            />
          )}
          {selectedCaseId && activeCase && !caseDetailMatches && <div className="network-loading"><span/>Loading case evidence…</div>}
          {!selectedCaseId && view === 'overview' && <OverviewView user={user} cases={workspace.cases} students={workspace.students} credentials={workspace.credentials} issuers={workspace.issuers} overview={workspace.overview} onOpenCase={openCase} onView={setView}/>}
          {!selectedCaseId && view === 'cases' && <CasesView
            token={token}
            user={user}
            cases={workspace.cases}
            issuers={workspace.issuers}
            onOpen={openCase}
            onCreated={async (id) => { await refreshCurrent(); openCase(id); setNotice('Verification request created. The candidate must grant consent before issuer contact.') }}
            onError={setError}
          />}
          {!selectedCaseId && view === 'requests' && <CasesView token={token} user={user} cases={workspace.cases} issuers={workspace.issuers} onOpen={openCase} onCreated={async () => { await refreshCurrent() }} onError={setError} candidateView/>}
          {!selectedCaseId && view === 'students' && <StudentsView token={token} user={user} students={workspace.students} credentials={workspace.credentials} onRefresh={refreshCurrent} onError={setError} onNotice={setNotice}/>}
          {!selectedCaseId && view === 'credentials' && <CredentialsView token={token} user={user} credentials={workspace.credentials} cases={workspace.cases} onOpen={openCase} onRefresh={refreshCurrent} onError={setError} onNotice={setNotice}/>}
          {!selectedCaseId && view === 'organisations' && <OrganisationsView issuers={workspace.issuers} overview={workspace.overview}/>}
          {!selectedCaseId && view === 'reports' && <ReportsView cases={workspace.cases} onOpen={openCase}/>}
          {!selectedCaseId && view === 'audit' && <AuditView token={token}/>}
        </div>
      </main>
    </div>
  )
}

function LoginScreen({ accounts, username, password, loading, error, notice, onUsername, onPassword, onSignIn }: {
  accounts: DemoAccount[]
  username: string
  password: string
  loading: boolean
  error: string
  notice: string
  onUsername: (value: string) => void
  onPassword: (value: string) => void
  onSignIn: (event: FormEvent) => void
}) {
  return (
    <main className="network-login">
      <section className="login-story">
        <a className="network-brand" href="/"><span><Fingerprint size={21}/></span><b>PRAMAAN<small>TRUST NETWORK</small></b></a>
        <div className="login-story-copy">
          <span className="login-kicker"><i/>VERIFIABLE BY DESIGN</span>
          <h1>One network.<br/><em>Evidence first.</em></h1>
          <p>Connect issuers, employers and document holders through consent-led verification and signed evidence.</p>
          <div className="login-proof"><span><ShieldCheck size={18}/>Issuer signed</span><span><LockKeyhole size={18}/>Consent controlled</span><span><FileCheck2 size={18}/>Evidence linked</span></div>
        </div>
        <small className="login-footnote">LOCAL SANDBOX · All institutions and records are synthetic.</small>
      </section>
      <section className="login-panel">
        <div className="login-panel-inner">
          <span className="login-step">SECURE WORKSPACE ACCESS</span>
          <h2>Sign in to PRAMAAN</h2>
          <p>Choose a demo role or enter its credentials to explore the connected workflow.</p>
          {error && <div className="network-alert error" role="alert"><CircleAlert size={17}/>{error}</div>}
          {notice && <div className="network-alert success" role="status"><CheckCircle2 size={17}/>{notice}</div>}
          <form onSubmit={onSignIn} className="login-form">
            <label>Email or demo ID<input autoComplete="username" value={username} onChange={(event) => onUsername(event.target.value)} placeholder="name@organisation.demo" required/></label>
            <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => onPassword(event.target.value)} required/></label>
            <button className="network-primary" disabled={loading}>{loading ? 'Authenticating…' : 'Enter secure workspace'}<ArrowRight size={17}/></button>
          </form>
          <div className="demo-access"><span>DEMO ACCESS <i> · password: DemoPass!26</i></span>
            <div>{accounts.map((account) => <button key={account.username} onClick={() => { onUsername(account.username); onPassword(account.password) }}><RoleIconFor role={account.role}/><span><b>{roleTitles[account.role]}</b><small>{account.username}</small></span><ArrowRight size={14}/></button>)}</div>
          </div>
          <a className="login-back" href="/">← Back to PRAMAAN overview</a>
        </div>
      </section>
    </main>
  )
}

function RoleIconFor({ role }: { role: Role }) {
  const Icon = roleIcons[role]
  return <Icon size={16}/>
}

function PageIntro({ label, title, detail, action }: { label: string; title: string; detail?: string; action?: ReactNode }) {
  return <div className="network-page-intro"><div><span>{label}</span><h1>{title}</h1>{detail && <p>{detail}</p>}</div>{action}</div>
}

function OverviewView({ user, cases, students, credentials, issuers, overview, onOpenCase, onView }: {
  user: User
  cases: VerificationCase[]
  students: Student[]
  credentials: Credential[]
  issuers: Issuer[]
  overview: Workspace['overview']
  onOpenCase: (id: string) => void
  onView: (view: string) => void
}) {
  const companyRole = user.role === 'company_admin' || user.role === 'hr_verification_officer'
  const issuerRole = user.role === 'institution_admin' || user.role === 'institution_records_officer'
  const pending = cases.filter((item) => item.status !== 'COMPLETED').length
  const completed = cases.filter((item) => item.status === 'COMPLETED').length
  const cards = user.role === 'platform_admin'
    ? [
      { label: 'Sandbox organisations', value: overview?.organizations.reduce((sum, item) => sum + item.count, 0) || 0, icon: Building2 },
      { label: 'Verification cases', value: overview?.cases.reduce((sum, item) => sum + item.count, 0) || 0, icon: ClipboardList },
      { label: 'Signed credentials', value: overview?.credentials.reduce((sum, item) => sum + item.count, 0) || 0, icon: Signature },
    ]
    : issuerRole
      ? [
        { label: 'Original records', value: students.length, icon: GraduationCap },
        { label: 'Issued credentials', value: credentials.length, icon: Signature },
        { label: 'Consented requests', value: cases.filter((item) => ['CONSENT_GRANTED', 'DOCUMENT_RECEIVED', 'ISSUER_CONTACTED', 'COMPLETED'].includes(item.status)).length, icon: ClipboardList },
      ]
      : companyRole
        ? [
          { label: 'Verification cases', value: cases.length, icon: ClipboardList },
          { label: 'Awaiting consent', value: cases.filter((item) => item.status === 'PENDING_CONSENT').length, icon: LockKeyhole },
          { label: 'Completed', value: completed, icon: BadgeCheck },
        ]
        : [
          { label: 'Requests to review', value: cases.filter((item) => item.status === 'PENDING_CONSENT').length, icon: ClipboardList },
          { label: 'Consent granted', value: cases.filter((item) => item.status === 'CONSENT_GRANTED' || item.status === 'COMPLETED').length, icon: ShieldCheck },
          { label: 'Completed outcomes', value: completed, icon: FileCheck2 },
        ]
  const recent = cases.slice(0, 4)
  const heading = user.role === 'platform_admin' ? 'The trust network, at a glance.' : issuerRole ? 'Issuer operations, in one place.' : companyRole ? 'Your verification pipeline.' : 'Your evidence, on your terms.'
  const subtitle = user.role === 'platform_admin' ? 'Sandbox organisations and verification activity. No external institutions are represented as connected.' : issuerRole ? 'Manage original records, sign credentials and respond only to consented requests.' : companyRole ? 'Create a request, receive candidate consent and verify against issuer-held records.' : 'Review each request and choose exactly what to authorize.'
  return (
    <>
      <PageIntro label={roleTitles[user.role].toUpperCase()} title={heading} detail={subtitle} action={companyRole ? <button className="network-primary compact" onClick={() => onView('cases')}><Plus size={16}/>New verification case</button> : undefined}/>
      <div className="network-stat-grid">{cards.map(({ label, value, icon: Icon }) => <article key={label} className="network-stat"><span className="network-stat-icon"><Icon size={18}/></span><span><small>{label}</small><strong>{value}</strong></span></article>)}</div>
      <div className="network-dashboard-grid">
        <section className="network-card">
          <div className="network-card-head"><span><small>LIVE WORKSPACE</small><b>{user.role === 'candidate' ? 'Incoming requests' : 'Recent verification cases'}</b></span><button className="network-text-button" onClick={() => onView(companyRole ? 'cases' : issuerRole ? 'requests' : 'overview')}>View all <ArrowRight size={14}/></button></div>
          {recent.length ? <div className="network-case-list">{recent.map((item) => <button key={item.id} className="network-case-row" onClick={() => onOpenCase(item.id)}><span className="network-case-symbol"><FileCheck2 size={18}/></span><span className="network-case-meta"><b>{item.candidate_name}</b><small>{item.position} · {item.id}</small></span><span className={`case-status ${item.status.toLowerCase().replaceAll('_','-')}`}>{statusLabel(item.status)}</span><ArrowRight size={15}/></button>)}</div> : <EmptyState icon={<ClipboardList/>} title="Nothing in this workspace yet" detail="New requests and evidence appear here as the workflow progresses."/>}
        </section>
        <section className="network-card network-steps-card">
          <div className="network-card-head"><span><small>TRUST WORKFLOW</small><b>Clear at every step</b></span><Network size={20}/></div>
          <div className="network-mini-steps"><span><i>01</i><b>Request</b><small>Employer states scope</small></span><span><i>02</i><b>Consent</b><small>Holder controls access</small></span><span><i>03</i><b>Issuer</b><small>Original record responds</small></span><span><i>04</i><b>Proof</b><small>Evidence-backed result</small></span></div>
          <div className="network-sandbox-note"><LockKeyhole size={15}/> Every account and institution here is a clearly marked sandbox.</div>
        </section>
      </div>
      {user.role === 'platform_admin' && <div className="network-org-strip"><b>Issuer network</b>{issuers.map((issuer) => <span key={issuer.id}><Landmark size={15}/>{issuer.name}<i>Sandbox</i></span>)}</div>}
      {issuerRole && <p className="network-footnote">Issuer responses disclose only the requested credential fields, only after candidate consent, and are signed with your sandbox issuer key.</p>}
      {user.role === 'candidate' && pending > 0 && <p className="network-footnote">{pending} request{pending === 1 ? '' : 's'} need your review. Declining a request blocks the issuer connector.</p>}
    </>
  )
}

function statusLabel(status: string) {
  return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function EmptyState({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="network-empty"><span>{icon}</span><b>{title}</b><small>{detail}</small></div>
}

function CasesView({ token, user, cases, issuers, onOpen, onCreated, onError, candidateView = false }: {
  token: string
  user: User
  cases: VerificationCase[]
  issuers: Issuer[]
  onOpen: (id: string) => void
  onCreated: (id: string) => Promise<void>
  onError: (message: string) => void
  candidateView?: boolean
}) {
  const companyRole = user.role === 'company_admin' || user.role === 'hr_verification_officer'
  const [creating, setCreating] = useState(false)
  const [candidateEmail, setCandidateEmail] = useState('candidate@pramaan.demo')
  const [candidateName, setCandidateName] = useState('Rahul Sharma')
  const [position, setPosition] = useState('Graduate Engineer')
  const [purpose, setPurpose] = useState('Pre-employment education verification')
  const [issuerId, setIssuerId] = useState('org-bmsce')
  const [submitting, setSubmitting] = useState(false)

  const createCase = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitting(true)
    onError('')
    try {
      const response = await api<{ case: VerificationCase }>('/api/cases', token, {
        method: 'POST',
        body: JSON.stringify({ candidate_email: candidateEmail, candidate_name: candidateName, position, purpose, issuer_id: issuerId, verification_types: ['Education'], required_documents: ['Academic credential'] }),
      })
      setCreating(false)
      await onCreated(response.case.id)
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Could not create the verification request.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <PageIntro label={candidateView ? 'CONSENT CONTROL' : 'CASE MANAGEMENT'} title={candidateView ? 'Requests requiring your decision' : 'Verification cases'} detail={candidateView ? 'Review who is requesting information, why, and what they may verify.' : 'Each issuer lookup is blocked until the candidate grants scoped consent.'} action={companyRole && <button className="network-primary compact" onClick={() => setCreating((value) => !value)}><Plus size={16}/>{creating ? 'Close form' : 'Create case'}</button>}/>
      {creating && <form className="network-card case-create-form" onSubmit={createCase}>
        <div className="network-card-head"><span><small>NEW REQUEST</small><b>Define the verification scope</b></span><LockKeyhole size={20}/></div>
        <div className="network-form-grid">
          <label>Candidate name<input value={candidateName} onChange={(event) => setCandidateName(event.target.value)} required/></label>
          <label>Candidate demo email<input value={candidateEmail} onChange={(event) => setCandidateEmail(event.target.value)} type="email" required/></label>
          <label>Position applied for<input value={position} onChange={(event) => setPosition(event.target.value)} required/></label>
          <label>Issuing institution<select value={issuerId} onChange={(event) => setIssuerId(event.target.value)}>{issuers.map((issuer) => <option value={issuer.id} key={issuer.id}>{issuer.name} · sandbox</option>)}</select></label>
          <label className="wide">Purpose of verification<input value={purpose} onChange={(event) => setPurpose(event.target.value)} required/></label>
          <div className="network-form-scope"><span>REQUESTED SCOPE</span><b><CheckCircle2 size={15}/>Education record</b><small>Only the selected issuer and this scope can be contacted after consent.</small></div>
        </div>
        <button className="network-primary" disabled={submitting}>{submitting ? 'Creating request…' : 'Send consent request'}<ArrowRight size={16}/></button>
      </form>}
      <section className="network-card network-list-card">
        <div className="network-card-head"><span><small>{cases.length} RECORD{cases.length === 1 ? '' : 'S'}</small><b>{candidateView ? 'Requests addressed to you' : 'Organisation case history'}</b></span><Search size={18}/></div>
        {cases.length ? <div className="network-table-wrap"><table className="network-table"><thead><tr><th>Case / candidate</th><th>Position / purpose</th><th>Scope</th><th>Status</th><th></th></tr></thead><tbody>{cases.map((item) => <tr key={item.id}><td><b>{item.candidate_name}</b><small>{item.id}</small></td><td><b>{item.position}</b><small>{item.purpose}</small></td><td>{item.verification_types.join(', ')}</td><td><span className={`case-status ${item.status.toLowerCase().replaceAll('_','-')}`}>{statusLabel(item.status)}</span></td><td><button className="network-icon-button" aria-label={`Open ${item.id}`} onClick={() => onOpen(item.id)}><ArrowRight size={16}/></button></td></tr>)}</tbody></table></div> : <EmptyState icon={<ClipboardList/>} title="No cases found" detail={candidateView ? 'When a company requests verification, you will be able to review it here.' : 'Create a case to begin a consent-led verification workflow.'}/>}
      </section>
    </>
  )
}

function CaseView({ token, user, item, issuers, detail, report, events, onBack, onError, onNotice, onRefresh, onReport }: {
  token: string
  user: User
  item: VerificationCase
  issuers: Issuer[]
  detail: CaseDetail | null
  report: Report | null
  events: TimelineEvent[]
  onBack: () => void
  onError: (message: string) => void
  onNotice: (message: string) => void
  onRefresh: () => Promise<void>
  onReport: () => Promise<void>
}) {
  const isCandidate = user.role === 'candidate'
  const canVerify = user.role === 'company_admin' || user.role === 'hr_verification_officer'
  const consentGranted = Boolean(detail?.consent?.granted && !detail.consent.revoked_at)
  const [busy, setBusy] = useState(false)
  const [issuerSelection, setIssuerSelection] = useState({ caseId: item.id, issuerId: item.issuer_id })
  const issuerDraft = issuerSelection.caseId === item.id ? issuerSelection.issuerId : item.issuer_id
  const [updatingIssuer, setUpdatingIssuer] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const issuer = issuers.find((entry) => entry.id === item.issuer_id)
  const canChangeIssuer = canVerify && Boolean(detail) && detail?.documents.length === 0 && !detail?.result

  const grantConsent = async (granted: boolean) => {
    setBusy(true)
    onError('')
    try {
      await api(`/api/cases/${encodeURIComponent(item.id)}/consent`, token, { method: 'POST', body: JSON.stringify({ granted }) })
      onNotice(granted ? 'Consent recorded. Issuer verification is now permitted for this scope.' : 'Request declined. Issuer verification remains blocked.')
      await onRefresh()
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Consent could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  const upload = async (selected: File) => {
    setBusy(true)
    onError('')
    try {
      const form = new FormData()
      form.append('file', selected)
      await api(`/api/cases/${encodeURIComponent(item.id)}/documents`, token, { method: 'POST', body: form })
      setFile(null)
      onNotice(`${selected.name} securely uploaded. The original file is not publicly accessible.`)
      await onRefresh()
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'The document could not be uploaded.')
    } finally {
      setBusy(false)
    }
  }

  const loadDemo = async (kind: 'genuine' | 'altered') => {
    setBusy(true)
    onError('')
    try {
      const credential = await api<Record<string, unknown>>(`/api/demo/credentials/${kind}`, token)
      const name = kind === 'genuine' ? 'BMS-2026-001-genuine.json' : 'BMS-2026-001-altered.json'
      await upload(new File([JSON.stringify(credential, null, 2)], name, { type: 'application/json' }))
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Could not load the sandbox credential.')
      setBusy(false)
    }
  }

  const runVerification = async () => {
    setBusy(true)
    onError('')
    try {
      const response = await api<{ result: Result }>(`/api/cases/${encodeURIComponent(item.id)}/verify`, token, { method: 'POST' })
      setResult(response.result)
      onNotice(`Verification completed: ${response.result.outcome}.`)
      await onRefresh()
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Verification could not complete.')
    } finally {
      setBusy(false)
    }
  }

  const updateIssuer = async () => {
    setUpdatingIssuer(true)
    onError('')
    try {
      const response = await api<{ case: VerificationCase; consent_reset: boolean }>(
        `/api/cases/${encodeURIComponent(item.id)}`,
        token,
        { method: 'PATCH', body: JSON.stringify({ issuer_id: issuerDraft }) },
      )
      onNotice(response.consent_reset
        ? 'Institution updated. Candidate consent is required again before issuer access.'
        : 'Issuing institution updated.')
      await onRefresh()
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'The institution could not be updated.')
    } finally {
      setUpdatingIssuer(false)
    }
  }

  return (
    <>
      <button className="network-back" onClick={onBack}><ArrowLeft size={16}/>Back to cases</button>
      <PageIntro label={`CASE ${item.id}`} title={item.candidate_name} detail={`${item.position} · ${item.purpose}`} action={<span className={`case-status ${item.status.toLowerCase().replaceAll('_','-')}`}>{statusLabel(item.status)}</span>}/>
      <div className="case-summary-grid">
        <section className="network-card case-brief"><small>REQUESTING ORGANISATION</small><b>Nexus Technologies Sandbox</b><span>Sandbox employer · synthetic data</span></section>
        <section className={`network-card case-brief ${canChangeIssuer ? 'case-brief-editable' : ''}`}>
          <small>ISSUING INSTITUTION</small>
          <b>{issuer?.name || 'Registered sandbox issuer'}</b>
          <span>Issuer record stays with the institution</span>
          {canChangeIssuer && <div className="case-institution-edit">
            <label htmlFor="case-issuer-select">Update institution</label>
            <select id="case-issuer-select" value={issuerDraft} onChange={(event) => setIssuerSelection({ caseId: item.id, issuerId: event.target.value })}>
              {issuers.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}</option>)}
            </select>
            <button className="network-primary compact" disabled={updatingIssuer || issuerDraft === item.issuer_id} onClick={() => void updateIssuer()}>
              {updatingIssuer ? 'Updating…' : 'Update institution'}
            </button>
            {consentGranted && <small>Changing institution will require candidate consent again.</small>}
          </div>}
        </section>
        <section className="network-card case-brief"><small>CONSENTED SCOPE</small><b>{item.verification_types.join(', ')}</b><span>{item.required_documents.join(', ')}</span></section>
      </div>
      {isCandidate && <section className="network-card consent-card"><span className="consent-icon"><LockKeyhole size={20}/></span><div><small>CANDIDATE AUTHORIZATION</small><h2>{consentGranted ? 'You authorized this request' : 'Review before issuer contact'}</h2><p>{consentGranted ? `Consent recorded ${new Date(detail?.consent?.created_at || '').toLocaleString()}. You can revoke it below.` : 'No issuer record will be queried unless you grant consent. Review the organisation, purpose and requested scope above.'}</p><div className="consent-scope">{item.verification_types.map((scope) => <span key={scope}><CheckCircle2 size={14}/>{scope}</span>)}</div><div className="consent-actions"><button className="network-primary" disabled={busy} onClick={() => grantConsent(true)}>{consentGranted ? 'Renew consent' : 'Authorize this scope'}<Check size={16}/></button><button className="network-secondary" disabled={busy || !consentGranted} onClick={() => grantConsent(false)}>Revoke consent</button></div></div></section>}
      {canVerify && <section className="network-card evidence-upload-card"><div className="network-card-head"><span><small>DOCUMENT EVIDENCE</small><b>Upload the candidate credential</b></span><FileText size={20}/></div><p>Issuer lookup is blocked unless the candidate has explicitly authorized this case. Genuine and altered sandbox credentials are available for the demonstration.</p>
        {!consentGranted && <div className="consent-blocked"><LockKeyhole size={16}/><span>Awaiting current candidate consent. The upload and issuer connector are disabled.</span></div>}
        {consentGranted && <><div className="evidence-upload-controls"><label className="network-secondary file-select">Choose a credential<input type="file" accept=".json,.txt,.csv,.pdf,.png,.jpg,.jpeg" onChange={(event) => setFile(event.target.files?.[0] || null)}/></label><span>{file?.name || 'JSON, TXT, CSV, PDF or image · 5 MB max'}</span><button className="network-primary compact" disabled={!file || busy} onClick={() => file && upload(file)}>Upload securely</button></div><div className="sample-actions"><small>CONTROLLED TEST CREDENTIALS</small><button onClick={() => loadDemo('genuine')} disabled={busy}><CheckCircle2 size={15}/>Load genuine credential</button><button onClick={() => loadDemo('altered')} disabled={busy}><CircleAlert size={15}/>Load altered credential</button></div></>}
        {(detail?.documents.length || 0) > 0 && <div className="uploaded-document-list">{detail?.documents.map((document) => <div key={document.id}><FileCheck2 size={17}/><span><b>{document.original_name}</b><small>SHA-256 · {document.sha256}</small></span><span className="case-status">{document.extraction_status}</span></div>)}</div>}
        {consentGranted && Boolean(detail?.documents.length) && <button className="network-primary run-verify" disabled={busy} onClick={runVerification}>{busy ? 'Contacting issuer…' : 'Run issuer verification'}<ArrowRight size={16}/></button>}
      </section>}
      {detail?.result && <ResultView result={result || detail.result} report={report} onReport={onReport}/>}
      {report && <ReportView report={report}/>}
      <section className="network-card case-timeline"><div className="network-card-head"><span><small>CHAIN OF CUSTODY</small><b>Case timeline</b></span><Activity size={18}/></div>{events.length ? <div className="network-timeline">{events.map((event) => <article key={event.id}><i/><span><b>{statusLabel(event.action)}</b><small>{new Date(event.created_at).toLocaleString()}</small><p>{Object.entries(event.detail).map(([key, value]) => `${key.replaceAll('_',' ')}: ${String(value)}`).join(' · ')}</p></span></article>)}</div> : <EmptyState icon={<Activity/>} title="Timeline starts with this request" detail="Consent, uploads, issuer responses and checks appear here as they occur."/>}</section>
    </>
  )
}

function ResultView({ result, report, onReport }: { result: Result; report: Report | null; onReport: () => Promise<void> }) {
  return <section className="network-card result-card">
    <div className="network-card-head"><span><small>ISSUER-BACKED ANALYSIS</small><b>Verification outcome</b></span><OutcomeIcon result={result.outcome}/></div>
    <div className={`result-banner ${result.outcome === 'VERIFIED' ? 'verified' : 'review'}`}><span>{result.outcome}</span><p>{result.outcome === 'VERIFIED' ? 'The uploaded credential matches the issuer-held record and its signature is valid.' : 'Independent checks surfaced evidence that needs review. The result is not collapsed into a single trust score.'}</p></div>
    {(result.mismatches || []).length > 0 && <div className="mismatch-table"><b>Exact field differences</b>{result.mismatches?.map((mismatch) => <div key={mismatch.field}><span>{mismatch.field.replaceAll('_',' ')}</span><del>{mismatch.submitted || 'Missing'}</del><CheckCircle2 size={14}/><strong>{mismatch.issuer || 'Missing'}</strong></div>)}</div>}
    <div className="verification-checks">{result.checks.map((check) => <details key={check.check} className="verification-check"><summary><OutcomeIcon result={check.result}/><span><b>{check.check}</b><small>{check.result}</small></span><em>SHOW ME THE PROOF</em></summary><div><p>{check.explanation}</p><small><b>Evidence:</b> {check.evidence}</small><small><b>Source:</b> {check.source}</small><small><b>Limitation:</b> {check.limitation}</small></div></details>)}</div>
    {!report && <button className="network-secondary report-button" onClick={() => void onReport()}><FileText size={15}/>Open evidence report<ArrowRight size={15}/></button>}
  </section>
}

function OutcomeIcon({ result }: { result: string }) {
  if (result === 'VERIFIED' || result === 'RECORDED') return <span className="outcome-icon positive"><CheckCircle2 size={17}/></span>
  if (result.includes('MISMATCH') || result.includes('INVALID')) return <span className="outcome-icon negative"><CircleAlert size={17}/></span>
  return <span className="outcome-icon neutral"><Activity size={17}/></span>
}

function ReportView({ report }: { report: Report }) {
  return <section className="network-card report-evidence"><div className="network-card-head"><span><small>GENERATED {new Date(report.generated_at).toLocaleString()}</small><b>Evidence-backed report</b></span><FileCheck2 size={19}/></div><div className="report-source"><span><Landmark size={17}/><b>Issuer response</b></span><p>{report.issuer_response ? `${report.issuer_response.record.student_name} · ${report.issuer_response.record.credential_id} · signed response ${report.issuer_response.signature_valid ? 'verified' : 'not verified'}` : 'No issuer response is recorded.'}</p></div><div className="report-source"><span><Fingerprint size={17}/><b>Document fingerprint</b></span><p>{report.documents[0]?.sha256 || 'No document uploaded'}</p></div><button className="network-secondary" onClick={() => window.print()}><ArrowDownToLine size={16}/>Print / save report</button></section>
}

function StudentsView({ token, user, students, credentials, onRefresh, onError, onNotice }: {
  token: string
  user: User
  students: Student[]
  credentials: Credential[]
  onRefresh: () => Promise<void>
  onError: (message: string) => void
  onNotice: (message: string) => void
}) {
  const [studentId, setStudentId] = useState('')
  const [fullName, setFullName] = useState('')
  const [programme, setProgramme] = useState('')
  const [year, setYear] = useState('2023–2027')
  const [cgpa, setCgpa] = useState('')
  const [busy, setBusy] = useState(false)
  const admin = user.role === 'institution_admin'
  const createStudent = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    onError('')
    try {
      await api('/api/issuer/students', token, { method: 'POST', body: JSON.stringify({ student_id: studentId, full_name: fullName, programme, academic_year: year, qualification: 'Bachelor of Engineering', cgpa }) })
      setStudentId(''); setFullName(''); setProgramme(''); setCgpa('')
      await onRefresh()
      onNotice('Original student record created in the issuer sandbox.')
    } catch (cause) { onError(cause instanceof Error ? cause.message : 'Could not save this student record.') }
    finally { setBusy(false) }
  }
  const issue = async (student: Student) => {
    setBusy(true)
    onError('')
    try {
      const response = await api<{ credential: { payload: Record<string, string>; signature: string } }>(`/api/issuer/students/${encodeURIComponent(student.id)}/credentials`, token, { method: 'POST' })
      const file = new Blob([JSON.stringify(response.credential, null, 2)], { type: 'application/json' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = `${response.credential.payload.credential_id}.json`
      link.click()
      URL.revokeObjectURL(link.href)
      await onRefresh()
      onNotice(`Credential ${response.credential.payload.credential_id} issued and signed with the issuer's Ed25519 key.`)
    } catch (cause) { onError(cause instanceof Error ? cause.message : 'Credential issuance failed.') }
    finally { setBusy(false) }
  }

  return <>
    <PageIntro label="ISSUER RECORDS" title="Student record registry" detail="Original academic records remain within the institution sandbox. Issued credentials are signed by its private key."/>
    <form className="network-card case-create-form" onSubmit={createStudent}>
      <div className="network-card-head"><span><small>NEW ORIGINAL RECORD</small><b>Add a student record</b></span><GraduationCap size={20}/></div>
      <div className="network-form-grid">
        <label>Student ID<input value={studentId} onChange={(event) => setStudentId(event.target.value)} placeholder="1BM23EC042" required/></label>
        <label>Student name<input value={fullName} onChange={(event) => setFullName(event.target.value)} required/></label>
        <label>Programme<input value={programme} onChange={(event) => setProgramme(event.target.value)} placeholder="B.E. ECE" required/></label>
        <label>Academic year<input value={year} onChange={(event) => setYear(event.target.value)} required/></label>
        <label>CGPA (0–10)<input value={cgpa} onChange={(event) => setCgpa(event.target.value)} type="number" min="0" max="10" step=".01" required/></label>
      </div>
      <button className="network-primary" disabled={busy}>Save original record<Plus size={16}/></button>
    </form>
    <section className="network-card network-list-card"><div className="network-card-head"><span><small>{students.length} ORIGINAL RECORDS</small><b>Issue verifiable credentials</b></span><Signature size={19}/></div><div className="network-table-wrap"><table className="network-table"><thead><tr><th>Student</th><th>Student ID</th><th>Programme</th><th>CGPA</th><th>Credentials</th><th></th></tr></thead><tbody>{students.map((student) => <tr key={student.id}><td><b>{student.full_name}</b><small>{student.qualification}</small></td><td>{student.student_id}</td><td><b>{student.programme}</b><small>{student.academic_year}</small></td><td>{student.cgpa}</td><td>{credentials.filter((credential) => credential.payload.student_id === student.student_id).length}</td><td><button className="network-primary compact" onClick={() => void issue(student)} disabled={busy || !admin && user.role !== 'institution_records_officer'}><Signature size={14}/>Issue & sign</button></td></tr>)}</tbody></table></div></section>
    {!admin && <p className="network-footnote">Records officers may issue credentials, but only institution administrators may revoke them.</p>}
  </>
}

function CredentialsView({ token, user, credentials, cases, onOpen, onRefresh, onError, onNotice }: {
  token: string
  user: User
  credentials: Credential[]
  cases: VerificationCase[]
  onOpen: (id: string) => void
  onRefresh: () => Promise<void>
  onError: (message: string) => void
  onNotice: (message: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const revoke = async (credentialId: string) => {
    if (!window.confirm(`Revoke credential ${credentialId}? This cannot be undone.`)) return
    setBusy(true)
    onError('')
    try {
      await api(`/api/issuer/credentials/${encodeURIComponent(credentialId)}/revoke`, token, { method: 'POST' })
      await onRefresh()
      onNotice(`Credential ${credentialId} has been revoked.`)
    } catch (cause) {
      onError(cause instanceof Error ? cause.message : 'Credential revocation failed.')
    } finally {
      setBusy(false)
    }
  }
  if (user.role === 'candidate') return <><PageIntro label="CANDIDATE VAULT" title="Credentials shared with you" detail="Credentials are synthetic sandbox records; this view does not disclose issuer records to employers."/><div className="network-card"><div className="network-card-head"><span><small>DEMO CREDENTIALS</small><b>Your issued academic credentials</b></span><Fingerprint size={18}/></div><div className="credential-candidate-card"><span className="network-stat-icon"><FileCheck2 size={20}/></span><span><b>BMS-2026-001</b><small>BMSCE University Sandbox · B.E. ECE · 8.72 CGPA</small></span><span className="case-status completed">ISSUED</span></div><p className="network-footnote">The employer must receive your consent before the issuer connector can respond to a verification request.</p></div></>
  return <><PageIntro label="ISSUER SIGNATURES" title="Issued credentials" detail="Each credential payload is canonicalized and signed using the issuer's Ed25519 private key."/><section className="network-card network-list-card"><div className="network-card-head"><span><small>{credentials.length} SIGNED CREDENTIALS</small><b>Issuer credential register</b></span><Signature size={19}/></div>{credentials.length ? <div className="network-table-wrap"><table className="network-table"><thead><tr><th>Credential</th><th>Holder</th><th>Programme</th><th>Signature</th><th>Status</th></tr></thead><tbody>{credentials.map((credential) => <tr key={credential.credential_id}><td><b>{credential.credential_id}</b><small>{new Date(credential.issued_at).toLocaleDateString()}</small></td><td>{credential.payload.student_name}<small>{credential.payload.student_id}</small></td><td>{credential.payload.programme}<small>{credential.payload.cgpa} CGPA</small></td><td><span className="signature-state"><CheckCircle2 size={14}/>ED25519</span></td><td><span className={`case-status ${credential.status.toLowerCase()}`}>{credential.status}</span>{user.role === 'institution_admin' && credential.status === 'ISSUED' && <button className="revoke-button" disabled={busy} onClick={() => void revoke(credential.credential_id)}>Revoke</button>}</td></tr>)}</tbody></table></div> : <EmptyState icon={<Signature/>} title="No credentials issued" detail="Issue a credential from a student record to see it here."/>}{cases.some((item) => item.status === 'COMPLETED') && <div className="credential-case-links"><b>Linked verification cases</b>{cases.filter((item) => item.status === 'COMPLETED').map((item) => <button key={item.id} onClick={() => onOpen(item.id)}>{item.id} · {item.candidate_name}<ArrowRight size={14}/></button>)}</div>}</section></>
}

function OrganisationsView({ issuers, overview }: { issuers: Issuer[]; overview: Workspace['overview'] }) {
  return <><PageIntro label="NETWORK DIRECTORY" title="Sandbox organisations" detail="These are local demonstration services, not live integrations with universities."/><div className="network-org-directory">{issuers.map((issuer) => <article key={issuer.id} className="network-card"><span className="network-stat-icon"><Landmark size={20}/></span><span className="case-status">SANDBOX</span><h3>{issuer.name}</h3><p>Issuer records stay isolated within this institution service. Verification responses disclose only consented credential fields.</p><small>{issuer.id}</small></article>)}</div><section className="network-card"><div className="network-card-head"><span><small>NETWORK COUNTS</small><b>Local sandbox state</b></span><Network size={19}/></div><div className="network-stat-grid">{(overview?.organizations || []).map((item) => <article className="network-stat" key={item.kind}><span className="network-stat-icon"><Building2 size={17}/></span><span><small>{statusLabel(item.kind)} organisations</small><strong>{item.count}</strong></span></article>)}</div></section></>
}

function ReportsView({ cases, onOpen }: { cases: VerificationCase[]; onOpen: (id: string) => void }) {
  const completed = cases.filter((item) => item.status === 'COMPLETED')
  return <><PageIntro label="EVIDENCE REPORTS" title="Completed verification reports" detail="Reports link each finding to its evidence source, timestamp, method and limitation."/><section className="network-card network-list-card"><div className="network-card-head"><span><small>{completed.length} COMPLETED</small><b>Report register</b></span><FileCheck2 size={19}/></div>{completed.length ? completed.map((item) => <button className="network-case-row" key={item.id} onClick={() => onOpen(item.id)}><span className="network-case-symbol"><FileText size={18}/></span><span className="network-case-meta"><b>{item.candidate_name}</b><small>{item.id} · {item.position}</small></span><span className="case-status completed">REPORT READY</span><ArrowRight size={15}/></button>) : <EmptyState icon={<FileText/>} title="No completed reports" detail="A report is generated after the candidate consents and a verification completes."/>}</section></>
}

function AuditView({ token }: { token: string }) {
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    api<{ events: TimelineEvent[] }>('/api/audit', token).then((response) => { if (active) setEvents(response.events) }).catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load audit events.') })
    return () => { active = false }
  }, [token])
  return <><PageIntro label="AUDITABILITY" title="Recorded workflow events" detail="Audit events are written by the backend as users act; this is not seeded activity."/>{error && <div className="network-alert error">{error}</div>}<section className="network-card case-timeline"><div className="network-card-head"><span><small>{events.length} EVENTS</small><b>Organisation audit trail</b></span><Activity size={19}/></div><div className="network-timeline">{events.map((event) => <article key={event.id}><i/><span><b>{statusLabel(event.action)}</b><small>{new Date(event.created_at).toLocaleString()}</small><p>{Object.entries(event.detail).map(([key, value]) => `${key.replaceAll('_',' ')}: ${String(value)}`).join(' · ')}</p></span></article>)}</div></section></>
}
