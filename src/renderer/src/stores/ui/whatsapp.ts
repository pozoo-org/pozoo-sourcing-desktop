import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface PozooWhatsappState {
  open: boolean
  loading: boolean
  currentUrl: string
}

interface PozooWhatsappBridge {
  getState: () => Promise<PozooWhatsappState>
  setOpen: (open: boolean) => Promise<PozooWhatsappState>
  toggle: () => Promise<PozooWhatsappState>
  openUrl: (rawUrl: string) => Promise<PozooWhatsappState>
  setBounds: (rect: { x: number; y: number; width: number; height: number }) => Promise<boolean>
  reload: () => Promise<boolean>
  onStateChanged: (cb: (state: PozooWhatsappState) => void) => () => void
}

function getBridge(): PozooWhatsappBridge | undefined {
  return (window as unknown as { pozooWhatsapp?: PozooWhatsappBridge }).pozooWhatsapp
}

export const useWhatsappStore = defineStore('pozooWhatsapp', () => {
  const isOpen = ref(false)
  const isLoading = ref(false)
  const currentUrl = ref('https://web.whatsapp.com/')
  let initialized = false

  function applyState(state?: PozooWhatsappState | null) {
    if (!state) return
    isOpen.value = Boolean(state.open)
    isLoading.value = Boolean(state.loading)
    if (state.currentUrl) currentUrl.value = state.currentUrl
  }

  function init() {
    if (initialized) return
    initialized = true
    const bridge = getBridge()
    if (!bridge) return
    void bridge.getState().then(applyState).catch(() => {})
    bridge.onStateChanged(applyState)
  }

  async function toggle() {
    init()
    const bridge = getBridge()
    if (!bridge) return
    const next = await bridge.toggle()
    applyState(next)
  }

  async function setOpen(open: boolean) {
    init()
    const bridge = getBridge()
    if (!bridge) return
    const next = await bridge.setOpen(open)
    applyState(next)
  }

  async function openUrl(url: string) {
    init()
    const bridge = getBridge()
    if (!bridge) return
    const next = await bridge.openUrl(url)
    applyState(next)
  }

  async function setBounds(rect: { x: number; y: number; width: number; height: number }) {
    const bridge = getBridge()
    if (!bridge) return
    await bridge.setBounds(rect)
  }

  async function reload() {
    const bridge = getBridge()
    if (!bridge) return
    await bridge.reload()
  }

  return {
    isOpen,
    isLoading,
    currentUrl,
    init,
    toggle,
    setOpen,
    openUrl,
    setBounds,
    reload
  }
})
