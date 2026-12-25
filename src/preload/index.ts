import path from 'path'
import { contextBridge, ipcRenderer, webUtils, webFrame, shell } from 'electron'
import { CLIPBOARD_IPC_CHANNELS } from '@shared/clipboardChannels'
import { normalizeExternalUrl } from '@shared/externalUrl'
import { createAppDocumentMatcher } from '@shared/rendererDocument'
import { createBridge } from './createBridge'

const isDevHiddenApiEnabled =
  process.env.NODE_ENV === 'development' || Boolean(process.env.ELECTRON_RENDERER_URL)
const DEV_WELCOME_OVERRIDE_KEY = '__deepchat_dev_force_welcome'

const reportClipboardError = (operation: string, error: unknown) => {
  console.error(`Failed to ${operation}:`, error)
}

const isWhatsappLink = (rawUrl: string): boolean => {
  try {
    const u = new URL(rawUrl)
    const h = u.hostname.toLowerCase()
    return (
      u.protocol === 'whatsapp:' ||
      h === 'wa.me' ||
      h === 'api.whatsapp.com' ||
      h === 'web.whatsapp.com'
    )
  } catch {
    return false
  }
}

const api = Object.freeze({
  copyText: (text: string) => {
    ipcRenderer
      .invoke(CLIPBOARD_IPC_CHANNELS.WRITE_TEXT, text)
      .catch((error) => reportClipboardError('copy text to the clipboard', error))
  },
  copyImage: (image: string) => {
    ipcRenderer
      .invoke(CLIPBOARD_IPC_CHANNELS.WRITE_IMAGE, image)
      .catch((error) => reportClipboardError('copy the image to the clipboard', error))
  },
  readClipboardText: () => {
    return ipcRenderer.invoke(CLIPBOARD_IPC_CHANNELS.READ_TEXT)
  },
  getPathForFile: (file: File) => {
    return webUtils.getPathForFile(file)
  },
  getPlatform: () => process.platform,
  getArch: () => process.arch,
  openExternal: (url: string) => {
    const externalUrl = normalizeExternalUrl(url)
    if (!externalUrl) {
      console.warn('Preload: Blocked openExternal for disallowed URL:', url)
      return Promise.reject(new Error('URL protocol not allowed'))
    }
    if (isWhatsappLink(externalUrl)) {
      return ipcRenderer.invoke('pozoo:whatsapp:open-url', externalUrl)
    }
    return shell.openExternal(externalUrl)
  },
  toRelativePath: (filePath: string, baseDir?: string) => {
    if (!baseDir) return filePath

    try {
      const relative = path.relative(baseDir, filePath)
      if (
        relative === '' ||
        (relative && !relative.startsWith('..') && !path.isAbsolute(relative))
      ) {
        return relative
      }
    } catch (error) {
      console.warn('Preload: Failed to compute relative path', filePath, baseDir, error)
    }
    return filePath
  },
  formatPathForInput: (filePath: string) => {
    const containsSpace = /\s/.test(filePath)
    const hasDoubleQuote = filePath.includes('"')
    const hasSingleQuote = filePath.includes("'")

    if (!containsSpace && !hasDoubleQuote && !hasSingleQuote) {
      return filePath
    }

    if (hasDoubleQuote) {
      const escaped = filePath.replace(/"/g, '\\"')
      return `"${escaped}"`
    }

    if (containsSpace) {
      return `"${filePath}"`
    }

    return `'${filePath.replace(/'/g, `'\\''`)}'`
  }
})

const setDevWelcomeOverride = (enabled: boolean) => {
  try {
    if (enabled) {
      window.sessionStorage.setItem(DEV_WELCOME_OVERRIDE_KEY, '1')
    } else {
      window.sessionStorage.removeItem(DEV_WELCOME_OVERRIDE_KEY)
    }
  } catch (error) {
    console.warn('Preload: Failed to update dev welcome override:', error)
  }
}

const deepchatDevApi = isDevHiddenApiEnabled
  ? Object.freeze({
      goToWelcome: () => {
        setDevWelcomeOverride(true)
        window.location.hash = '/welcome'
        return true
      },
      clearWelcomeOverride: () => {
        setDevWelcomeOverride(false)
        return true
      }
    })
  : undefined
const deepchatBridge = Object.freeze(createBridge(ipcRenderer))

const matchDocument = createAppDocumentMatcher(
  new URL('../renderer/', import.meta.url).href,
  process.env.ELECTRON_RENDERER_URL
)
const document = matchDocument(window.location.href)

const pozooWhatsappBridge = Object.freeze({
  getState: () => ipcRenderer.invoke('pozoo:whatsapp:get-state'),
  setOpen: (open: boolean) => ipcRenderer.invoke('pozoo:whatsapp:set-open', open),
  toggle: () => ipcRenderer.invoke('pozoo:whatsapp:toggle'),
  openUrl: (rawUrl: string) => ipcRenderer.invoke('pozoo:whatsapp:open-url', rawUrl),
  setBounds: (rect: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.invoke('pozoo:whatsapp:set-bounds', rect),
  reload: () => ipcRenderer.invoke('pozoo:whatsapp:reload'),
  onStateChanged: (cb: (state: { open: boolean; loading: boolean; currentUrl: string }) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      state: { open: boolean; loading: boolean; currentUrl: string }
    ) => cb(state)
    ipcRenderer.on('pozoo:whatsapp:state-changed', handler)
    return () => {
      ipcRenderer.removeListener('pozoo:whatsapp:state-changed', handler)
    }
  }
})

if (
  process.contextIsolated &&
  process.isMainFrame &&
  (document === 'main' || document === 'settings')
) {
  try {
    contextBridge.exposeInMainWorld('api', api)
    contextBridge.exposeInMainWorld('deepchat', deepchatBridge)
    contextBridge.exposeInMainWorld('pozooWhatsapp', pozooWhatsappBridge)
    if (deepchatDevApi) {
      contextBridge.exposeInMainWorld('__deepchatDev', deepchatDevApi)
    }
  } catch (error) {
    console.error('Preload: Failed to expose API via contextBridge:', error)
  }
}
window.addEventListener('DOMContentLoaded', () => {
  webFrame.setVisualZoomLevelLimits(1, 1)
  webFrame.setZoomFactor(1)
})
