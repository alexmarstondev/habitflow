/**
 * ZENTRA desktop shell (Windows-first, works on macOS/Linux too).
 *
 * What it does:
 *  1. Starts the bundled backend (backend-dist/zentra-backend.exe — a
 *     PyInstaller build of the FastAPI app) against a persistent data folder
 *     in userData, and waits for its health check, so users never install
 *     Python. Set ZENTRA_API_BASE to point at an external backend instead
 *     (dev/QA), which skips the spawn entirely.
 *  2. Serves the built web app (frontend/dist) from 127.0.0.1 on an ephemeral
 *     port — the exact same bundle the web app ships, no second UI codebase.
 *  3. Proxies every /api request to that backend — the desktop equivalent of
 *     tools/serve_local.py, so no CORS setup is needed.
 *  4. Opens the app in a normal BrowserWindow (min 1000x680, 1280x800 default).
 *
 * Security: loopback-only server and loopback-only backend, contextIsolation
 * on, sandbox on, no node integration in the page, single-instance lock.
 */
'use strict'

const { app, BrowserWindow, dialog, ipcMain, shell, Tray, Menu, globalShortcut, nativeImage } = require('electron')
const { autoUpdater } = require('electron-updater')
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')

// Externally managed backend (dev/QA); otherwise we run the bundled one.
const EXTERNAL_API = process.env.ZENTRA_API_BASE ? process.env.ZENTRA_API_BASE.replace(/\/+$/, '') : null
let apiBase = EXTERNAL_API || 'http://127.0.0.1:8000'
// Packaged builds ship their own copy (copied by copy-dist.js before
// electron-builder runs — builder cannot reach ../ paths); dev runs use the
// real build output next to the desktop folder.
const PACKAGED_DIST = path.join(__dirname, 'dist')
const DIST_DIR = fs.existsSync(PACKAGED_DIST)
  ? PACKAGED_DIST
  : path.resolve(__dirname, '..', 'frontend', 'dist')
const OVERLAY_HASH = '#overlay'

/* ------------------------------------------------------------------
   Desktop log file. Packaged Electron writes nothing to stdout, so without
   this a startup failure is invisible — and alpha users need a file they
   can attach to a bug report.
   ------------------------------------------------------------------ */
const LOG_DIR = (() => {
  try {
    return path.join(app.getPath('userData'), 'logs')
  } catch {
    return path.join(process.cwd(), 'zentra-logs')
  }
})()
const LOG_FILE = path.join(LOG_DIR, 'zentra-desktop.log')

function fileLog(level, text) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    const line = `[${new Date().toISOString()}] [${level}] ${text}`
    // Keep the file bounded so a crash loop cannot fill the disk.
    const stat = fs.existsSync(LOG_FILE) ? fs.statSync(LOG_FILE) : null
    if (stat && stat.size > 1024 * 1024) fs.rmSync(LOG_FILE, { force: true })
    fs.appendFileSync(LOG_FILE, line + '\n')
  } catch { /* logging must never break the app */ }
}

const _consoleLog = console.log.bind(console)
const _consoleError = console.error.bind(console)
console.log = (...args) => { _consoleLog(...args); fileLog('INFO', args.map(String).join(' ')) }
console.error = (...args) => { _consoleError(...args); fileLog('ERROR', args.map(String).join(' ')) }
process.on('uncaughtException', (err) => {
  fileLog('FATAL', `uncaughtException: ${err && err.stack ? err.stack : err}`)
})
process.on('unhandledRejection', (reason) => {
  fileLog('FATAL', `unhandledRejection: ${reason && reason.stack ? reason.stack : reason}`)
})

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

function sendFile(res, filePath) {
  fs.readFile(filePath, (err, body) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('static read failed')
      return
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    res.end(body)
  })
}

/** Proxy /api/* to the backend, streaming the response straight through. */
function proxyApi(req, res) {
  const target = new URL(req.url, apiBase)
  const upstream = http.request(
    target,
    {
      method: req.method,
      headers: { ...req.headers, host: target.host },
    },
    (up) => {
      res.writeHead(up.statusCode || 502, up.headers)
      up.pipe(res)
    },
  )
  upstream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    }
    res.end(JSON.stringify({
      detail: `backend unreachable at ${apiBase} — the local service may be restarting`,
    }))
  })
  req.pipe(upstream)
}

function createServer() {
  return http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0]
    if (url === '/api' || url.startsWith('/api/')) {
      proxyApi(req, res)
      return
    }
    const rel = decodeURIComponent(url === '/' ? '/index.html' : url)
    const resolved = path.resolve(DIST_DIR, '.' + rel)
    // Path traversal guard: stay inside dist.
    if (!resolved.startsWith(DIST_DIR)) {
      res.writeHead(403).end('forbidden')
      return
    }
    fs.stat(resolved, (err, stat) => {
      if (!err && stat.isFile()) {
        sendFile(res, resolved)
        return
      }
      // SPA fallback: unknown extension-less routes get the app shell.
      if (!path.extname(resolved)) {
        sendFile(res, path.join(DIST_DIR, 'index.html'))
        return
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('not found')
    })
  })
}

/* ------------------------------------------------------------------
   Bundled backend lifecycle.

   Packaged builds ship the FastAPI app as backend/zentra-backend.exe
   (PyInstaller one-file, extraResources in package.json). We spawn it
   against a persistent data folder in userData, wait for /api/health,
   and restart it if it dies — so the whole product runs offline with no
   Python install. ZENTRA_API_BASE skips all of this (external backend).
   ------------------------------------------------------------------ */
const net = require('node:net')
const { spawnSync } = require('node:child_process')

let backendProcess = null
let backendStopping = false
let backendRetries = 0

/**
 * If Electron was force-killed (or crashed), the bundled backend can survive
 * as an orphan and write to the same data file as the next instance — that is
 * a real lost-update risk. The inner one-file PID is not the PID we spawned,
 * so we reap by executable name; the single-instance lock guarantees any
 * zentra-backend.exe belongs to us, and the image name never matches a
 * developer's `uvicorn` process.
 */
function reapOrphanBackend() {
  if (process.platform !== 'win32') return
  const found = spawnSync('tasklist', ['/FI', 'IMAGENAME eq zentra-backend.exe', '/FO', 'CSV', '/NH'], {
    windowsHide: true,
    encoding: 'utf8',
  })
  if (found.status !== 0 || !found.stdout.includes('zentra-backend.exe')) return
  console.log('[zentra-desktop] reaping orphaned backend process(es)')
  spawnSync('taskkill', ['/IM', 'zentra-backend.exe', '/F'], { windowsHide: true })
}

function bundledBackendPath() {
  // Packaged: extraResources maps desktop/backend-dist -> resources/backend.
  // Dev: desktop/backend-dist (the raw PyInstaller output).
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'backend', process.platform === 'win32' ? 'zentra-backend.exe' : 'zentra-backend')
  }
  return path.join(__dirname, 'backend-dist', process.platform === 'win32' ? 'zentra-backend.exe' : 'zentra-backend')
}

/** Ask the OS for a free loopback port, then release it for the backend. */
function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.unref()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })
}

function backendHealth(port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/health', timeout: timeoutMs }, (res) => {
      res.resume()
      resolve(res.statusCode === 200)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => { req.destroy(); resolve(false) })
  })
}

async function waitForBackend(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await backendHealth(port)) return true
    if (backendProcess && backendProcess.exitCode !== null) return false
    await new Promise((r) => setTimeout(r, 400))
  }
  return false
}

/**
 * Start the bundled backend. Resolves with the port on success; rejects with
 * a user-readable message (including backend stderr) on failure.
 */
async function startBackend() {
  const exe = bundledBackendPath()
  if (!fs.existsSync(exe)) {
    throw new Error(`backend executable missing: ${exe}`)
  }
  backendStopping = false
  const port = await getFreePort()
  const dataDir = path.join(app.getPath('userData'), 'data')
  fs.mkdirSync(dataDir, { recursive: true })
  reapOrphanBackend()

  const env = {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    HABITFLOW_DATA_DIR: dataDir,
    // Keep the log out of the data dir — the store treats a non-empty data
    // directory as a safety violation. userData/logs survives restarts.
    HABITFLOW_LOG_FILE: path.join(app.getPath('userData'), 'logs', 'zentra.log'),
    // No bot token in the desktop bundle; Telegram polling stays off.
    BOT_TOKEN: '',
    PYTHONUTF8: '1',
  }
  const logs = []
  const remember = (chunk) => {
    const text = String(chunk)
    logs.push(text)
    if (logs.length > 60) logs.shift()
    process.stdout.write(`[zentra-backend] ${text}`)
  }

  console.log(`[zentra-desktop] starting backend ${exe} on 127.0.0.1:${port} (data: ${dataDir})`)
  backendProcess = spawn(exe, [], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  backendProcess.stdout.on('data', remember)
  backendProcess.stderr.on('data', remember)
  try {
    fs.writeFileSync(
      path.join(app.getPath('userData'), 'zentra-backend.pid'),
      JSON.stringify({ pid: backendProcess.pid, port, startedAt: new Date().toISOString() }),
    )
  } catch (err) {
    console.error('[zentra-desktop] could not record backend pid:', err.message)
  }

  backendProcess.on('error', (err) => {
    console.error('[zentra-desktop] backend spawn failed:', err.message)
  })
  backendProcess.on('exit', (code, signal) => {
    const wasStopping = backendStopping
    backendProcess = null
    if (wasStopping) return
    console.error(`[zentra-desktop] backend exited unexpectedly (code=${code} signal=${signal})`)
    if (backendRetries < 3) {
      backendRetries += 1
      const delay = 500 * backendRetries
      console.log(`[zentra-desktop] restarting backend (attempt ${backendRetries}/3) in ${delay}ms`)
      setTimeout(() => {
        if (backendStopping) return
        startBackend().catch((err) => reportBackendFailure(err))
      }, delay)
    } else {
      reportBackendFailure(new Error(
        `backend kept crashing (last exit code ${code})\n\n${logs.slice(-20).join('')}`,
      ))
    }
  })

  const healthy = await waitForBackend(port, 45000)
  if (!healthy) {
    const detail = logs.slice(-20).join('')
    stopBackend()
    throw new Error(`backend did not become healthy on 127.0.0.1:${port}\n\n${detail}`)
  }

  apiBase = `http://127.0.0.1:${port}`
  backendRetries = 0
  console.log(`[zentra-desktop] backend healthy at ${apiBase}`)
  return apiBase
}

/** Last-resort, user-visible failure path — never swallowed. */
function reportBackendFailure(err) {
  console.error('[zentra-desktop] backend failure:', err.message)
  if (app.isQuittingDialogShown) return
  app.isQuittingDialogShown = true
  void dialog.showMessageBox({
    type: 'error',
    title: 'Zentra — خطای سرویس محلی',
    message: 'سرویس محلی زنترا راه‌اندازی نشد.',
    detail: String(err.message || err).slice(0, 3000),
    buttons: ['خروج', 'تلاش دوباره'],
    defaultId: 1,
    cancelId: 0,
  }).then((result) => {
    app.isQuittingDialogShown = false
    if (result.response === 1) {
      backendRetries = 0
      startBackend().catch((e) => reportBackendFailure(e))
    } else {
      app.quit()
    }
  })
}

/**
 * Kill a spawned process and its children. On Windows, PyInstaller one-file
 * apps run as bootloader -> inner interpreter: killing only the parent leaves
 * the real backend orphaned and writing to the data file, so we must take
 * down the whole tree.
 */
function killProcessTree(pid) {
  if (!pid) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true })
    return
  }
  try { process.kill(pid) } catch { /* already gone */ }
}

function stopBackend() {
  backendStopping = true
  if (backendProcess && backendProcess.exitCode === null) {
    try {
      killProcessTree(backendProcess.pid)
    } catch (err) {
      console.error('[zentra-desktop] backend kill failed:', err.message)
    }
  }
  backendProcess = null
  try {
    fs.rmSync(path.join(app.getPath('userData'), 'zentra-backend.pid'), { force: true })
  } catch { /* nothing recorded */ }
}

let mainWindow = null
let overlayWindow = null
let tray = null
let appQuitting = false

/* ------------------------------------------------------------------
   Opening screen (Discord-style): a frameless branded splash that
   paints instantly while the real window boots, then hands over.
   ------------------------------------------------------------------ */
const SPLASH_HTML = `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>
  html,body{margin:0;height:100%}
  body{display:grid;place-content:center;gap:14px;text-align:center;
    background:radial-gradient(ellipse at 50% 0%,#1b1216 0%,#0a0a0c 70%);
    color:#f5f5f5;font:600 13px/1.6 system-ui,"Segoe UI",sans-serif;user-select:none}
  b{font-size:30px;font-weight:800;letter-spacing:7px}
  i{display:block;width:8px;height:8px;margin:2px auto 0;border-radius:50%;background:#e05a4f}
  .bar{width:190px;height:4px;border-radius:4px;background:#1a1a20;overflow:hidden}
  .bar span{display:block;height:100%;width:40%;border-radius:4px;
    background:linear-gradient(90deg,#c2413a,#e05a4f);animation:run 1.1s ease-in-out infinite}
  @keyframes run{0%{transform:translateX(-110%)}100%{transform:translateX(260%)}}
  small{color:#8a8a93;font-size:11px;letter-spacing:1px}
</style></head><body>
  <i></i><b>ZENTRA</b><div class="bar"><span></span></div>
  <small>در حال آماده‌سازی…</small>
</body></html>`

function createSplash() {
  const splash = new BrowserWindow({
    width: 420,
    height: 240,
    frame: false,
    resizable: false,
    movable: false,
    show: false,
    center: true,
    backgroundColor: '#0a0a0c',
    webPreferences: { sandbox: true },
  })
  splash.once('ready-to-show', () => splash.show())
  void splash.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(SPLASH_HTML))
  return splash
}

/* Window size/position memory — the small thing users notice missing. */
const WINDOW_STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json')
function loadWindowState() {
  try {
    const state = JSON.parse(fs.readFileSync(WINDOW_STATE_FILE(), 'utf8'))
    if (Number.isFinite(state.width) && Number.isFinite(state.height)) return state
  } catch { /* first run or unreadable — defaults below */ }
  return { width: 1280, height: 800, x: undefined, y: undefined }
}
function saveWindowState(win) {
  try {
    if (!win || win.isDestroyed() || win.isMinimized() || !win.isVisible()) return
    const b = win.getBounds()
    fs.writeFileSync(WINDOW_STATE_FILE(), JSON.stringify({ width: b.width, height: b.height, x: b.x, y: b.y }))
  } catch { /* never let bookkeeping break shutdown */ }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isVisible()) mainWindow.focus()
  else mainWindow.show()
}

/* ------------------------------------------------------------------
   Tray: the app lives there when the window is closed. Radio
   transport is wired straight to the shell player over IPC.
   ------------------------------------------------------------------ */
function createTray() {
  const icon = nativeImage.createFromPath(path.join(DIST_DIR, 'logo-512.png'))
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon)
  tray.setToolTip('Zentra')
  const send = (command) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('zentra:radio-command', command)
    }
  }
  const menu = Menu.buildFromTemplate([
    { label: 'باز کردن Zentra', click: showMainWindow },
    { type: 'separator' },
    { label: 'پخش / توقف رادیو', click: () => send({ type: 'toggle' }) },
    { label: 'ایستگاه بعدی', click: () => send({ type: 'next' }) },
    { type: 'separator' },
    { label: 'خروج کامل', click: () => { appQuitting = true; app.quit() } },
  ])
  tray.setContextMenu(menu)
  tray.on('double-click', showMainWindow)
}

/* ------------------------------------------------------------------
   Auto-update: packaged builds check the GitHub-releases feed (the
   `publish` config in package.json → app-update.yml) a few seconds after
   start, download in the background, and ask before installing. An
   unpublished feed, no network, or a down release host must never block
   startup — every failure is logged and swallowed.
   ------------------------------------------------------------------ */
function setupAutoUpdate() {
  if (!app.isPackaged) return
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('error', (err) => {
    console.error(`[zentra-desktop] update check failed: ${err && err.message ? err.message : err}`)
  })
  autoUpdater.on('update-downloaded', (info) => {
    console.log(`[zentra-desktop] update ${info.version} downloaded`)
    if (!mainWindow || mainWindow.isDestroyed()) return
    dialog
      .showMessageBox(mainWindow, {
        type: 'info',
        buttons: ['نصب و راه‌اندازی', 'فعلاً نه'],
        defaultId: 0,
        cancelId: 1,
        title: 'به‌روزرسانی Zentra',
        message: `نسخهٔ ${info.version} دانلود شد`,
        detail: 'برای نصب، برنامه بسته و دوباره راه‌اندازی می‌شود. اگر الان نصب نکنی، موقع خروج نصب خواهد شد.',
      })
      .then(({ response }) => {
        if (response !== 0) return
        appQuitting = true
        autoUpdater.quitAndInstall()
      })
      .catch((err) => console.error(`[zentra-desktop] update dialog failed: ${err.message}`))
  })
  // Fire-and-forget, delayed so it never races the splash/backend boot.
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => { /* already logged via 'error' */ })
  }, 8000)
}

/**
 * Optional QA hook: ZENTRA_CAPTURE=<png path> saves a screenshot of each
 * window shortly after it finishes loading, so the desktop build can be
 * verified without a human staring at it. Never set in normal use.
 */
function captureOnLoad(win, file) {
  if (!file) return
  win.webContents.on('did-finish-load', () => {
    const timer = setTimeout(async () => {
      try {
        if (win.isDestroyed()) return
        const image = await win.webContents.capturePage()
        fs.writeFileSync(file, image.toPNG())
        console.log(`[zentra-desktop] captured ${file}`)
      } catch (err) {
        console.error('[zentra-desktop] capture failed:', err.message)
      }
    }, 2500)
    win.once('closed', () => clearTimeout(timer))
  })
}

function createMainWindow(baseURL, splash) {
  const state = loadWindowState()
  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    backgroundColor: '#0a0a0c',
    title: 'Zentra',
    // Windows-first: drop the native titlebar but keep the OS-drawn caption
    // buttons (min/max/close, snap layouts) in the top-right corner. The
    // renderer reserves that strip and repaints it on theme changes through
    // zentra:caption-style. Other platforms keep their normal frame.
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden',
          titleBarOverlay: { color: '#0b0b0d', symbolColor: '#d8d8de', height: 32 },
        }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })
  mainWindow.once('ready-to-show', () => {
    if (splash && !splash.isDestroyed()) splash.close()
    if (mainWindow) mainWindow.show()
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // External links (docs, SomaFM pages…) open in the default browser.
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.on('close', (event) => {
    // Closing the window hides it to the tray instead of quitting —
    // the radio keeps its state, exactly like a music app.
    if (!appQuitting && process.platform !== 'darwin') {
      event.preventDefault()
      saveWindowState(mainWindow)
      mainWindow.hide()
    }
  })
  mainWindow.on('closed', () => { mainWindow = null })
  captureOnLoad(mainWindow, process.env.ZENTRA_CAPTURE)
  void mainWindow.loadURL(baseURL)
}

/**
 * The overlay: a small always-on-top companion window (Discord-overlay style)
 * that mirrors the radio player. It loads the same bundle at #overlay and
 * talks to the main window over IPC (relay below), so it stays in sync.
 */
function createOverlayWindow(baseURL) {
  overlayWindow = new BrowserWindow({
    width: 360,
    height: 132,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    frame: false,
    transparent: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  })
  overlayWindow.setAlwaysOnTop(true, 'floating')
  overlayWindow.once('ready-to-show', () => {
    if (!overlayWindow) return
    const area = screenWorkArea()
    overlayWindow.setPosition(
      Math.round(area.x + area.width - overlayWindow.getBounds().width - 20),
      Math.round(area.y + area.height - overlayWindow.getBounds().height - 20),
    )
    overlayWindow.show()
  })
  overlayWindow.on('closed', () => { overlayWindow = null })
  captureOnLoad(overlayWindow, process.env.ZENTRA_CAPTURE_OVERLAY)
  void overlayWindow.loadURL(baseURL + OVERLAY_HASH)

  // ZENTRA_OVERLAY=1 (dev/QA): push one realistic state through the REAL
  // channel from the main window's renderer, so the whole pipe — renderer
  // ipcRenderer.send -> main relay -> overlay preload -> card UI — is
  // exercised end to end and can be screenshotted.
  if (process.env.ZENTRA_OVERLAY && mainWindow) {
    const probe = {
      stationId: 'groovesalad',
      playing: true,
      loading: false,
      track: { title: 'Lava', artist: 'Puff Dragon', album: 'Sazanami' },
    }
    overlayWindow.webContents.on('did-finish-load', () => {
      const timer = setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return
        void mainWindow.webContents
          .executeJavaScript(`window.zentraDesktop?.pushRadioState(${JSON.stringify(probe)})`)
          .catch((err) => console.error('[zentra-desktop] probe failed:', err.message))
      }, 900)
      overlayWindow.once('closed', () => clearTimeout(timer))
    })
  }
}

function screenWorkArea() {
  const { screen } = require('electron')
  const primary = screen.getPrimaryDisplay()
  return primary.workArea
}

function relay(channel, from) {
  ipcMain.on(channel, (event, payload) => {
    const source = from === 'main' ? mainWindow : overlayWindow
    const target = from === 'main' ? overlayWindow : mainWindow
    if (event.sender !== (source && source.webContents)) return
    if (target && !target.isDestroyed()) target.webContents.send(channel, payload)
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(async () => {
    if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
      console.error('[zentra-desktop] frontend/dist not found — run `npm run build` in frontend/ first.')
      app.quit()
      return
    }
    const splash = createSplash()

    if (EXTERNAL_API) {
      // Dev/QA: an explicitly configured external backend, no spawn.
      console.log(`[zentra-desktop] using external backend ${apiBase}`)
    } else if (app.isPackaged || process.env.ZENTRA_BUNDLED_BACKEND === '1') {
      try {
        await startBackend()
      } catch (err) {
        if (splash && !splash.isDestroyed()) splash.close()
        reportBackendFailure(err)
        return
      }
    } else {
      // Dev without configuration keeps the historical workflow: an
      // external API server on :8000 (backend/main.py or uvicorn).
      console.log(`[zentra-desktop] dev mode — expecting external backend at ${apiBase}`)
    }

    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      const baseURL = `http://127.0.0.1:${port}/`
      console.log(`[zentra-desktop] serving ${DIST_DIR}`)
      console.log(`[zentra-desktop] backend ${apiBase}`)
      console.log(`[zentra-desktop] READY ${baseURL}`)
      createMainWindow(baseURL, splash)
      createTray()
      setupAutoUpdate()
      // Ctrl/Cmd+Q quits for real (the window close button only hides).
      globalShortcut.register('CommandOrControl+Q', () => {
        appQuitting = true
        app.quit()
      })
      // Hardware media keys (play/pause, next track): forwarded to the
      // renderer, which decides what they control — the radio or the focus
      // session — see frontend/src/lib/mediaKeys.ts.
      for (const [accelerator, key] of [['MediaPlayPause', 'play-pause'], ['MediaNextTrack', 'next']]) {
        const registered = globalShortcut.register(accelerator, () => {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('zentra:media-key', key)
        })
        if (!registered) console.error(`[zentra-desktop] could not register ${accelerator}`)
      }
      // Radio state/commands flow between the app window and the overlay.
      relay('zentra:radio-state', 'main')
      relay('zentra:radio-command', 'overlay')
      ipcMain.on('zentra:overlay-open', (event) => {
        if (event.sender !== (mainWindow && mainWindow.webContents)) return
        if (overlayWindow) {
          overlayWindow.close()
          return
        }
        createOverlayWindow(baseURL)
      })
      ipcMain.on('zentra:overlay-close', (event) => {
        if (event.sender !== (overlayWindow && overlayWindow.webContents)) return
        if (overlayWindow) overlayWindow.close()
      })
      // The renderer reads the active theme's --bg/--ink tokens and pushes
      // them here so the native caption strip matches instead of staying the
      // boot default. Only hex tokens are accepted (that is all themes.css
      // defines); anything else keeps the current colours.
      ipcMain.on('zentra:caption-style', (event, style) => {
        if (!mainWindow || event.sender !== mainWindow.webContents) return
        const hex = (value) => typeof value === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(value)
        const color = style && hex(style.color) ? style.color : null
        const symbolColor = style && hex(style.symbolColor) ? style.symbolColor : null
        if (!color && !symbolColor) return
        try {
          mainWindow.setTitleBarOverlay({
            ...(color ? { color } : {}),
            ...(symbolColor ? { symbolColor } : {}),
            height: 32,
          })
        } catch (err) {
          console.error('[zentra-desktop] caption restyle failed:', err.message)
        }
      })
      // Start-with-Windows, driven by the Settings toggle. The registry
      // entry points at the running exe (the installed copy when packaged);
      // get answers the toggle's initial state on every Settings open.
      ipcMain.on('zentra:autostart:set', (event, enabled) => {
        if (!mainWindow || event.sender !== mainWindow.webContents) return
        app.setLoginItemSettings({ openAtLogin: Boolean(enabled), path: process.execPath })
      })
      ipcMain.handle('zentra:autostart:get', () =>
        Boolean(app.getLoginItemSettings({ path: process.execPath }).openAtLogin))
      // ZENTRA_OVERLAY=1 opens the overlay at startup (dev/QA convenience —
      // normally the user opens it from the player bar).
      if (process.env.ZENTRA_OVERLAY) createOverlayWindow(baseURL)
      // ZENTRA_QUIT_AFTER_MS=<ms> (dev/QA): quit gracefully after a delay so
      // the full shutdown path (window close, before-quit, backend stop) can
      // be exercised without a human. Never set in normal use.
      const quitAfter = Number(process.env.ZENTRA_QUIT_AFTER_MS)
      if (Number.isFinite(quitAfter) && quitAfter > 0) {
        setTimeout(() => {
          console.log('[zentra-desktop] QA timer: graceful quit')
          appQuitting = true
          app.quit()
        }, quitAfter)
      }
    })
    server.on('error', (err) => {
      console.error('[zentra-desktop] server failed:', err.message)
      app.quit()
    })
  })

  app.on('window-all-closed', () => {
    // The tray keeps the app alive on Windows/Linux; only a real quit
    // (tray menu / Ctrl+Q) exits. macOS convention: stay in the dock.
    if (process.platform === 'darwin') return
    if (appQuitting) app.quit()
  })
  app.on('before-quit', () => {
    appQuitting = true
    stopBackend()
  })
  app.on('activate', () => {
    if (mainWindow === null && BrowserWindow.getAllWindows().length === 0) app.quit()
    else showMainWindow()
  })
}
