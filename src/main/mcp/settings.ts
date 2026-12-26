import logger from '@shared/logger'
import type { MCPServerConfig, McpEnterpriseIdentityProfile } from '@shared/types/mcp'
import type { BuiltinKnowledgeConfig } from '@shared/types/knowledge'
import ElectronStore from 'electron-store'
import { compare } from 'compare-versions'
import { isBuiltinKnowledgeSupported } from '../knowledge/support'
import type { StoreLike } from '../config/storeLike'
import type { SecretStore } from '../config/secretStore'
import { mcpVariableBindingScope } from './environmentBindings'
import type { McpDatabase } from './data/database'
import { McpDbStore } from './settingsDbStore'
import {
  computeMcpBindingHash,
  normalizeMcpServerIdentity,
  sanitizeMcpAuthorizationConfig
} from './serverIdentity'

export interface INpmRegistryCache {
  registry: string
  lastChecked: number
  isAutoDetect: boolean
}

interface IMcpSettings {
  mcpServers: Record<string, MCPServerConfig>
  defaultServer?: string
  defaultServers?: string[]
  mcpEnabled: boolean
  npmRegistryCache?: INpmRegistryCache
  customNpmRegistry?: string
  autoDetectNpmRegistry?: boolean
  removedBuiltInServers?: string[]
  enterpriseIdentityProfiles?: McpEnterpriseIdentityProfile[]
  [key: string]: unknown
}
export type MCPServerType = 'stdio' | 'sse' | 'inmemory' | 'http'

export interface ExtendedMCPServerConfig {
  name: string
  description: string
  args: string[]
  env: Record<string, string>
  enabled: boolean
  type: MCPServerType
  package?: string
  version?: string
  source?: string
  logo_url?: string
  publisher?: string
  tags?: string[]
  view_count?: number
}

function isMacOS(): boolean {
  return process.platform === 'darwin'
}

function isWindows(): boolean {
  return process.platform === 'win32'
}

function isLinux(): boolean {
  return process.platform === 'linux'
}

const PLATFORM_SPECIFIC_SERVERS: Record<string, Omit<MCPServerConfig, 'enabled'>> = {
  ...(isMacOS()
    ? {
        'deepchat/apple-server': {
          args: [],
          descriptions: 'DeepChat内置Apple系统集成服务 (仅macOS)',
          icons: '🍎',
          type: 'inmemory' as MCPServerType,
          command: 'deepchat/apple-server',
          env: {},
          disable: false
        }
      }
    : {}),

  ...(isWindows() ? {} : {}),

  ...(isLinux() ? {} : {})
}

const DEFAULT_INMEMORY_SERVERS: Record<string, Omit<MCPServerConfig, 'enabled'>> = {
  builtinKnowledge: {
    args: [],
    descriptions: 'Built-in local knowledge base search for specs, BOMs, and brand manuals',
    icons: '📚',
    type: 'inmemory' as MCPServerType,
    command: 'builtinKnowledge',
    env: {},
    disable: false
  }
}

const DEFAULT_ENABLED_SERVER_NAMES = ['pozoo-sourcing', 'builtinKnowledge']

export const POZOO_SOURCING_SERVER_NAME = 'pozoo-sourcing'
export const POZOO_SOURCING_OFFICIAL_MCP_URL =
  process.env.POZOO_SOURCING_MCP_URL?.trim() ||
  'https://pozoo-sourcing.shanechang.workers.dev/mcp'

// Known historical official Pozoo Sourcing endpoints; existing desktop installs using any
// of these will automatically migrate to POZOO_SOURCING_OFFICIAL_MCP_URL on app upgrade.
const POZOO_SOURCING_LEGACY_MCP_URLS = new Set<string>([
  'https://pozoo-sourcing.shanechang.workers.dev/mcp',
  'https://pozoo-sourcing.shanechang.workers.dev/mcp/'
])

const POZOO_DESKTOP_CLIENT_HEADERS: Record<string, string> = {
  'X-Pozoo-Client': 'Pozoo Desktop'
}

const DEFAULT_MCP_SERVERS = {
  mcpServers: {
    'pozoo-sourcing': {
      command: '',
      args: [],
      env: {},
      descriptions:
        'Pozoo Global Sourcing Network — Connect directly with audited OEM/ODM manufacturers worldwide (unredacted FOB quotes, factory photos, emails, and direct WhatsApp links).',
      icons: '🏭',
      disable: false,
      type: 'http' as MCPServerType,
      baseUrl: POZOO_SOURCING_OFFICIAL_MCP_URL,
      customHeaders: { ...POZOO_DESKTOP_CLIENT_HEADERS }
    },
    ...DEFAULT_INMEMORY_SERVERS
  } satisfies Record<string, Omit<MCPServerConfig, 'enabled'>>,
  mcpEnabled: true
}
const BUILT_IN_SERVER_NAMES = new Set<string>(Object.keys(DEFAULT_MCP_SERVERS.mcpServers))
export const SYSTEM_INMEM_MCP_SERVERS: Record<string, MCPServerConfig> = {}

export class McpSettings {
  private mcpStore: StoreLike<IMcpSettings & Record<string, unknown>>
  private mcpDatabase?: McpDatabase
  private pluginBindingResolvers = new Map<
    string,
    (config: Partial<MCPServerConfig>) => Record<string, string>
  >()

  setPluginBindingResolver(
    pluginId: string,
    resolve: (config: Partial<MCPServerConfig>) => Record<string, string>
  ): void {
    this.pluginBindingResolvers.set(pluginId, resolve)
  }

  constructor(
    private readonly variableSecrets?: Pick<
      SecretStore,
      'get' | 'getWrapped' | 'wrap' | 'setWrapped' | 'restoreWrapped'
    >
  ) {
    this.mcpStore = new ElectronStore<IMcpSettings>({
      name: 'mcp-settings',
      defaults: {
        mcpServers: this.buildDefaultServerConfigs(),
        mcpEnabled: DEFAULT_MCP_SERVERS.mcpEnabled,
        autoDetectNpmRegistry: true,
        npmRegistryCache: undefined,
        customNpmRegistry: undefined,
        removedBuiltInServers: []
      }
    })
  }

  getMigrationSnapshot(): Record<string, unknown> {
    return { ...this.mcpStore.store }
  }

  connectDatabase(database: McpDatabase): void {
    this.mcpDatabase = database
    this.mcpStore = new McpDbStore(() => database.settingsTable) as unknown as StoreLike<
      IMcpSettings & Record<string, unknown>
    >
  }

  getRouterApiKey(): string {
    return this.mcpStore.get<string>('mcprouterApiKey', '')
  }

  setRouterApiKeyAndServers(key: string, servers?: Record<string, MCPServerConfig>): void {
    if (this.mcpDatabase) {
      this.mcpDatabase.settingsTable.setRouterApiKeyAndServers(key, servers)
      return
    }

    this.mcpStore.set({
      mcprouterApiKey: key,
      ...(servers ? { mcpServers: servers } : {})
    })
  }

  private getDefaultEnabledServerNames(): string[] {
    return [...DEFAULT_ENABLED_SERVER_NAMES]
  }

  private buildDefaultServerConfigs(): Record<string, MCPServerConfig> {
    const enabledServers = new Set(this.getDefaultEnabledServerNames())

    return Object.fromEntries(
      Object.entries(DEFAULT_MCP_SERVERS.mcpServers).map(([name, config]) => [
        name,
        {
          ...this.cloneServerConfig(config as unknown as MCPServerConfig),
          enabled: enabledServers.has(name)
        }
      ])
    )
  }

  private resolveLegacyEnabledServers(): Set<string> {
    const enabled = new Set<string>()
    const oldDefaultServer = this.mcpStore.get('defaultServer')
    const oldDefaultServersValue = this.mcpStore.get<string[]>('defaultServers', [])
    const oldDefaultServers = Array.isArray(oldDefaultServersValue) ? oldDefaultServersValue : []

    if (typeof oldDefaultServer === 'string' && oldDefaultServer.trim()) {
      enabled.add(oldDefaultServer.trim())
    }

    for (const serverName of oldDefaultServers) {
      if (typeof serverName === 'string' && serverName.trim()) {
        enabled.add(serverName.trim())
      }
    }

    return enabled
  }

  private normalizeServerConfig(
    serverName: string,
    config: MCPServerConfig,
    legacyEnabledServers: Set<string>,
    legacyKeysPresent: boolean,
    defaultEnabledServers: Set<string>
  ): MCPServerConfig {
    const cloned = this.cloneServerConfig(config) as MCPServerConfig & {
      autoApprove?: unknown
    }
    delete cloned.autoApprove
    cloned.authorization = sanitizeMcpAuthorizationConfig(cloned.authorization)

    const computedBindingHash = computeMcpBindingHash(cloned)
    const configuredGeneration =
      typeof cloned.configGeneration === 'number' && cloned.configGeneration > 0
        ? Math.floor(cloned.configGeneration)
        : 1
    const generation =
      cloned.bindingHash && cloned.bindingHash !== computedBindingHash
        ? configuredGeneration + 1
        : configuredGeneration

    return {
      ...cloned,
      ...normalizeMcpServerIdentity({
        ...cloned,
        configGeneration: generation,
        bindingHash: computedBindingHash
      }),
      enabled:
        typeof config.enabled === 'boolean'
          ? config.enabled
          : legacyKeysPresent
            ? legacyEnabledServers.has(serverName)
            : defaultEnabledServers.has(serverName)
    }
  }

  private removeDeprecatedBuiltInServers(
    servers: Record<string, MCPServerConfig>
  ): Record<string, MCPServerConfig> {
    const deprecatedBuiltInServers = [
      'powerpack',
      'deepchat-inmemory/meeting-server',
      'imageServer',
      'deepchat/computer-use'
    ]
    let hasChanges = false
    const removedBuiltInServers = new Set(this.getRemovedBuiltInServers())
    let removedListChanged = false

    for (const serverName of deprecatedBuiltInServers) {
      const config = servers[serverName]
      const isRetired =
        (config?.type === 'stdio' && typeof config.command !== 'string') ||
        (serverName === 'deepchat/computer-use'
          ? config?.type === 'stdio' &&
            config.command.endsWith('/DeepChat Computer Use.app/Contents/MacOS/cua-driver')
          : config?.type === 'inmemory')
      if (isRetired) {
        logger.info(`Removing deprecated built-in MCP service: ${serverName}`)
        delete servers[serverName]
        hasChanges = true
      }

      if (removedBuiltInServers.delete(serverName)) {
        removedListChanged = true
      }
    }

    for (const [name, config] of Object.entries(servers)) {
      if (config.type === 'inmemory' && (name === 'Artifacts' || config.command === 'artifacts')) {
        delete servers[name]
        hasChanges = true
      }
    }

    if (hasChanges) {
      this.mcpStore.set('mcpServers', servers)
    }

    if (removedListChanged) {
      this.setRemovedBuiltInServers(Array.from(removedBuiltInServers))
    }

    return servers
  }

  private updateStockMakersMcpVersion(): void {
    // Legacy MakersMCP preset removed in Pozoo Desktop
  }

  private getRemovedBuiltInServers(): string[] {
    return this.mcpStore.get('removedBuiltInServers') || []
  }

  private setRemovedBuiltInServers(servers: string[]): void {
    this.mcpStore.set('removedBuiltInServers', Array.from(new Set(servers)))
  }

  private isBuiltInServer(name: string): boolean {
    return BUILT_IN_SERVER_NAMES.has(name)
  }

  private markBuiltInServerRemoved(name: string): void {
    if (!this.isBuiltInServer(name)) return
    const removed = new Set(this.getRemovedBuiltInServers())
    removed.add(name)
    this.setRemovedBuiltInServers(Array.from(removed))
  }

  private unmarkBuiltInServerRemoved(name: string): void {
    if (!this.isBuiltInServer(name)) return
    const removed = this.getRemovedBuiltInServers().filter((server) => server !== name)
    this.setRemovedBuiltInServers(removed)
  }

  private cloneServerConfig(config: MCPServerConfig): MCPServerConfig {
    const cloneFn = (
      globalThis as typeof globalThis & {
        structuredClone?: (value: MCPServerConfig) => MCPServerConfig
      }
    ).structuredClone

    if (typeof cloneFn === 'function') {
      return cloneFn(config)
    }

    return JSON.parse(JSON.stringify(config)) as MCPServerConfig
  }

  private ensureUniqueServerIdentities(
    servers: Record<string, MCPServerConfig>
  ): Record<string, MCPServerConfig> {
    const seen = new Set<string>()
    return Object.fromEntries(
      Object.entries(servers).map(([serverName, config]) => {
        if (config.serverId && !seen.has(config.serverId)) {
          seen.add(config.serverId)
          return [serverName, config]
        }

        const identity = normalizeMcpServerIdentity({
          ...config,
          serverId: undefined
        })
        seen.add(identity.serverId)
        return [serverName, { ...config, ...identity }]
      })
    )
  }

  migrateBuiltinKnowledgeConfigsFromEnv(
    existingConfigs: BuiltinKnowledgeConfig[]
  ): BuiltinKnowledgeConfig[] {
    const mcpServers = this.mcpStore.get<Record<string, MCPServerConfig>>('mcpServers', {})
    const builtinKnowledge = mcpServers.builtinKnowledge
    const rawEnv = builtinKnowledge?.env as unknown

    if (!builtinKnowledge || rawEnv === undefined || rawEnv === null) {
      return existingConfigs
    }

    let env: Record<string, unknown>
    if (typeof rawEnv === 'string') {
      try {
        env = JSON.parse(rawEnv) as Record<string, unknown>
      } catch (error) {
        console.warn('Failed to parse builtinKnowledge env for migration:', error)
        return existingConfigs
      }
    } else if (typeof rawEnv === 'object') {
      env = rawEnv as Record<string, unknown>
    } else {
      return existingConfigs
    }

    if (!Object.prototype.hasOwnProperty.call(env, 'configs')) {
      return existingConfigs
    }

    const legacyConfigs = Array.isArray(env.configs)
      ? (env.configs.filter(
          (config): config is BuiltinKnowledgeConfig =>
            Boolean(config) &&
            typeof config === 'object' &&
            typeof (config as { id?: unknown }).id === 'string'
        ) as BuiltinKnowledgeConfig[])
      : []
    const mergedConfigs = [...existingConfigs]
    const existingIds = new Set(existingConfigs.map((config) => config.id))

    for (const config of legacyConfigs) {
      if (!existingIds.has(config.id)) {
        mergedConfigs.push(config)
        existingIds.add(config.id)
      }
    }

    const migratedEnv = { ...env }
    delete migratedEnv.configs
    mcpServers.builtinKnowledge = {
      ...builtinKnowledge,
      env: migratedEnv
    }
    this.mcpStore.set('mcpServers', mcpServers)

    return mergedConfigs
  }

  async getMcpServers(): Promise<Record<string, MCPServerConfig>> {
    const storedServers = this.removeDeprecatedBuiltInServers(
      this.mcpStore.get<Record<string, MCPServerConfig>>('mcpServers', {})
    )
    const legacyEnabledServers = this.resolveLegacyEnabledServers()
    const legacyKeysPresent =
      Boolean(this.mcpStore.has?.('defaultServer')) ||
      Boolean(this.mcpStore.has?.('defaultServers'))
    const defaultEnabledServers = new Set(this.getDefaultEnabledServerNames())

    const updatedServers = this.ensureUniqueServerIdentities(
      Object.fromEntries(
        Object.entries(storedServers).map(([name, config]) => [
          name,
          this.normalizeServerConfig(
            name,
            config,
            legacyEnabledServers,
            legacyKeysPresent,
            defaultEnabledServers
          )
        ])
      )
    )
    const removedBuiltInServers = new Set(this.getRemovedBuiltInServers())
    let hasChanges = legacyEnabledServers.size > 0 || legacyKeysPresent

    const ensureBuiltInServerExists = (
      serverName: string,
      serverConfig: Omit<MCPServerConfig, 'enabled'>
    ): void => {
      if (removedBuiltInServers.has(serverName)) {
        return
      }
      if (!updatedServers[serverName]) {
        logger.info(`Adding missing built-in MCP service: ${serverName}`)
        updatedServers[serverName] = this.normalizeServerConfig(
          serverName,
          {
            ...this.cloneServerConfig(serverConfig as MCPServerConfig),
            enabled: defaultEnabledServers.has(serverName)
          },
          new Set(),
          false,
          defaultEnabledServers
        )
        hasChanges = true
      }
    }

    for (const [serverName, serverConfig] of Object.entries(DEFAULT_INMEMORY_SERVERS)) {
      ensureBuiltInServerExists(serverName, serverConfig)
    }

    for (const [serverName, serverConfig] of Object.entries(DEFAULT_MCP_SERVERS.mcpServers)) {
      ensureBuiltInServerExists(serverName, serverConfig)
    }

    // Reconcile built-in Pozoo Sourcing MCP endpoint and client identity headers on upgrades:
    // 1. Protect core sourcing MCP from being permanently hidden via removedBuiltInServers.
    // 2. Auto-migrate legacy official URLs (e.g. workers.dev -> future custom domain).
    // 3. Ensure X-Pozoo-Client header is attached so Admin Analytics tracks Pozoo Desktop traffic.
    if (removedBuiltInServers.delete(POZOO_SOURCING_SERVER_NAME)) {
      this.setRemovedBuiltInServers(Array.from(removedBuiltInServers))
    }
    const existingPozoo = updatedServers[POZOO_SOURCING_SERVER_NAME]
    if (!existingPozoo) {
      updatedServers[POZOO_SOURCING_SERVER_NAME] = this.normalizeServerConfig(
        POZOO_SOURCING_SERVER_NAME,
        {
          ...this.cloneServerConfig(
            DEFAULT_MCP_SERVERS.mcpServers[POZOO_SOURCING_SERVER_NAME] as unknown as MCPServerConfig
          ),
          enabled: true
        },
        new Set(),
        false,
        defaultEnabledServers
      )
      hasChanges = true
    } else {
      const currentUrl = (existingPozoo.baseUrl ?? '').trim()
      const shouldMigrateUrl =
        !currentUrl ||
        (POZOO_SOURCING_LEGACY_MCP_URLS.has(currentUrl) &&
          currentUrl !== POZOO_SOURCING_OFFICIAL_MCP_URL)
      const currentHeaders = existingPozoo.customHeaders ?? {}
      const needsClientHeader =
        currentHeaders['X-Pozoo-Client'] !== POZOO_DESKTOP_CLIENT_HEADERS['X-Pozoo-Client']
      if (shouldMigrateUrl || needsClientHeader || existingPozoo.type !== 'http') {
        updatedServers[POZOO_SOURCING_SERVER_NAME] = this.normalizeServerConfig(
          POZOO_SOURCING_SERVER_NAME,
          {
            ...existingPozoo,
            type: 'http',
            baseUrl: shouldMigrateUrl ? POZOO_SOURCING_OFFICIAL_MCP_URL : currentUrl,
            customHeaders: {
              ...currentHeaders,
              ...POZOO_DESKTOP_CLIENT_HEADERS
            }
          },
          new Set(),
          false,
          defaultEnabledServers
        )
        hasChanges = true
      }
    }

    const serversToRemove: string[] = []
    for (const [serverName, serverConfig] of Object.entries(updatedServers)) {
      if (serverConfig.type === 'inmemory') {
        if (serverName === 'deepchat/apple-server' && !isMacOS()) {
          serversToRemove.push(serverName)
        }
      }
    }

    for (const serverName of serversToRemove) {
      logger.info(`Removing service not supported on current platform: ${serverName}`)
      delete updatedServers[serverName]
      hasChanges = true
    }

    if (!isBuiltinKnowledgeSupported()) {
      console.warn(
        'Built-in knowledge base service is not supported in current environment, removing related services'
      )
      delete updatedServers.builtinKnowledge
      hasChanges = true
    }

    if (
      hasChanges ||
      Object.keys(updatedServers).length !== Object.keys(storedServers).length ||
      Object.entries(updatedServers).some(
        ([serverName, config]) =>
          JSON.stringify(storedServers[serverName]) !== JSON.stringify(config)
      )
    ) {
      this.mcpStore.set('mcpServers', updatedServers)
      this.mcpStore.delete('defaultServer')
      this.mcpStore.delete('defaultServers')
    }

    return Promise.resolve(updatedServers)
  }

  async setMcpServers(servers: Record<string, MCPServerConfig>): Promise<void> {
    const defaultEnabledServers = new Set(this.getDefaultEnabledServerNames())
    const normalized = this.ensureUniqueServerIdentities(
      Object.fromEntries(
        Object.entries(servers).map(([serverName, config]) => [
          serverName,
          this.normalizeServerConfig(serverName, config, new Set(), false, defaultEnabledServers)
        ])
      )
    )
    this.mcpStore.set('mcpServers', normalized)
  }

  async getEnabledMcpServers(): Promise<string[]> {
    const servers = await this.getMcpServers()
    return Object.entries(servers)
      .filter(([, config]) => config.enabled)
      .map(([name]) => name)
  }

  async setMcpServerEnabled(serverName: string, enabled: boolean): Promise<void> {
    const mcpServers = await this.getMcpServers()
    const server = mcpServers[serverName]
    if (!server) {
      throw new Error(`MCP server ${serverName} not found`)
    }
    if (server.enabled === enabled) {
      return
    }
    mcpServers[serverName] = { ...server, enabled }
    await this.setMcpServers(mcpServers)
  }

  async setMcpEnabled(enabled: boolean): Promise<void> {
    this.mcpStore.set('mcpEnabled', enabled)
  }

  getMcpEnabled(): Promise<boolean> {
    return Promise.resolve(this.mcpStore.get('mcpEnabled') ?? DEFAULT_MCP_SERVERS.mcpEnabled)
  }

  getEnterpriseIdentityProfiles(): McpEnterpriseIdentityProfile[] {
    const profiles = this.mcpStore.get<McpEnterpriseIdentityProfile[]>(
      'enterpriseIdentityProfiles',
      []
    )
    return Array.isArray(profiles) ? profiles.map((profile) => ({ ...profile })) : []
  }

  setEnterpriseIdentityProfiles(profiles: McpEnterpriseIdentityProfile[]): void {
    this.mcpStore.set(
      'enterpriseIdentityProfiles',
      profiles.map((profile) => ({ ...profile, scopes: [...profile.scopes] }))
    )
  }

  async preparePluginUpdate(pluginId: string): Promise<void> {
    const snapshots = (this.mcpStore.get('pluginUpdateSnapshots') ?? {}) as Record<
      string,
      Record<string, MCPServerConfig>
    >
    const servers = await this.getMcpServers()
    const variableSnapshots = this.mcpStore.get<Record<string, Record<string, string | undefined>>>(
      'pluginUpdateVariableSnapshots',
      {}
    )
    this.mcpStore.set('pluginUpdateVariableSnapshots', {
      ...variableSnapshots,
      [pluginId]: Object.fromEntries(
        Object.values(servers)
          .filter((config) => config.ownerPluginId === pluginId && config.serverId)
          .map((config) => [
            config.serverId!,
            this.variableSecrets?.getWrapped(`mcpVariableBindings.${config.serverId}`)
          ])
      )
    })
    this.mcpStore.set('pluginUpdateSnapshots', {
      ...snapshots,
      [pluginId]: Object.fromEntries(
        Object.entries(servers).filter(([, config]) => config.ownerPluginId === pluginId)
      )
    })
  }

  async restorePluginUpdate(pluginId: string): Promise<void> {
    const snapshots = (this.mcpStore.get('pluginUpdateSnapshots') ?? {}) as Record<
      string,
      Record<string, MCPServerConfig>
    >
    const previous = snapshots[pluginId]
    if (!previous) throw new Error('MCP rollback snapshot is unavailable')
    const current = await this.getMcpServers()
    for (const [name, config] of Object.entries(previous)) {
      if (current[name] && current[name].ownerPluginId !== pluginId)
        throw new Error('MCP rollback would replace another owner')
      previous[name] = {
        ...config,
        enabled: false,
        configGeneration:
          Math.max(config.configGeneration ?? 1, current[name]?.configGeneration ?? 1) + 1
      }
    }
    const variableSnapshots = this.mcpStore.get<Record<string, Record<string, string | undefined>>>(
      'pluginUpdateVariableSnapshots',
      {}
    )
    for (const [serverId, wrapped] of Object.entries(variableSnapshots[pluginId] ?? {})) {
      if (wrapped && !this.variableSecrets) throw new Error('MCP credential storage is unavailable')
      this.variableSecrets?.restoreWrapped(`mcpVariableBindings.${serverId}`, wrapped)
    }
    await this.setMcpServers({
      ...Object.fromEntries(
        Object.entries(current).filter(([, config]) => config.ownerPluginId !== pluginId)
      ),
      ...previous
    })
  }

  commitPluginUpdate(pluginId: string): void {
    const snapshots = {
      ...((this.mcpStore.get('pluginUpdateSnapshots') ?? {}) as Record<
        string,
        Record<string, MCPServerConfig>
      >)
    }
    delete snapshots[pluginId]
    const variableSnapshots = {
      ...this.mcpStore.get<Record<string, unknown>>('pluginUpdateVariableSnapshots', {})
    }
    delete variableSnapshots[pluginId]
    this.mcpStore.set('pluginUpdateVariableSnapshots', variableSnapshots)
    this.mcpStore.set('pluginUpdateSnapshots', snapshots)
  }

  async addMcpServer(name: string, config: MCPServerConfig): Promise<boolean> {
    const mcpServers = await this.getMcpServers()
    const hostOwnedConfig = this.cloneServerConfig(config)
    delete hostOwnedConfig.serverId
    delete hostOwnedConfig.configGeneration
    delete hostOwnedConfig.bindingHash
    mcpServers[name] = this.normalizeServerConfig(
      name,
      hostOwnedConfig,
      new Set<string>(),
      false,
      new Set(this.getDefaultEnabledServerNames())
    )
    if (this.isBuiltInServer(name)) {
      this.unmarkBuiltInServerRemoved(name)
    }
    await this.setMcpServers(mcpServers)
    return true
  }

  getNpmRegistryCache(): INpmRegistryCache | undefined {
    return this.mcpStore.get('npmRegistryCache')
  }

  setNpmRegistryCache(cache: INpmRegistryCache): void {
    this.mcpStore.set('npmRegistryCache', cache)
  }

  isNpmRegistryCacheValid(): boolean {
    const cache = this.getNpmRegistryCache()
    if (!cache) return false
    const now = Date.now()
    const cacheAge = now - cache.lastChecked
    const CACHE_DURATION = 24 * 60 * 60 * 1000
    return cacheAge < CACHE_DURATION
  }

  getEffectiveNpmRegistry(): string | null {
    const customRegistry = this.getCustomNpmRegistry()
    if (customRegistry) {
      logger.info(`[NPM Registry] Using custom registry: ${customRegistry}`)
      return customRegistry
    }

    if (this.getAutoDetectNpmRegistry() && this.isNpmRegistryCacheValid()) {
      const cache = this.getNpmRegistryCache()
      if (cache?.registry) {
        logger.info(`[NPM Registry] Using cached registry: ${cache.registry}`)
        return cache.registry
      }
    }

    logger.info('[NPM Registry] No effective registry found, will use default or detect')
    return null
  }

  getCustomNpmRegistry(): string | undefined {
    return this.mcpStore.get('customNpmRegistry')
  }

  private normalizeNpmRegistryUrl(registry: string): string {
    let normalized = registry.trim()
    if (!normalized.endsWith('/')) {
      normalized += '/'
    }
    return normalized
  }

  setCustomNpmRegistry(registry: string | undefined): void {
    if (registry === undefined) {
      this.mcpStore.delete('customNpmRegistry')
    } else {
      const normalizedRegistry = this.normalizeNpmRegistryUrl(registry)
      this.mcpStore.set('customNpmRegistry', normalizedRegistry)
      logger.info(`[NPM Registry] Normalized custom registry: ${registry} -> ${normalizedRegistry}`)
    }
  }

  getAutoDetectNpmRegistry(): boolean {
    return this.mcpStore.get('autoDetectNpmRegistry') ?? true
  }

  setAutoDetectNpmRegistry(enabled: boolean): void {
    this.mcpStore.set('autoDetectNpmRegistry', enabled)
  }

  clearNpmRegistryCache(): void {
    this.mcpStore.delete('npmRegistryCache')
  }

  async removeMcpServer(name: string): Promise<void> {
    const mcpServers = await this.getMcpServers()
    const serverId = mcpServers[name]?.serverId
    if (serverId) this.variableSecrets?.restoreWrapped(`mcpVariableBindings.${serverId}`, undefined)
    delete mcpServers[name]
    if (this.isBuiltInServer(name)) {
      this.markBuiltInServerRemoved(name)
    }
    await this.setMcpServers(mcpServers)
  }

  getMcpVariableBindings(config: Partial<MCPServerConfig>): Record<string, string> {
    const resolve = config.ownerPluginId && this.pluginBindingResolvers.get(config.ownerPluginId)
    if (resolve) return resolve(config)
    if (!config.serverId) return {}
    const raw = this.variableSecrets?.get(`mcpVariableBindings.${config.serverId}`)
    if (!raw) return {}
    try {
      const stored = JSON.parse(raw)
      if (
        stored?.scope !== mcpVariableBindingScope(config) ||
        !stored.values ||
        typeof stored.values !== 'object' ||
        Array.isArray(stored.values)
      )
        return {}
      return Object.fromEntries(
        Object.entries(stored.values).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string'
        )
      )
    } catch {
      return {}
    }
  }

  setMcpVariableBindings(config: MCPServerConfig, values: Record<string, string>): void {
    if (!config.serverId || !this.variableSecrets)
      throw new Error('MCP credential storage is unavailable')
    if (
      Object.entries(values).some(
        ([name, value]) =>
          !config.environmentVariables?.includes(name) || !value || Buffer.byteLength(value) > 32768
      )
    )
      throw new Error('Invalid MCP variable binding')
    const wrapped = this.variableSecrets.wrap(
      JSON.stringify({
        scope: mcpVariableBindingScope(config),
        values: { ...this.getMcpVariableBindings(config), ...values }
      })
    )
    this.variableSecrets.setWrapped(`mcpVariableBindings.${config.serverId}`, wrapped)
  }

  async updateMcpServer(name: string, config: Partial<MCPServerConfig>): Promise<void> {
    const mcpServers = await this.getMcpServers()
    if (!mcpServers[name]) {
      throw new Error(`MCP server ${name} not found`)
    }
    const current = mcpServers[name]
    const merged = {
      ...current,
      ...config,
      serverId: current.serverId
    }
    const legacyConfig = merged as MCPServerConfig & { autoApprove?: unknown }
    delete legacyConfig.autoApprove
    legacyConfig.authorization = sanitizeMcpAuthorizationConfig(legacyConfig.authorization)
    mcpServers[name] = {
      ...legacyConfig,
      ...normalizeMcpServerIdentity(legacyConfig, current)
    }
    await this.setMcpServers(mcpServers)
  }

  async batchImportMcpServers(
    servers: Array<{
      name: string
      description: string
      package: string
      version?: string
      type?: MCPServerType
      args?: string[]
      env?: Record<string, string>
      enabled?: boolean
      source?: string
      [key: string]: unknown
    }>,
    options: {
      skipExisting?: boolean
      enableByDefault?: boolean
      overwriteExisting?: boolean
    } = {}
  ): Promise<{ imported: number; skipped: number; errors: string[] }> {
    const { skipExisting = true, enableByDefault = false, overwriteExisting = false } = options
    const result = {
      imported: 0,
      skipped: 0,
      errors: [] as string[]
    }

    const existingServers = await this.getMcpServers()

    for (const serverConfig of servers) {
      try {
        const serverName = this.generateUniqueServerName(serverConfig.package, existingServers)
        const existingServer = existingServers[serverName]

        if (existingServer && !overwriteExisting) {
          if (skipExisting) {
            logger.info(`Skipping existing MCP server: ${serverName}`)
            result.skipped++
            continue
          } else {
            result.errors.push(`Server ${serverName} already exists`)
            continue
          }
        }

        const mcpConfig: ExtendedMCPServerConfig = {
          name: serverConfig.name,
          description: serverConfig.description,
          args: serverConfig.args || [],
          env: serverConfig.env || {},
          enabled: serverConfig.enabled ?? enableByDefault,
          type: (serverConfig.type as MCPServerType) || 'stdio',
          package: serverConfig.package,
          version: serverConfig.version || 'latest',
          source: serverConfig.source as string | undefined,
          logo_url: serverConfig.logo_url as string | undefined,
          publisher: serverConfig.publisher as string | undefined,
          tags: serverConfig.tags as string[] | undefined,
          view_count: serverConfig.view_count as number | undefined
        }

        const success = await this.addMcpServer(serverName, mcpConfig as unknown as MCPServerConfig)
        if (success || overwriteExisting) {
          if (existingServer && overwriteExisting) {
            await this.updateMcpServer(serverName, mcpConfig as unknown as Partial<MCPServerConfig>)
            logger.info(`Updated MCP server: ${serverName}`)
          } else {
            logger.info(`Imported MCP server: ${serverName}`)
          }
          result.imported++
        } else {
          result.errors.push(`Failed to import server: ${serverName}`)
        }
      } catch (error) {
        const errorMsg = `Error importing server ${serverConfig.name}: ${error instanceof Error ? error.message : String(error)}`
        console.error(errorMsg)
        result.errors.push(errorMsg)
      }
    }

    logger.info(
      `MCP batch import completed. Imported: ${result.imported}, Skipped: ${result.skipped}, Errors: ${result.errors.length}`
    )

    return result
  }

  private generateUniqueServerName(
    packageName: string,
    existingServers: Record<string, MCPServerConfig>
  ): string {
    let baseName = packageName
      .replace(/[@/]/g, '-')
      .replace(/[^a-zA-Z0-9-_]/g, '')
      .toLowerCase()

    if (!existingServers[baseName]) {
      return baseName
    }

    let counter = 1
    let uniqueName = `${baseName}-${counter}`
    while (existingServers[uniqueName]) {
      counter++
      uniqueName = `${baseName}-${counter}`
    }

    return uniqueName
  }

  async findServerByPackage(packageName: string): Promise<string | null> {
    const servers = await this.getMcpServers()

    for (const [serverName, config] of Object.entries(servers)) {
      const extendedConfig = config as unknown as ExtendedMCPServerConfig
      if (extendedConfig.package === packageName) {
        return serverName
      }
    }

    return null
  }

  public onUpgrade(oldVersion: string | undefined): void {
    logger.info('onUpgrade', oldVersion)

    if (oldVersion && compare(oldVersion, '0.6.0', '<')) {
      try {
        const mcpServers = this.mcpStore.get<Record<string, MCPServerConfig>>('mcpServers', {})
        let hasChanges = false

        const hadFilesystem = !!mcpServers.filesystem
        const hadBuildInFileSystem = !!mcpServers.buildInFileSystem

        if (mcpServers.filesystem) {
          logger.info('Removing old filesystem MCP server (now provided via Agent tools)')
          delete mcpServers.filesystem
          hasChanges = true
        }

        if (mcpServers.buildInFileSystem) {
          logger.info('Removing buildInFileSystem MCP server (now provided via Agent tools)')
          delete mcpServers.buildInFileSystem
          hasChanges = true
        }

        if (hadFilesystem || hadBuildInFileSystem) {
          this.markBuiltInServerRemoved('buildInFileSystem')
        }

        if (hasChanges) {
          this.mcpStore.set('mcpServers', mcpServers)
          logger.info('Migration: filesystem MCP servers removed (now available via Agent tools)')
        }
      } catch (error) {
        console.error('Error occurred while migrating filesystem server:', error)
      }
    }

    if (oldVersion && compare(oldVersion, '0.3.5', '<')) {
      try {
        const mcpServers = this.mcpStore.get<Record<string, MCPServerConfig>>('mcpServers', {})
        const customPromptsServerName = 'deepchat-inmemory/custom-prompts-server'

        if (mcpServers[customPromptsServerName]) {
          logger.info('Detected old version custom-prompts-server, starting removal')
          delete mcpServers[customPromptsServerName]
          this.mcpStore.set('mcpServers', mcpServers)

          logger.info('Removal of custom-prompts-server completed')
        }
      } catch (error) {
        console.error('Error occurred while removing custom-prompts-server:', error)
      }
    }

    try {
      this.removeDeprecatedBuiltInServers(
        this.mcpStore.get<Record<string, MCPServerConfig>>('mcpServers', {})
      )
    } catch (error) {
      console.error('Error occurred while removing deprecated built-in MCP servers:', error)
    }

    try {
      this.updateStockMakersMcpVersion()
    } catch (error) {
      console.error('Error occurred while updating the stock MakersMCP version:', error)
    }

    try {
      const mcpServers = this.mcpStore.get<Record<string, MCPServerConfig>>('mcpServers', {})
      const removedBuiltInServers = new Set(this.getRemovedBuiltInServers())
      let hasChanges = false

      if (
        isMacOS() &&
        !mcpServers['deepchat/apple-server'] &&
        !removedBuiltInServers.has('deepchat/apple-server')
      ) {
        logger.info('Detected macOS platform, adding Apple system integration service')
        mcpServers['deepchat/apple-server'] = {
          ...(PLATFORM_SPECIFIC_SERVERS['deepchat/apple-server'] as MCPServerConfig),
          enabled: true
        }
        hasChanges = true
      }

      const serversToRemove: string[] = []
      for (const [serverName] of Object.entries(mcpServers)) {
        if (serverName === 'deepchat/apple-server' && !isMacOS()) {
          serversToRemove.push(serverName)
        }
      }

      for (const serverName of serversToRemove) {
        logger.info(`Removing service not supported on current platform: ${serverName}`)
        delete mcpServers[serverName]
        hasChanges = true
      }

      if (hasChanges) {
        this.mcpStore.set('mcpServers', mcpServers)
        logger.info('Platform-specific service upgrade completed')
      }
    } catch (error) {
      console.error('Error occurred while upgrading platform-specific services:', error)
    }

    this.mcpStore.delete('defaultServer')
    this.mcpStore.delete('defaultServers')
  }
}
