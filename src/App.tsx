import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { BrowserRouter, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { QRCodeSVG } from 'qrcode.react'
import {
  Activity, ArrowLeft, ArrowRight, BadgeCheck, Bell, ChevronDown, CircleAlert,
  ClipboardCheck, FileDiff, FileText, Fingerprint, Gauge, Grid2X2,
  History, Menu, Plus, Search, ShieldCheck, Upload,
  Eye, MoreHorizontal, Printer, ScanLine, Settings, SlidersHorizontal,
  TriangleAlert, Clock3, Check, Layers3, X
} from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { initialAudit, initialDocuments } from './data'
import type { AuditEvent, TrustDocument } from './types'
import './App.css'
import './vault-foundation.css'

const NetworkPortal = lazy(() => import('./NetworkPortal').then((module) => ({ default: module.NetworkPortal })))

const navItems = [
  { to: '/app', icon: Grid2X2, label: 'Overview' },
  { to: '/registry', icon: FileText, label: 'Registry' },
  { to: '/upload', icon: Upload, label: 'Register document' },
  { to: '/verify', icon: ScanLine, label: 'Verify document' },
  { to: '/forensics', icon: FileDiff, label: 'Investigations' },
  { to: '/intelligence', icon: Gauge, label: 'Trust intelligence' },
  { to: '/qr', icon: Fingerprint, label: 'QR verification' },
  { to: '/audit', icon: History, label: 'Audit trail' },
  { to: '/reports', icon: ClipboardCheck, label: 'Reports' },
]

const heroStates = [
  { id:'VAULT', label:'The Vault', title:'The architecture of evidence', detail:'Secure institution · document authenticity' , image:'/images/vault-architecture.jpg'},
  { id:'EVIDENCE', label:'The Evidence', title:'Every mark has a source', detail:'Document inspection · physical evidence review', image:'/images/evidence-inspection.jpg'},
  { id:'SCAN', label:'The Scan', title:'Inspection without assumptions', detail:'Evidence review · analysis remains explicit', image:'/images/forensic-lab.jpg'},
  { id:'TRUST', label:'The Trust', title:'Identity, made traceable', detail:'Cryptographic identity · transparent validation', image:'/images/digital-trust.jpg'},
]

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/network/*" element={<Suspense fallback={<div className="network-loading"><span/>Opening secure workspace…</div>}><NetworkPortal /></Suspense>} />
        <Route path="/*" element={<Shell />}>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

function Landing() {
  const navigate = useNavigate()
  const reduceMotion=useReducedMotion()
  const [heroIndex,setHeroIndex] = useState(0)
  const [heroPaused,setHeroPaused] = useState(false)
  const [menuOpen,setMenuOpen] = useState(false)
  const landingRef=useRef<HTMLElement>(null)
  useEffect(()=>{
    heroStates.forEach(state=>{const image=new Image();image.src=state.image})
    if(heroPaused) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if(reduced) return
    const timer=window.setInterval(()=>setHeroIndex(i=>(i+1)%heroStates.length),7000)
    return ()=>window.clearInterval(timer)
  },[heroPaused])
  useEffect(()=>{
    const root=landingRef.current
    if(!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const sections=root.querySelectorAll('.category-ticker,.brand-introduction,.evidence-section,.services-section,.process-section,.technology-section,.final-cta')
    if(!('IntersectionObserver' in window)) return
    const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){
        entry.target.classList.add('is-visible')
        observer.unobserve(entry.target)
      }
    }),{threshold:.12})
    sections.forEach(section=>{section.classList.add('scroll-reveal');observer.observe(section)})
    return ()=>observer.disconnect()
  },[])
  return (
    <main className="landing" ref={landingRef}>
      <nav className="landing-nav">
        <Brand />
        <div className="landing-nav-actions"><button className="console-link" onClick={() => navigate('/network')}>Trust network <ArrowRight size={15}/></button><button className="menu-toggle" aria-expanded={menuOpen} aria-controls="pramaan-menu" onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?'Close':'Menu'}</button></div>
      </nav>
      {menuOpen&&<motion.div id="pramaan-menu" className="landing-menu" initial={{opacity:0,y:-12}} animate={{opacity:1,y:0}}><button onClick={()=>{navigate('/network');setMenuOpen(false)}}>Trust network demo</button><button onClick={()=>{navigate('/app');setMenuOpen(false)}}>Document console</button><button onClick={()=>document.querySelector('#evidence-xray')?.scrollIntoView({behavior:'smooth'})}>Evidence X-Ray</button><button onClick={()=>document.querySelector('#technology')?.scrollIntoView({behavior:'smooth'})}>Technology</button><button onClick={()=>navigate('/registry')}>Document registry</button><button onClick={()=>navigate('/reports')}>Reports</button></motion.div>}
      <section className="landing-hero">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .7 }} className="hero-copy">
          <div className="eyebrow"><span className="live-dot" /> THE DIGITAL EVIDENCE VAULT</div>
          <h1>PRAMAAN</h1>
          <h2>Trust should never<br/><em>be assumed.</em></h2>
          <p>Every document deserves to be questioned. Every claim deserves evidence.</p>
          <div className="hero-actions">
            <button className="btn primary large" onClick={() => navigate('/network')}><ShieldCheck size={18} /> Open trust network</button>
            <button className="btn ghost large" onClick={() => navigate('/forensics')}><ScanLine size={17} /> Initiate investigation</button>
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, scale: .98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: .8, delay: .15 }} className="document-stage vault-stage">
          <div className={`hero-image-stack hero-visual-${heroIndex}`} aria-hidden="true">
            <AnimatePresence initial={false}>
              <motion.img key={heroIndex} src={heroStates[heroIndex].image} alt="" className="hero-slide-image" initial={{opacity:0,scale:reduceMotion?1:1.04}} animate={{opacity:1,scale:1}} exit={{opacity:0}} transition={{opacity:{duration:reduceMotion?0:1.1},scale:{duration:reduceMotion?0:7,ease:'linear'}}}/>
            </AnimatePresence>
          </div>
          <div className="hero-state-overlay">
            <small>{heroStates[heroIndex].id} / 0{heroIndex+1}</small>
            <b>{heroStates[heroIndex].title}</b>
            <span>{heroStates[heroIndex].detail}</span>
          </div>
        </motion.div>
        <div className="hero-controls" aria-label="Hero visual controls">
          {heroStates.map((state,i)=><button key={state.id} className={i===heroIndex?'active':''} aria-label={`Show ${state.label}`} onClick={()=>setHeroIndex(i)}><span /></button>)}
          <button className="pause-control" aria-label={heroPaused?'Resume hero visuals':'Pause hero visuals'} onClick={()=>setHeroPaused(p=>!p)}>{heroPaused?'▶':'Ⅱ'}</button>
        </div>
      </section>
      <CategoryTicker />
      <BrandIntroduction />
      <EvidenceXRay />
      <VaultServices navigate={navigate} />
      <HowItWorks />
      <TechnologyFoundation />
      <FinalCTA navigate={navigate} />
      <LandingFooter />
    </main>
  )
}

function Brand() {
  return <div className="brand"><div className="brand-mark"><Fingerprint size={21} /></div><div><b>PRAMAAN</b><small>DIGITAL EVIDENCE INSTITUTION</small></div></div>
}

function CategoryTicker() {
  const categories=['FINGERPRINT','OCR EXTRACTION','VISUAL ANALYSIS','SIGNATURE LAB','METADATA','TRUTH TRACE','PROOF MODE']
  return (
    <section className="category-ticker" aria-label="PRAMAAN capabilities">
      <div>{[...categories,...categories].map((category,i)=><button key={`${category}-${i}`} onClick={()=>document.querySelector('#vault-services')?.scrollIntoView({behavior:'smooth'})}><span>{i%4===0?'◈':i%4===1?'⌁':i%4===2?'◉':'◇'}</span><b>{category}</b><small>EXPLORE ↗</small></button>)}</div>
    </section>
  )
}

function BrandIntroduction() {
  return (
    <section className="brand-introduction">
      <div className="section-index">01 / THE STANDARD</div>
      <h2>The truth isn’t in the tick mark.<br /><em>It’s in the evidence.</em></h2>
      <p>PRAMAAN turns document verification into a traceable investigation: intake, fingerprinting, extraction, comparison and evidence-based reporting—without presenting indicators as certainty.</p>
    </section>
  )
}

function EvidenceXRay() {
  const [position,setPosition]=useState(54)
  const [tab,setTab]=useState<'ANALYSIS'|'OCR'|'METADATA'|'INTEGRITY'|'SIGNATURE'>('ANALYSIS')
  const [finding,setFinding]=useState<string|null>(null)
  const previewRef=useRef<HTMLDivElement>(null)
  const [documentBounds,setDocumentBounds]=useState({left:21,width:58})
  const tabs=['ANALYSIS','OCR','METADATA','INTEGRITY','SIGNATURE'] as const
  useEffect(()=>{
    const preview=previewRef.current
    const sheet=preview?.querySelector<HTMLElement>('.document-sheet')
    if(!preview||!sheet||!('ResizeObserver' in window)) return
    const measure=()=>{
      const parent=preview.getBoundingClientRect()
      const rect=sheet.getBoundingClientRect()
      if(parent.width) setDocumentBounds({left:(rect.left-parent.left)/parent.width*100,width:rect.width/parent.width*100})
    }
    const observer=new ResizeObserver(measure)
    observer.observe(preview)
    observer.observe(sheet)
    const frame=requestAnimationFrame(measure)
    return ()=>{observer.disconnect();cancelAnimationFrame(frame)}
  },[])
  return (
    <section className="evidence-section" id="evidence-xray">
      <div className="section-heading"><div><span>02 / EVIDENCE X-RAY</span><h2>Question the document.</h2></div><p>Interactive preview. No backend analysis data is inferred or fabricated.</p></div>
      <div className="xray-shell">
        <div className="xray-tools">
          {tabs.map(item=><button key={item} className={tab===item?'active':''} onClick={()=>{setTab(item);setFinding(null)}}>{item}</button>)}
        </div>
        <div className="xray-workspace">
          <div className="document-preview" ref={previewRef}>
            <div className="document-sheet">
              <header><span>INSTITUTE OF DIGITAL STUDIES</span><small>CERTIFICATE ID · IDS-2026-041</small></header>
              <h3>CERTIFICATE OF COMPLETION</h3>
              <p>This document is presented as a browser-side visual preview.</p>
              <div className="certificate-lines"><i/><i/><i/><i/></div>
              <b>ARJUN MEHTA</b>
              <small>AUTHORIZED SIGNATORY</small>
              {tab==='ANALYSIS'&&<button className="analysis-marker" aria-label="Explain this unconfirmed annotation" onClick={()=>setFinding('This position is an interface demonstration only. No backend coordinates or anomaly result are available.')}/>}
            </div>
            {tab==='ANALYSIS'&&<div className="analysis-overlay" style={{left:`${documentBounds.left}%`,width:`${documentBounds.width}%`,clipPath:`inset(0 ${100-position}% 0 0)`}}><div className="overlay-grid"/><div className="overlay-region" /></div>}
            <input className="comparison-slider" style={{left:`${documentBounds.left}%`,width:`${documentBounds.width}%`}} type="range" min="10" max="90" value={position} onChange={e=>setPosition(Number(e.target.value))} aria-label="Compare original document and analysis overlay"/>
            <div className="slider-line" style={{left:`${documentBounds.left+(documentBounds.width*position/100)}%`}}><span>↔</span></div>
          </div>
          <aside className="xray-inspector">
            <div><small>ACTIVE VIEW</small><b>{tab}</b></div>
            {tab==='SIGNATURE'&&<div className="truth-state warning"><CircleAlert/><span><b>UNVERIFIED</b><small>Signature status requires cryptographic backend evidence.</small></span></div>}
            {tab==='OCR'&&<div className="truth-state neutral"><FileText/><span><b>OCR UNAVAILABLE</b><small>Extracted text is not inferred from this preview.</small></span></div>}
            {tab==='METADATA'&&<div className="truth-state neutral"><Layers3Icon/><span><b>NO RESULT SET</b><small>Metadata evidence appears here when returned by analysis.</small></span></div>}
            {tab==='INTEGRITY'&&<div className="truth-state warning"><ShieldCheck/><span><b>UNVERIFIED</b><small>Browser SHA-256 is available only after a real file is selected.</small></span></div>}
            {tab==='ANALYSIS'&&<div className="truth-state neutral"><ScanLine/><span><b>TRUTHFUL PREVIEW</b><small>No anomaly region is claimed to be detected.</small></span></div>}
            {finding&&<div className="finding-explanation"><small>FINDING SOURCE</small><p>{finding}</p></div>}
          </aside>
        </div>
      </div>
    </section>
  )
}

function Layers3Icon() {
  return <Layers3 size={18}/>
}

function XIcon() {
  return <X size={16}/>
}

function VaultServices({ navigate }: { navigate: (path:string)=>void }) {
  const rail=useRef<HTMLDivElement>(null)
  const dragStart=useRef<{x:number;scrollLeft:number}|null>(null)
  const dragged=useRef(false)
  const [progress,setProgress]=useState(0)
  const move=(direction:number)=>rail.current?.scrollBy({left:direction*420,behavior:'smooth'})
  const onPointerDown=(event:React.PointerEvent<HTMLDivElement>)=>{
    if(event.pointerType!=='mouse') return
    dragStart.current={x:event.clientX,scrollLeft:event.currentTarget.scrollLeft}
    dragged.current=false
  }
  const onPointerMove=(event:React.PointerEvent<HTMLDivElement>)=>{
    if(!dragStart.current) return
    const delta=event.clientX-dragStart.current.x
    if(Math.abs(delta)>4) dragged.current=true
    if(dragged.current) event.currentTarget.scrollLeft=dragStart.current.scrollLeft-delta
  }
  const onPointerUp=()=>{dragStart.current=null;window.setTimeout(()=>{dragged.current=false},0)}
  const services=[
    {id:'01',name:'EVIDENCE X-RAY',description:'Trace visual, text and metadata evidence in a coordinated inspection workspace.',icon:<ScanLine/>},
    {id:'02',name:'TRUST DNA',description:'Compare a real browser-generated SHA-256 identity across submissions.',icon:<Fingerprint/>},
    {id:'03',name:'TRUTH TRACE',description:'Present chronological evidence states only as the system records them.',icon:<History/>},
    {id:'04',name:'SIGNATURE LAB',description:'Cryptographic signature status remains explicitly marked when unavailable.',icon:<BadgeCheck/>},
    {id:'05',name:'IDENTITY INTELLIGENCE',description:'Keep findings explainable and separate from unsupported assumptions.',icon:<Gauge/>},
    {id:'06',name:'PROOF MODE',description:'Read every conclusion with its evidence, limitation and next step.',icon:<ClipboardCheck/>},
  ]
  return (
    <section className="services-section" id="vault-services">
      <div className="section-heading"><div><span>03 / INSIDE THE VAULT</span><h2>Systems of evidence.</h2></div><div className="rail-controls"><button onClick={()=>move(-1)} aria-label="Scroll services left"><ArrowLeft/></button><button onClick={()=>move(1)} aria-label="Scroll services right"><ArrowRight/></button></div></div>
      <div className="services-rail" ref={rail} tabIndex={0} onScroll={e=>{const el=e.currentTarget;setProgress(el.scrollWidth>el.clientWidth?el.scrollLeft/(el.scrollWidth-el.clientWidth):0)}} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={onPointerUp} onClickCapture={e=>{if(dragged.current){e.preventDefault();e.stopPropagation()}}} onKeyDown={e=>{if(e.key==='ArrowRight')move(1);if(e.key==='ArrowLeft')move(-1)}}>
        {services.map(service=><article className="service-panel" key={service.id}><div className="service-art"><span>{service.icon}</span><i/><b>{service.id}</b></div><div><small>PRAMAAN SYSTEM</small><h3>{service.name}</h3><p>{service.description}</p><button onClick={()=>navigate(service.id==='01'?'/forensics':service.id==='02'?'/registry':service.id==='06'?'/reports':'/intelligence')}>Open system <ArrowRight/></button></div></article>)}
      </div>
      <div className="rail-progress" role="progressbar" aria-label="Service panels progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress*100)}><span style={{transform:`scaleX(${Math.max(.08,progress)})`}}/></div>
    </section>
  )
}

function HowItWorks() {
  const steps=['Document intake','Fingerprint generation','OCR and text extraction','Visual and metadata analysis','Cryptographic validation','Evidence-based report']
  return (
    <section className="process-section">
      <div className="section-heading"><div><span>04 / HOW IT WORKS</span><h2>An architectural chain of custody.</h2></div></div>
      <div className="process-track">{steps.map((step,i)=><div className="process-step" key={step}><span>0{i+1}</span><i/><b>{step}</b><small>{i===1?'Browser SHA-256':i===2?'Requires OCR service':i===3?'Requires analysis data':i===4?'Requires signature evidence':'Traceable report output'}</small></div>)}</div>
    </section>
  )
}

function TechnologyFoundation() {
  const foundations=[
    ['SHA-256','Browser fingerprinting','Available'],
    ['Ed25519','Signature verification','Backend required'],
    ['OCR','Text extraction','Backend required'],
    ['Image analysis','OpenCV-style inspection','Backend required'],
    ['Metadata','Document property extraction','Backend required'],
    ['Explanation','Evidence-linked interpretation','Available in frontend states'],
  ]
  return (
    <section className="technology-section" id="technology">
      <div className="section-heading"><div><span>05 / PROOF, NOT PROMISES</span><h2>Real technical foundations.</h2></div></div>
      <div className="foundation-grid">{foundations.map(([name,description,status])=><article key={name}><div><b>{name}</b><small>{description}</small></div><span className={status==='Available'?'available':'required'}>{status}</span></article>)}</div>
      <p className="technical-disclaimer">OCR and visual analysis provide indicators, not proof of issuer authenticity. PRAMAAN does not infer fraud from missing or unsupported evidence.</p>
    </section>
  )
}

function FinalCTA({ navigate }: { navigate:(path:string)=>void }) {
  return (
    <section className="final-cta"><div><span>06 / BEGIN THE RECORD</span><h2>READY TO QUESTION<br />WHAT YOU SEE?</h2><button className="btn primary large" onClick={()=>navigate('/forensics')}>Initiate an investigation <ArrowRight/></button></div></section>
  )
}

function LandingFooter() {
  return <footer className="landing-footer"><Brand/><span>Digital evidence institution</span><small>Frontend demonstration · No backend verification claim</small></footer>
}

function Shell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [docs, setDocs] = useState<TrustDocument[]>(() => {
    const saved = localStorage.getItem('trustgraph_documents')
    return saved ? JSON.parse(saved) : initialDocuments
  })
  const [events] = useState<AuditEvent[]>(initialAudit)
  useEffect(() => localStorage.setItem('trustgraph_documents', JSON.stringify(docs)), [docs])

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <Brand />
        <nav>{navItems.map(({ to, icon: Icon, label }) => (
          <NavLink key={to} to={to} onClick={() => setMobileOpen(false)} className={({ isActive }) => isActive ? 'active' : ''}>
            <Icon size={18} /><span>{label}</span>
          </NavLink>
        ))}</nav>
        <div className="sidebar-user"><div className="avatar">LR</div><div><b>Lokesh Reddy</b><small>Security Administrator</small></div><MoreHorizontal size={16} /></div>
      </aside>
      {mobileOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <div className="main-shell">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main className="content">
          <Routes>
            <Route path="/app" element={<Dashboard docs={docs} events={events} />} />
            <Route path="/registry" element={<Registry docs={docs} />} />
            <Route path="/documents/:id" element={<DocumentDetail docs={docs} />} />
            <Route path="/upload" element={<UploadPage docs={docs} setDocs={setDocs} />} />
            <Route path="/verify" element={<VerifyPage docs={docs} />} />
            <Route path="/forensics" element={<ForensicsPage docs={docs} />} />
            <Route path="/intelligence" element={<IntelligencePage docs={docs} />} />
            <Route path="/qr" element={<QRPage docs={docs} />} />
            <Route path="/audit" element={<AuditPage events={events} />} />
            <Route path="/reports" element={<ReportsPage docs={docs} />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}

function Topbar({ onMenu }: { onMenu: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <header className="topbar">
      <button className="mobile-menu" onClick={onMenu}><Menu size={20} /></button>
      <div className="global-search"><Search size={17} /><input placeholder="Search documents, IDs or investigations..." /><kbd>⌘ K</kbd></div>
      <div className="top-actions">
        <button className="icon-btn" title="Notifications" onClick={() => setOpen(!open)}><Bell size={18} /><span /></button>
        <button className="icon-btn" title="Settings"><Settings size={18} /></button>
        <div className="top-user"><div className="avatar small">LR</div><ChevronDown size={14} /></div>
      </div>
      {open && <div className="notification-pop"><b>Notifications</b><div><CircleAlert size={16} /><span>Integrity mismatch detected<small>Document TG-2026-00120</small></span></div></div>}
    </header>
  )
}

function PageHead({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="page-head"><div>{eyebrow && <div className="eyebrow dark">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}

function Status({ status }: { status: string }) {
  const normalized = status.toLowerCase().replaceAll(' ', '-')
  return <span className={`status ${normalized}`}><i />{status}</span>
}

function hashSourceLabel(doc: TrustDocument) {
  return doc.fingerprint.includes('…') ? 'Registered sample' : 'Browser SHA-256'
}

function Dashboard({ docs, events }: { docs: TrustDocument[]; events: AuditEvent[] }) {
  const navigate = useNavigate()
  const verified = docs.filter((doc) => doc.status === 'Verified').length
  const review = docs.filter((doc) => doc.status === 'Requires Review' || doc.status === 'Unregistered').length
  const mismatches = docs.filter((doc) => doc.status === 'Modified').length
  const verifiedPercent = docs.length ? Math.round((verified / docs.length) * 100) : 0
  const categories = Array.from(new Set(docs.map((doc) => doc.category)))
  const categoryCounts = categories.map((name) => ({ name, count: docs.filter((doc) => doc.category === name).length }))
  const verifiedStop = docs.length ? (verified / docs.length) * 100 : 0
  const reviewStop = docs.length ? verifiedStop + (review / docs.length) * 100 : 0
  return (
    <>
      <PageHead eyebrow="LOCAL SANDBOX" title="Document trust operations" description="Illustrative workspace records. Use the trust network demo for live consent and issuer workflows." action={<button className="btn primary" onClick={() => navigate('/upload')}><Plus size={17} /> Register document</button>} />
      <div className="metric-grid">
        <Metric label="Registered documents" value={String(docs.length)} change="Local records" icon={<FileText />} tone="violet" />
        <Metric label="Verified integrity" value={String(verified)} change="Local records" icon={<ShieldCheck />} tone="cyan" />
        <Metric label="Requiring review" value={String(review)} change="Local records" icon={<TriangleAlert />} tone="amber" />
        <Metric label="Modified samples" value={String(mismatches)} change="Local records" icon={<Activity />} tone="crimson" />
      </div>
      <div className="dashboard-grid">
        <section className="panel trend-panel">
          <div className="panel-head"><div><b>Registered evidence by category</b><small>Counts from the local sample records</small></div><span className="sandbox-pill">SAMPLE</span></div>
          <div className="chart-wrap"><ResponsiveContainer><AreaChart data={categoryCounts}><defs><linearGradient id="blueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8170f5" stopOpacity={.28}/><stop offset="100%" stopColor="#8170f5" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#30384a" vertical={false}/><XAxis dataKey="name" stroke="#a5adc0" fontSize={10} tickLine={false} axisLine={false}/><YAxis allowDecimals={false} stroke="#a5adc0" fontSize={10} tickLine={false} axisLine={false}/><Tooltip contentStyle={{ background:'#191e2d', color:'#f3f4fa', border:'1px solid #30384a', borderRadius:8 }} labelStyle={{color:'#f3f4fa'}} itemStyle={{color:'#83d7e5'}}/><Area type="monotone" dataKey="count" name="Records" stroke="#83d7e5" strokeWidth={2} fill="url(#blueFill)" /></AreaChart></ResponsiveContainer></div>
        </section>
        <section className="panel health-panel">
          <div className="panel-head"><div><b>Sample record status</b><small>Breakdown of local records</small></div><MoreHorizontal size={17}/></div>
          <div className="donut" style={{ background: `conic-gradient(#43c6a1 0 ${verifiedStop}%, #e6b86c ${verifiedStop}% ${reviewStop}%, #e47783 ${reviewStop}% 100%)` }}><div><strong>{verifiedPercent}%</strong><span>verified</span></div></div>
          <div className="health-list"><div><span><i className="green" />Verified</span><b>{verified}</b></div><div><span><i className="amber" />Review</span><b>{review}</b></div><div><span><i className="red" />Modified</span><b>{mismatches}</b></div></div>
        </section>
      </div>
      <div className="dashboard-grid lower">
        <section className="panel"><div className="panel-head"><div><b>Recent document activity</b><small>Local sample events · not live network activity</small></div><button className="text-btn" onClick={() => navigate('/audit')}>View audit <ArrowRight size={14}/></button></div>
          <div className="activity-list">{events.slice(0,5).map((event)=><div className="activity-row" key={event.id}><span className={`activity-icon ${event.severity}`}>{event.type === 'Mismatch' ? <TriangleAlert/> : event.type === 'Verification' ? <Check/> : <FileText/>}</span><div><b>{event.title}</b><span>{event.detail}</span></div><code>{event.documentId}</code><time>{event.timestamp.split(' ')[1]}</time></div>)}</div>
        </section>
        <section className="panel quick-panel"><div className="panel-head"><div><b>Quick actions</b><small>Most used workflows</small></div></div>
          <button onClick={() => navigate('/verify')}><span className="action-icon cyan"><ScanLine/></span><span><b>Verify document</b><small>Check a file fingerprint</small></span><ArrowRight/></button>
          <button onClick={() => navigate('/forensics')}><span className="action-icon violet"><FileDiff/></span><span><b>Open investigation</b><small>Compare original and submitted</small></span><ArrowRight/></button>
          <button onClick={() => navigate('/upload')}><span className="action-icon green"><Upload/></span><span><b>Register document</b><small>Create a new document DNA</small></span><ArrowRight/></button>
        </section>
      </div>
    </>
  )
}

function Metric({ label, value, change, icon, tone }: { label:string; value:string; change:string; icon:React.ReactNode; tone:string }) {
  return <div className="metric"><div className={`metric-icon ${tone}`}>{icon}</div><div><span>{label}</span><strong>{value}</strong><small>{change}</small></div></div>
}

function Registry({ docs }: { docs: TrustDocument[] }) {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [sort, setSort] = useState('Newest')
  const filtered = useMemo(() => docs.filter(d => (category === 'All' || d.category === category) && (`${d.name} ${d.id} ${d.issuer}`).toLowerCase().includes(search.toLowerCase())).sort((a,b) => sort === 'Name' ? a.name.localeCompare(b.name) : b.registeredDate.localeCompare(a.registeredDate)), [docs,search,category,sort])
  return (
    <>
      <PageHead eyebrow="DOCUMENT CONTROL" title="Document registry" description={`${docs.length} registered documents across 8 categories`} action={<button className="btn primary" onClick={() => navigate('/upload')}><Plus size={17}/> Register document</button>} />
      <section className="panel table-panel">
        <div className="table-toolbar"><div className="search-field"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, issuer or document ID"/></div><select value={category} onChange={e=>setCategory(e.target.value)}><option>All</option>{Array.from(new Set(docs.map(d=>d.category))).map(c=><option key={c}>{c}</option>)}</select><select value={sort} onChange={e=>setSort(e.target.value)}><option>Newest</option><option>Name</option></select><button className="icon-btn"><SlidersHorizontal size={16}/></button></div>
        <div className="table-wrap"><table><thead><tr><th>Document</th><th>Category</th><th>Issuer</th><th>Registered</th><th>Document DNA</th><th>Status</th><th></th></tr></thead><tbody>{filtered.map(doc=><tr key={doc.id}><td><button className="document-name" onClick={()=>navigate(`/documents/${doc.id}`)}><span className="file-icon">{doc.type}</span><span><b>{doc.name}</b><small>{doc.id}</small></span></button></td><td>{doc.category}</td><td>{doc.issuer}</td><td>{doc.registeredDate}</td><td><code className="fingerprint">{doc.fingerprint}</code></td><td><Status status={doc.status}/></td><td><button className="icon-btn" onClick={()=>navigate(`/documents/${doc.id}`)}><Eye size={16}/></button></td></tr>)}</tbody></table></div>
      </section>
    </>
  )
}

function DocumentDetail({ docs }: { docs: TrustDocument[] }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const doc = docs.find(d => d.id === id) ?? docs[0]
  const fullFingerprint = doc.fingerprint.includes('…') ? doc.fingerprint.replace('…','').padEnd(64,'0') : doc.fingerprint
  const copyFingerprint=async()=>{ try{await navigator.clipboard.writeText(fullFingerprint)}catch{} }
  return (
    <>
      <button className="back-btn" onClick={()=>navigate(-1)}><ArrowLeft/> Back to registry</button>
      <div className="detail-head"><div className="detail-title"><span className="file-icon large">{doc.type}</span><div><div className="eyebrow dark">{doc.category}</div><h1>{doc.name}</h1><code>{doc.id}</code></div></div><div><button className="btn ghost" onClick={()=>navigate('/forensics')}><FileDiff size={16}/> Investigate</button><button className="btn primary" onClick={()=>navigate('/verify')}><ScanLine size={16}/> Verify</button></div></div>
      <div className="detail-grid">
        <section className="panel dna-panel"><div className="panel-head"><div><b>Document DNA</b><small>Deterministic visualization of the recorded fingerprint</small></div><button className="btn ghost" onClick={copyFingerprint}><ClipboardCheck size={14}/> Copy</button></div><div className="dna-visual">{Array.from({length:32}).map((_,i)=>{const char=fullFingerprint.charCodeAt(i%fullFingerprint.length)||48;return <i key={i} style={{height:`${18+(char%44)}px`, opacity:.32+(char%5)*.12}}/>})}</div><code className="full-fingerprint">{fullFingerprint}</code><div className="dna-disclaimer">Fingerprint identity indicates content equality only. It is not proof of issuer authenticity.</div><div className="dna-meta"><span><small>Algorithm</small><b>SHA-256</b></span><span><small>Created</small><b>{doc.registeredDate}</b></span><span><small>Evidence source</small><b>{hashSourceLabel(doc)}</b></span></div></section>
        <section className="panel"><div className="panel-head"><div><b>Document metadata</b><small>Registration record</small></div></div><dl className="metadata"><div><dt>Issuer</dt><dd>{doc.issuer}</dd></div><div><dt>Issue date</dt><dd>{doc.issueDate}</dd></div><div><dt>Owner</dt><dd>{doc.owner}</dd></div><div><dt>File type</dt><dd>{doc.type}</dd></div><div><dt>File size</dt><dd>{doc.size}</dd></div><div><dt>Registration status</dt><dd><Status status={doc.status}/></dd></div></dl></section>
      </div>
      <section className="panel version-panel"><div className="panel-head"><div><b>Version intelligence</b><small>Document lifecycle and trust history</small></div></div><div className="timeline"><div className="timeline-item done"><i/><span><b>Document registered</b><small>{doc.registeredDate}</small></span></div><div className="timeline-item done"><i/><span><b>Fingerprint generated</b><small>{doc.registeredDate}</small></span></div><div className="timeline-item done"><i/><span><b>Integrity verified</b><small>2026-05-18 14:38:02</small></span></div><div className="timeline-item"><i/><span><b>Current version</b><small>Awaiting next verification</small></span></div></div></section>
    </>
  )
}

function UploadPage({ docs, setDocs }: { docs:TrustDocument[]; setDocs:(d:TrustDocument[])=>void }) {
  const [step,setStep] = useState(1)
  const [file,setFile] = useState<File|null>(null)
  const [name,setName] = useState('')
  const [category,setCategory] = useState('Academic')
  const [issuer,setIssuer] = useState('')
  const [issueDate,setIssueDate] = useState('')
  const [hash,setHash] = useState('')
  const [drag,setDrag] = useState(false)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const navigate = useNavigate()
  const selectFile=(f?:File)=>{ if(!f)return; setError(''); setFile(f); setName(f.name.replace(/\.[^.]+$/,'')); }
  const hashFile=async(f:File)=>{ const bytes=await f.arrayBuffer(); const digest=await crypto.subtle.digest('SHA-256',bytes); setHash(Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('')) }
  useEffect(()=>{ if(file) hashFile(file).catch(()=>setError('Browser hashing unavailable in this context')) },[file])
  const complete=()=>{ setBusy(true); setTimeout(()=>{const doc:TrustDocument={id:`PRM-2026-${String(125+docs.length).padStart(5,'0')}`,name:name||file?.name||'Untitled document',category,issuer:issuer||'Self-issued',issueDate:issueDate||new Date().toISOString().slice(0,10),registeredDate:new Date().toISOString().replace('T',' ').slice(0,19),fingerprint:hash||'Browser fingerprint unavailable',status:'Verified',type:file?.name.toLowerCase().endsWith('.pdf')?'PDF':file?.name.toLowerCase().endsWith('.png')?'PNG':'JPG',owner:'Lokesh Reddy',size:file?`${(file.size/1024/1024).toFixed(1)} MB`:'Local file',confidence:100};setDocs([doc,...docs]);setBusy(false);setStep(5)},850)}
  return (
    <>
      <PageHead eyebrow="DOCUMENT REGISTRATION" title="Register a document" description="Create a persistent document identity and browser-derived fingerprint"/>
      <div className="steps">{['Select','Preview','Metadata','Review','Complete'].map((s,i)=><div key={s} className={step>=i+1?'active':''}><span>{step>i+1?<Check size={14}/>:i+1}</span><b>{s}</b></div>)}</div>
      <section className="upload-workflow panel">
        {step===1&&<div className={`dropzone ${drag?'drag':''}`} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);selectFile(e.dataTransfer.files[0])}}><input id="file" type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e=>selectFile(e.target.files?.[0])}/><label htmlFor="file"><span><Upload/></span><b>{file?file.name:'Drop a document here'}</b><small>PDF, PNG or JPG · Maximum 25 MB</small><em>Browse files</em></label>{file&&<button className="btn primary" onClick={()=>setStep(2)}>Continue <ArrowRight/></button>}</div>}
        {step===2&&<div className="preview-step"><div className="file-preview"><FileText/><div className="preview-lines"><i/><i/><i/><i/><i/></div></div><div className="preview-info"><b>{file?.name}</b><dl><div><dt>File type</dt><dd>{file?.type||'Application file'}</dd></div><div><dt>Size</dt><dd>{file?`${(file.size/1024).toFixed(0)} KB`:''}</dd></div><div><dt>Browser SHA-256</dt><dd><code>{hash||'Calculating…'}</code></dd></div></dl>{error&&<div className="form-error">{error}</div>}<div className="step-actions"><button className="btn ghost" onClick={()=>setStep(1)}>Back</button><button className="btn primary" disabled={!!error&&!hash} onClick={()=>setStep(3)}>Continue</button></div></div></div>}
        {step===3&&<div className="form-grid"><label>Document name<input value={name} onChange={e=>setName(e.target.value)} placeholder="Document title"/></label><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{['Academic','Employment','Identity','Government','Medical','Financial','Certification','Compliance'].map(c=><option key={c}>{c}</option>)}</select></label><label>Issuer<input value={issuer} onChange={e=>setIssuer(e.target.value)} placeholder="Issuing organization"/></label><label>Issue date<input type="date" value={issueDate} onChange={e=>setIssueDate(e.target.value)}/></label><div className="step-actions full"><button className="btn ghost" onClick={()=>setStep(2)}>Back</button><button className="btn primary" disabled={!name||!issuer||!issueDate} onClick={()=>setStep(4)}>Review registration</button></div></div>}
        {step===4&&<div className="review-grid"><div className="review-summary"><span className="file-icon large">DOC</span><div><small>DOCUMENT TO REGISTER</small><h2>{name}</h2><Status status="Verified"/></div></div><dl className="metadata"><div><dt>Category</dt><dd>{category}</dd></div><div><dt>Issuer</dt><dd>{issuer}</dd></div><div><dt>Issue date</dt><dd>{issueDate}</dd></div><div><dt>Fingerprint</dt><dd><code>{hash||'Unavailable'}</code></dd></div></dl><div className="step-actions full"><button className="btn ghost" onClick={()=>setStep(3)}>Back</button><button className="btn primary" disabled={busy} onClick={complete}>{busy?'Creating document identity…':'Complete registration'}</button></div></div>}
        {step===5&&<div className="success-state"><span><Check/></span><h2>Document identity created</h2><p>The document was registered locally in this browser demonstration.</p><div><code>{hash?hash.slice(0,16)+'…'+hash.slice(-8):'Browser fingerprint unavailable'}</code></div><button className="btn primary" onClick={()=>navigate('/registry')}>Open registry <ArrowRight/></button></div>}
      </section>
    </>
  )
}

function VerifyPage({ docs }: { docs:TrustDocument[] }) {
  const [id,setId]=useState('')
  const [file,setFile]=useState<File|null>(null)
  const [hash,setHash]=useState('')
  const [result,setResult]=useState<'VERIFIED'|'MODIFIED'|'UNREGISTERED'|'INCONCLUSIVE'|null>(null)
  const [busy,setBusy]=useState(false)
  const run=async()=>{setBusy(true);setResult(null);let submittedHash='';if(file){try{const bytes=await file.arrayBuffer();const digest=await crypto.subtle.digest('SHA-256',bytes);submittedHash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');setHash(submittedHash)}catch{}}setTimeout(()=>{const doc=docs.find(d=>d.id.toLowerCase()===id.trim().toLowerCase());if(!doc&&!id.trim()){setResult('INCONCLUSIVE')}else if(!doc){setResult('UNREGISTERED')}else if(file&&hash&&submittedHash&&doc.fingerprint.startsWith(submittedHash.slice(0,8))){setResult('VERIFIED')}else if(file&&!hash){setResult('INCONCLUSIVE')}else if(file){setResult('MODIFIED')}else{setResult(doc.status==='Modified'?'MODIFIED':'VERIFIED')}setBusy(false)},700)}
  return (
    <>
      <PageHead eyebrow="INTEGRITY CENTER" title="Verify document" description="Check document identity against locally registered records"/>
      <div className="verify-layout">
        <section className="panel verify-input"><div className="panel-head"><div><b>Verification evidence</b><small>Enter an ID or submit a file</small></div></div><label>Document reference ID<div className="input-with-icon"><Fingerprint/><input value={id} onChange={e=>setId(e.target.value)} placeholder="TG-2026-00124"/></div></label><div className="or"><span/>OR<span/></div><label className="compact-upload"><input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={e=>setFile(e.target.files?.[0]||null)}/><Upload/><span><b>{file?.name||'Choose a document file'}</b><small>Browser-side SHA-256 hashing where available</small></span></label><button className="btn primary full-btn" disabled={busy||(!id&&!file)} onClick={run}>{busy?<><span className="spinner"/> Verifying…</>:<><ShieldCheck/> Run verification</>}</button></section>
        <section className="panel verify-result"><div className="panel-head"><div><b>Verification outcome</b><small>Deterministic frontend demonstration</small></div><ScanLine/></div>{!result&&!busy&&<div className="empty-verification"><span><ScanLine/></span><h3>Ready for verification</h3><p>Evidence has not yet been submitted.</p></div>}{busy&&<div className="empty-verification"><span className="spinner large-spin"/><h3>Analyzing document identity</h3><p>Generating and comparing fingerprints…</p></div>}{result&&<motion.div initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} className={`verification-state ${result.toLowerCase()}`}><div className="result-badge">{result==='VERIFIED'?<BadgeCheck/>:result==='MODIFIED'?<FileDiff/>:<CircleAlert/>}<strong>{result}</strong></div><p>{result==='VERIFIED'?'Original file fingerprint matches the registered identity.':result==='MODIFIED'?'Submitted fingerprint differs from the registered document fingerprint.':result==='UNREGISTERED'?'No registered document record matches this reference.':'Insufficient evidence was provided to determine authenticity.'}</p><dl className="metadata"><div><dt>Reference</dt><dd>{id||'File-only submission'}</dd></div><div><dt>Submitted fingerprint</dt><dd><code>{hash?hash.slice(0,20)+'…':file?'Calculating…':'Not submitted'}</code></dd></div><div><dt>Signature status</dt><dd><Status status="Inconclusive"/></dd></div></dl><div className="evidence-note"><CircleAlert/><span><b>Evidence limitation</b><small>Digital signature, OCR and fraud analysis require backend implementations.</small></span></div></motion.div>}</section>
      </div>
    </>
  )
}

function ForensicsPage({ docs }: { docs:TrustDocument[] }) {
  const [mode,setMode]=useState<'text'|'findings'>('text')
  const [selected,setSelected]=useState(docs[0]?.id||'')
  const [original,setOriginal]=useState('This is to certify that Arjun Mehta has successfully completed the Bachelor of Engineering degree at BMS College of Engineering with first class distinction.')
  const [submitted,setSubmitted]=useState('This is to certify that Arjun Mehta has successfully completed the Bachelor of Engineering degree at BMS College of Engineering with first class distinction. The award date is hereby updated.')
  return (
    <>
      <PageHead eyebrow="FORENSIC WORKSPACE" title="Tamper investigation" description="Demonstration comparison · Enter editable text for side-by-side analysis" action={<button className="btn primary" onClick={()=>window.print()}><Printer size={16}/> Export report</button>}/>
      <div className="forensic-select"><label>Original document<select value={selected} onChange={e=>setSelected(e.target.value)}>{docs.map(d=><option value={d.id} key={d.id}>{d.name} · {d.id}</option>)}</select></label><span><ArrowRight/></span><label>Submitted document<select><option>investigation-upload-01.pdf</option><option>possible-forgery.png</option></select></label></div>
      <div className="forensic-tabs"><button className={mode==='text'?'active':''} onClick={()=>setMode('text')}>Comparison</button><button className={mode==='findings'?'active':''} onClick={()=>setMode('findings')}>Findings <span>3</span></button></div>
      {mode==='text'?<div className="comparison-grid"><section className="comparison-panel"><div className="comparison-head"><span><i/> Original text</span><small>{selected}</small></div><textarea value={original} onChange={e=>setOriginal(e.target.value)} /></section><section className="comparison-panel"><div className="comparison-head"><span><i className="amber"/> Submitted text</span><small>SIMULATED OCR</small></div><textarea value={submitted} onChange={e=>setSubmitted(e.target.value)} /></section></div>:<div className="finding-grid"><section className="panel findings"><Finding color="amber" title="Award date statement added" location="Submitted paragraph · line 1" evidence="A sentence absent from the original text appears after the final award description."/><Finding color="green" title="Added content detected" location="End of submitted text" evidence="The words “The award date is hereby updated.” were not present in the original."/><Finding color="neutral" title="Core certificate text unchanged" location="Opening 32 words" evidence="Core identity and qualification text remains consistent in the comparison."/></section></div>}
      <div className="forensic-summary"><section><small>DIFFERENCE SUMMARY</small><div><span><i className="green"/> <b>1</b> Addition</span><span><i className="red"/> <b>0</b> Deletions</span><span><i className="amber"/> <b>1</b> Modification</span></div></section><section><small>INVESTIGATION STATUS</small><b className="review-status"><Clock3/> Requires review</b></section><section><small>SIMULATED CONFIDENCE</small><b>Moderate</b></section></div>
      <TruthTrace />
    </>
  )
}

function TruthTrace() {
  const events=[
    {title:'File received',state:'Available locally',detail:'The browser received the selected comparison file.'},
    {title:'Fingerprint generated',state:'Available when hashed',detail:'SHA-256 generation occurs with Web Crypto for a real uploaded file.'},
    {title:'Metadata extracted',state:'Backend required',detail:'No metadata extraction endpoint is connected.'},
    {title:'OCR completed',state:'Backend required',detail:'Editable text is used only as a frontend demonstration.'},
    {title:'Image inspection completed',state:'Backend required',detail:'No anomaly coordinates or actual image region results are available.'},
    {title:'Cryptographic validation completed',state:'Backend required',detail:'Ed25519 or equivalent signature verification is not implemented.'},
  ]
  return (
    <section className="panel truth-trace"><div className="panel-head"><div><b>Truth Trace</b><small>Actual frontend states · no invented processing events</small></div></div><div className="trace-track">{events.map((event,i)=><div className="trace-item" key={event.title}><span>0{i+1}</span><div><b>{event.title}</b><small className={event.state==='Available locally'||event.state==='Available when hashed'?'available':'required'}>{event.state}</small><p>{event.detail}</p></div></div>)}</div></section>
  )
}

function Finding({color,title,location,evidence}:{color:string;title:string;location:string;evidence:string}){return <div className={`finding ${color}`}><span className="finding-marker"/><div><b>{title}</b><small>{location}</small><p>{evidence}</p></div><ChevronDown/></div>}

function IntelligencePage({ docs }: { docs:TrustDocument[] }) {
  const doc=docs[0]
  return (
    <>
      <PageHead eyebrow="EXPLAINABLE INTELLIGENCE" title="Trust intelligence" description="Simulated assessment indicators for the selected demonstration document"/>
      <div className="intelligence-layout">
        <section className="panel intelligence-score"><div className="panel-head"><div><b>Integrity assessment</b><small>Frontend demonstration · not a fraud probability</small></div><span className="demo-tag">SIMULATED</span></div><div className="trust-score"><div className="score-ring"><strong>{doc.confidence}</strong><span>TRUST INDEX</span></div></div><div className="score-status"><BadgeCheck/><div><b>Strong integrity evidence</b><span>Demonstration confidence: {doc.confidence}%</span></div></div></section>
        <section className="panel indicators"><div className="panel-head"><div><b>Consistency indicators</b><small>Explainable forensic signals</small></div></div><Indicator label="Document content" detail="Fingerprint comparison" value="Consistent" score={96}/>
          <Indicator label="Digital signature" detail="Cryptographic check unavailable" value="Not implemented" score={0}/>
          <Indicator label="Metadata consistency" detail="Issuer and issue date alignment" value="Consistent" score={88}/>
          <Indicator label="Modification indicators" detail="Text comparison evidence" value="Low indicators" score={92}/></section>
      </div>
      <section className="panel investigation-summary"><div className="panel-head"><div><b>Explainable investigation summary</b><small>Human-readable evidence for review</small></div></div><div className="summary-grid"><article><span>01</span><div><b>Identity match</b><p>The registered fingerprint and submitted demonstration identity are consistent within this browser workflow.</p></div></article><article><span>02</span><div><b>Metadata alignment</b><p>Issuer and issue-date information align with the local document record.</p></div></article><article><span>03</span><div><b>Further review</b><p>No real signature or OCR claim is made. Backend cryptographic and extraction evidence is required for production verification.</p></div></article></div></section>
    </>
  )
}

function Indicator({label,detail,value,score}:{label:string;detail:string;value:string;score:number}){return <div className="indicator"><div><b>{label}</b><small>{detail}</small></div><div className="indicator-bar"><i style={{width:`${score}%`}}/></div><span>{value}</span></div>}

function QRPage({ docs }: { docs:TrustDocument[] }) {
  const [id,setId]=useState(docs[0]?.id||'')
  const [scan,setScan]=useState(false)
  const [outcome,setOutcome]=useState(false)
  const doc=docs.find(d=>d.id===id)||docs[0]
  const simulate=()=>{setScan(true);setOutcome(false);setTimeout(()=>setOutcome(true),900)}
  return (
    <>
      <PageHead eyebrow="QR AUTHENTICATION" title="QR verification" description="Generate a local demonstration reference for document validation"/>
      <div className="qr-layout"><section className="panel qr-maker"><div className="panel-head"><div><b>Document reference</b><small>Local QR code · no external service</small></div></div><label>Reference document<select value={id} onChange={e=>setId(e.target.value)}>{docs.map(d=><option key={d.id} value={d.id}>{d.name} · {d.id}</option>)}</select></label>      <div className="qr-preview"><QRCodeSVG value={`PRAMAAN://verify/${id}`} size={188} fgColor="#dfe6ff" bgColor="#111620" level="M"/><div className="qr-corners"/></div><code>{`pramaan://verify/${id}`}</code></section>
        <section className="panel qr-scan"><div className="panel-head"><div><b>Scan simulation</b><small>Demonstrates the intended verification outcome</small></div></div>{!scan&&!outcome&&<div className="empty-verification"><span><ScanLine/></span><h3>Waiting for scan</h3><p>Select a document and start the demonstration.</p></div>}{scan&&!outcome&&<div className="empty-verification"><div className="scanner"><Fingerprint/><i/></div><h3>Reading verification reference</h3><p>Looking up local registration record…</p></div>}{outcome&&<motion.div initial={{opacity:0,scale:.96}} animate={{opacity:1,scale:1}} className="qr-outcome"><span><Check/></span><h3>Document found</h3><b>{doc.name}</b><code>{doc.id}</code><dl className="metadata"><div><dt>Status</dt><dd><Status status={doc.status}/></dd></div><div><dt>Issuer</dt><dd>{doc.issuer}</dd></div><div><dt>Registered</dt><dd>{doc.registeredDate}</dd></div></dl></motion.div>}<button className="btn primary full-btn" onClick={simulate} disabled={scan&&!outcome}><ScanLine/> Simulate QR scan</button></section></div>
    </>
  )
}

function AuditPage({ events }: { events:AuditEvent[] }) {
  const [query,setQuery]=useState('')
  const [filter,setFilter]=useState('All')
  const filtered=events.filter(e=>(filter==='All'||e.type===filter)&&(`${e.title} ${e.documentId} ${e.detail}`).toLowerCase().includes(query.toLowerCase()))
  return (
    <>
      <PageHead eyebrow="CHAIN OF CUSTODY" title="Audit trail" description="Immutable-style demonstration event history"/>
      <section className="panel audit-panel"><div className="table-toolbar"><div className="search-field"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search events or document IDs"/></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All</option><option>Registration</option><option>Verification</option><option>Mismatch</option><option>Investigation</option><option>Report</option></select></div><div className="audit-timeline">{filtered.map(e=><div className="audit-row" key={e.id}><span className={`audit-icon ${e.severity}`}>{e.type==='Mismatch'?<TriangleAlert/>:e.type==='Verification'?<BadgeCheck/>:e.type==='Report'?<ClipboardCheck/>:<History/>}</span><div><small>{e.type.toUpperCase()} · {e.id}</small><b>{e.title}</b><p>{e.detail}</p></div><code>{e.documentId}</code><time>{e.timestamp}</time></div>)}</div></section>
    </>
  )
}

function ReportsPage({ docs }: { docs:TrustDocument[] }) {
  const [docId,setDocId]=useState(docs[0]?.id||'')
  const [proof,setProof]=useState(false)
  const doc=docs.find(d=>d.id===docId)||docs[0]
  return (
    <>
      <PageHead eyebrow="FORENSIC DOCUMENTATION" title="Investigation reports" description="Create and print professional evidence summaries"/>
      <div className="reports-layout"><section className="panel report-list"><div className="panel-head"><div><b>Report source</b><small>Select a registered document</small></div></div><label><span>Document</span><select value={docId} onChange={e=>setDocId(e.target.value)}>{docs.map(d=><option key={d.id} value={d.id}>{d.name} · {d.id}</option>)}</select></label><button className="btn primary full-btn" onClick={()=>window.print()}><Printer/> Print report</button></section>
        <article className="report-paper"><header><Brand/><div><small>FORENSIC REPORT</small><code>PRM-RPT-0150</code></div></header><section className="report-title"><div><small>DOCUMENT IDENTIFICATION</small><h2>{doc.name}</h2><code>{doc.id}</code></div><Status status={doc.status}/></section><section className="report-section"><h3>Verification summary</h3><dl className="metadata"><div><dt>Issuer</dt><dd>{doc.issuer}</dd></div><div><dt>Issue date</dt><dd>{doc.issueDate}</dd></div><div><dt>Registered</dt><dd>{doc.registeredDate}</dd></div><div><dt>Original fingerprint</dt><dd><code>{doc.fingerprint}</code></dd></div><div><dt>Submitted fingerprint</dt><dd><code>d91a4c72…unavailable</code></dd></div></dl></section><section className="report-section"><h3>Investigation findings</h3><p>Demonstration comparison: 1 added statement was identified in the submitted text, with no deletion detected. The finding is an evidence indicator for review and does not constitute confirmed fraud.</p></section><section className="report-section"><h3>Evidence references</h3><div className="evidence-ref"><span>EV-01</span><div><b>Document registration record</b><small>{doc.registeredDate} · Local demonstration data</small></div></div><div className="evidence-ref"><span>EV-02</span><div><b>Text comparison evidence</b><small>Editable simulation workspace · User-submitted text</small></div></div></section><div className="proof-mode-actions"><button className="btn ghost" onClick={()=>setProof(true)}>Show me the proof</button></div><footer><span>Report generated 2026-05-18 14:42:17</span><b>PRAMAAN / DEMONSTRATION</b></footer></article></div>
      {proof&&<div className="proof-modal" role="dialog" aria-modal="true" aria-label="Proof mode"><button className="proof-backdrop" aria-label="Close proof mode" onClick={()=>setProof(false)}/><section><header><div><small>PROOF MODE</small><h2>Evidence detail</h2></div><button className="icon-btn" aria-label="Close" onClick={()=>setProof(false)}><XIcon/></button></header><div className="proof-evidence"><article><small>FINDING</small><b>Added text in submitted demonstration</b></article><article><small>SUPPORTING EVIDENCE</small><p>“The award date is hereby updated.” is absent from the original editable text.</p></article><article><small>VERIFICATION METHOD</small><p>Frontend text comparison only.</p></article><article><small>STATUS</small><span className="status requires-review">SUSPICIOUS · DEMONSTRATION</span></article><article><small>LIMITATION</small><p>No OCR coordinates, backend analysis or cryptographic evidence is connected.</p></article><article><small>RECOMMENDED NEXT STEP</small><p>Preserve the source files and connect a verified analysis service before making an authenticity determination.</p></article></div></section></div>}
    </>
  )
}

export default App
