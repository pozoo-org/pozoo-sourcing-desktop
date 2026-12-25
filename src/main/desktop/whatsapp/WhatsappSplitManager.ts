import {
  BrowserWindow,
  ipcMain,
  screen,
  session,
  shell,
  WebContentsView,
  type Rectangle
} from 'electron'

const WHATSAPP_PARTITION = 'persist:whatsapp'
const WHATSAPP_HOME_URL = 'https://web.whatsapp.com/'

function buildChromeDesktopUa(): string {
  const chromeVersion = process.versions.chrome || '136.0.0.0'
  if (process.platform === 'darwin') {
    return `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`
  }
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`
}

export interface WhatsappSplitState {
  open: boolean
  loading: boolean
  currentUrl: string
}

export function isWhatsappTargetUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim())
    const host = u.hostname.toLowerCase()
    if (u.protocol === 'whatsapp:') return true
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
    return (
      host === 'wa.me' ||
      host === 'api.whatsapp.com' ||
      host === 'web.whatsapp.com' ||
      host === 'chat.whatsapp.com'
    )
  } catch {
    return false
  }
}

export function translateWhatsappUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim())
    const host = u.hostname.toLowerCase()
    if (host === 'web.whatsapp.com') return u.toString()

    if (host === 'wa.me') {
      const digits = u.pathname.replace(/^\/+/, '').replace(/[^\d]/g, '')
      const text = u.searchParams.get('text') ?? ''
      if (digits.length >= 6) {
        const params = new URLSearchParams({ phone: digits })
        if (text) params.set('text', text)
        return `https://web.whatsapp.com/send?${params.toString()}`
      }
      return WHATSAPP_HOME_URL
    }

    if (host === 'api.whatsapp.com' || u.protocol === 'whatsapp:') {
      const phone = (u.searchParams.get('phone') ?? '').replace(/[^\d]/g, '')
      const text = u.searchParams.get('text') ?? ''
      if (phone.length >= 6) {
        const params = new URLSearchParams({ phone })
        if (text) params.set('text', text)
        return `https://web.whatsapp.com/send?${params.toString()}`
      }
      return WHATSAPP_HOME_URL
    }

    return WHATSAPP_HOME_URL
  } catch {
    return WHATSAPP_HOME_URL
  }
}

class WhatsappSplitManager {
  private view: WebContentsView | null = null
  private attachedWindow: BrowserWindow | null = null
  private open = false
  private loading = false
  private currentUrl = WHATSAPP_HOME_URL
  private lastBounds: Rectangle | null = null
  private ipcRegistered = false

  private getPrimaryWindow(): BrowserWindow | null {
    const focused = BrowserWindow.getFocusedWindow()
    if (focused && !focused.isDestroyed()) return focused
    const all = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed())
    // Prefer the main chat window (not splash/settings)
    const main = all.find((w) => {
      const url = w.webContents.getURL()
      return !url.includes('splash') && !url.includes('settings')
    })
    return main ?? all[0] ?? null
  }

  private broadcastState(): void {
    const state = this.getState()
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('pozoo:whatsapp:state-changed', state)
      }
    }
  }

  private ensureView(): WebContentsView {
    if (this.view && !this.view.webContents.isDestroyed()) {
      return this.view
    }

    const chromeUa = buildChromeDesktopUa()
    const ses = session.fromPartition(WHATSAPP_PARTITION)
    ses.setUserAgent(chromeUa)
    ses.webRequest.onBeforeSendHeaders(
      { urls: ['https://*.whatsapp.com/*', 'https://wa.me/*'] },
      (details, callback) => {
        details.requestHeaders['Accept-Language'] = 'en-US,en;q=0.9'
        details.requestHeaders['User-Agent'] = chromeUa
        callback({ requestHeaders: details.requestHeaders })
      }
    )

    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true
      }
    })

    view.setBackgroundColor('#FAFBF9')
    view.webContents.setUserAgent(chromeUa)

    // Hide WhatsApp's "Download WhatsApp for Windows/Mac" upsell card on the QR screen
    // Purely visual presentation polish — never alters messaging behavior or protocol.
    const polishWhatsappChrome = () => {
      void view.webContents
        .executeJavaScript(
          `(() => {
            if (window.__pozooWaPolished) return;
            window.__pozooWaPolished = true;
            let timer = null;
            const hideUpsell = () => {
              for (const el of document.querySelectorAll('div, section, aside')) {
                const txt = (el.innerText || '').trim();
                if (
                  txt.length > 10 &&
                  txt.length < 120 &&
                  /Download WhatsApp for (Windows|Mac)/i.test(txt) &&
                  !/Scan/i.test(txt)
                ) {
                  const card = el.closest('div[class]') || el;
                  if (card && !/Scan/i.test(card.innerText || '')) {
                    card.style.display = 'none';
                  }
                }
              }
            };
            const schedule = () => {
              if (timer) return;
              timer = setTimeout(() => {
                timer = null;
                hideUpsell();
              }, 200);
            };
            hideUpsell();
            const obs = new MutationObserver(schedule);
            if (document.body) obs.observe(document.body, { childList: true, subtree: true });
          })()`,
          true
        )
        .catch(() => {})
    }

    view.webContents.on('dom-ready', polishWhatsappChrome)
    view.webContents.on('did-finish-load', polishWhatsappChrome)

    view.webContents.on('did-start-loading', () => {
      this.loading = true
      this.broadcastState()
    })
    view.webContents.on('did-stop-loading', () => {
      this.loading = false
      const url = view.webContents.getURL()
      if (url) this.currentUrl = url
      this.broadcastState()
    })
    view.webContents.on('did-navigate', (_e, url) => {
      if (url) this.currentUrl = url
      this.broadcastState()
    })
    view.webContents.on('did-navigate-in-page', (_e, url) => {
      if (url) this.currentUrl = url
      this.broadcastState()
    })

    // External links clicked inside WhatsApp open safely in default browser
    view.webContents.setWindowOpenHandler(({ url }) => {
      if (isWhatsappTargetUrl(url)) {
        void view.webContents.loadURL(translateWhatsappUrl(url))
        return { action: 'deny' }
      }
      if (/^https?:\/\//i.test(url)) {
        void shell.openExternal(url)
      }
      return { action: 'deny' }
    })

    this.view = view
    void view.webContents.loadURL(this.currentUrl || WHATSAPP_HOME_URL)
    return view
  }

  private ensureSplitWindowWidth(win: BrowserWindow): void {
    if (win.isMaximized() || win.isFullScreen()) return
    const bounds = win.getBounds()
    if (bounds.width >= 1260) return
    const display = screen.getDisplayMatching(bounds)
    const maxW = Math.max(960, display.workArea.width - 40)
    const targetW = Math.min(maxW, 1340)
    if (targetW <= bounds.width) return
    const nextX = Math.max(
      display.workArea.x,
      Math.min(bounds.x, display.workArea.x + display.workArea.width - targetW)
    )
    win.setBounds({ x: nextX, y: bounds.y, width: targetW, height: bounds.height }, true)
  }

  private attachToWindow(win: BrowserWindow): void {
    this.ensureSplitWindowWidth(win)
    const view = this.ensureView()
    if (this.attachedWindow && !this.attachedWindow.isDestroyed() && this.attachedWindow !== win) {
      try {
        this.attachedWindow.contentView.removeChildView(view)
      } catch {
        // ignore
      }
    }
    if (this.attachedWindow !== win) {
      win.contentView.addChildView(view)
      this.attachedWindow = win
      win.once('closed', () => {
        if (this.attachedWindow === win) {
          this.attachedWindow = null
          this.open = false
        }
      })
    }
    if (this.lastBounds) {
      view.setBounds(this.lastBounds)
    } else {
      const [w, h] = win.getContentSize()
      const panelW = Math.min(540, Math.max(380, Math.round(w * 0.42)))
      view.setBounds({
        x: Math.max(0, w - panelW),
        y: 78,
        width: Math.max(200, panelW - 8),
        height: Math.max(200, h - 86)
      })
    }
    view.setVisible(true)
  }

  private detachOrHide(): void {
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.setVisible(false)
      if (this.attachedWindow && !this.attachedWindow.isDestroyed()) {
        try {
          this.attachedWindow.contentView.removeChildView(this.view)
        } catch {
          // ignore
        }
      }
    }
    this.attachedWindow = null
  }

  /** Silently pre-warm the persistent WhatsApp view in background so opening the panel feels instant. */
  prewarm(): void {
    try {
      this.ensureView()
    } catch {
      // ignore prewarm failures
    }
  }

  getState(): WhatsappSplitState {
    return {
      open: this.open,
      loading: this.loading,
      currentUrl: this.currentUrl
    }
  }

  setOpen(nextOpen: boolean, win?: BrowserWindow | null): WhatsappSplitState {
    this.open = nextOpen
    if (nextOpen) {
      const targetWin = win ?? this.getPrimaryWindow()
      if (targetWin && !targetWin.isDestroyed()) {
        this.attachToWindow(targetWin)
      }
    } else {
      this.detachOrHide()
    }
    this.broadcastState()
    return this.getState()
  }

  toggle(win?: BrowserWindow | null): WhatsappSplitState {
    return this.setOpen(!this.open, win)
  }

  openUrl(rawUrl: string, win?: BrowserWindow | null): WhatsappSplitState {
    const targetUrl = translateWhatsappUrl(rawUrl)
    this.currentUrl = targetUrl
    const view = this.ensureView()
    this.open = true
    const targetWin = win ?? this.getPrimaryWindow()
    if (targetWin && !targetWin.isDestroyed()) {
      this.attachToWindow(targetWin)
    }
    void view.webContents.loadURL(targetUrl)
    this.broadcastState()
    return this.getState()
  }

  setBounds(rect: Rectangle, win?: BrowserWindow | null): void {
    const clean: Rectangle = {
      x: Math.max(0, Math.round(rect.x)),
      y: Math.max(0, Math.round(rect.y)),
      width: Math.max(100, Math.round(rect.width)),
      height: Math.max(100, Math.round(rect.height))
    }
    this.lastBounds = clean
    if (!this.open) return
    const targetWin = win ?? this.attachedWindow ?? this.getPrimaryWindow()
    if (targetWin && !targetWin.isDestroyed()) {
      this.attachToWindow(targetWin)
      this.view?.setBounds(clean)
    }
  }

  reload(): void {
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.reload()
    }
  }

  registerIpc(): void {
    if (this.ipcRegistered) return
    this.ipcRegistered = true

    ipcMain.handle('pozoo:whatsapp:get-state', () => this.getState())
    ipcMain.handle('pozoo:whatsapp:set-open', (event, open: boolean) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      return this.setOpen(Boolean(open), win)
    })
    ipcMain.handle('pozoo:whatsapp:toggle', (event) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      return this.toggle(win)
    })
    ipcMain.handle('pozoo:whatsapp:open-url', (event, rawUrl: string) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      return this.openUrl(String(rawUrl ?? ''), win)
    })
    ipcMain.handle('pozoo:whatsapp:set-bounds', (event, rect: Rectangle) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      this.setBounds(rect, win)
      return true
    })
    ipcMain.handle('pozoo:whatsapp:reload', () => {
      this.reload()
      return true
    })
  }
}

export const whatsappSplitManager = new WhatsappSplitManager()
