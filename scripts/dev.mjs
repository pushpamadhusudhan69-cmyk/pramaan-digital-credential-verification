import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const children = []
let stopping = false

async function isPramaanFrontendRunning() {
  try {
    const response = await fetch('http://127.0.0.1:5173', { signal: AbortSignal.timeout(1500) })
    return response.ok && (await response.text()).toLowerCase().includes('<title>pramaan')
  } catch {
    return false
  }
}

async function isPramaanApiRunning() {
  try {
    const response = await fetch('http://127.0.0.1:8787/api/health', { signal: AbortSignal.timeout(1500) })
    if (!response.ok) return false
    const body = await response.json()
    return body.service === 'pramaan-local-network'
  } catch {
    return false
  }
}

function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.exitCode === null && child.signalCode === null) child.kill()
  }
  process.exitCode = code
}

function start(args, label) {
  const child = spawn(process.execPath, args, { cwd: root, stdio: 'inherit' })
  children.push(child)
  child.on('error', (error) => {
    console.error(`[pramaan-dev] Failed to start ${label}: ${error.message}`)
    stop(1)
  })
  child.on('exit', (code) => {
    if (!stopping) stop(code || 0)
  })
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

const [frontendRunning, apiRunning] = await Promise.all([
  isPramaanFrontendRunning(),
  isPramaanApiRunning(),
])

if (frontendRunning) console.log('[pramaan-dev] Reusing Vite at http://localhost:5173')
else start([path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')], 'Vite')

if (apiRunning) console.log('[pramaan-dev] Reusing the PRAMAAN API at http://127.0.0.1:8787')
else start([path.join(root, 'server', 'index.mjs')], 'API')

if (children.length === 0) console.log('[pramaan-dev] PRAMAAN frontend and API are already running')

