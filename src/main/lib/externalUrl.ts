import { shell } from 'electron'
import { normalizeExternalUrl } from '@shared/externalUrl'
import {
  isWhatsappTargetUrl,
  whatsappSplitManager
} from '@/desktop/whatsapp/WhatsappSplitManager'

export function openExternalUrl(url: string, source: string): boolean {
  const externalUrl = normalizeExternalUrl(url)
  if (!externalUrl) {
    console.warn(`Blocked attempt to open disallowed external URL from ${source}: ${url}`)
    return false
  }

  if (isWhatsappTargetUrl(externalUrl)) {
    whatsappSplitManager.openUrl(externalUrl)
    return true
  }

  Promise.resolve(shell.openExternal(externalUrl)).catch((error) => {
    console.error(`Failed to open external URL from ${source}: ${externalUrl}`, error)
  })
  return true
}
