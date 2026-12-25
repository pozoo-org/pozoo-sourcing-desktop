<template>
  <section class="w-full h-full" data-testid="provider-catalog">
    <ScrollArea class="w-full h-full">
      <div class="flex flex-col gap-5 p-5">
        <div class="flex flex-col gap-1">
          <h2 class="text-lg font-semibold tracking-[-0.02em]">Model Providers</h2>
          <p class="text-xs text-muted-foreground">
            Connect DeepSeek, OpenAI, Claude, or Gemini with your own API key.
          </p>
        </div>

        <div class="relative max-w-md">
          <Input
            v-model="searchQueryBase"
            data-testid="provider-catalog-search"
            :placeholder="t('settings.provider.catalog.searchPlaceholder')"
            class="h-9 pr-8 text-sm"
            @keydown.esc="searchQueryBase = ''"
          />
          <Icon
            v-if="!searchQueryBase.trim()"
            icon="lucide:search"
            class="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <button
            v-else
            type="button"
            :aria-label="t('common.clear')"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            @click="searchQueryBase = ''"
          >
            <Icon icon="lucide:x" class="h-4 w-4" />
          </button>
        </div>

        <div v-if="primaryProviders.length > 0" class="flex flex-col gap-2.5">
          <div class="text-xs font-medium text-muted-foreground">Recommended</div>
          <div class="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
            <button
              v-for="provider in primaryProviders"
              :key="provider.id"
              :data-provider-id="provider.id"
              type="button"
              class="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 text-start transition-colors hover:border-[#0E4430]/40 hover:bg-accent/50 dark:hover:border-[#26BA83]/45"
              @click="$emit('select', provider.id)"
            >
              <ModelIcon
                :model-id="provider.id"
                :custom-class="'w-5 h-5 shrink-0 text-muted-foreground'"
                :is-dark="themeStore.isDark"
              />
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <span class="truncate text-sm font-medium">{{ t(provider.name) }}</span>
                  <span
                    v-if="provider.id === 'deepseek'"
                    class="rounded-full bg-[#0E4430]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#0E4430] dark:bg-[#26BA83]/15 dark:text-[#26BA83]"
                  >
                    Built-in search
                  </span>
                </div>
                <div class="truncate text-xs text-muted-foreground">
                  {{ provider.baseUrl || t('settings.provider.center.noApiUrl') }}
                </div>
              </div>
              <DcBadge v-if="providerStore.isProviderConfigured(provider.id)" variant="outline">
                {{ t('settings.provider.catalog.configured') }}
              </DcBadge>
              <Icon
                v-else
                icon="lucide:chevron-right"
                class="h-4 w-4 shrink-0 text-muted-foreground"
              />
            </button>
          </div>
        </div>

        <div v-if="secondaryProviders.length > 0" class="flex flex-col gap-2.5">
          <button
            v-if="!hasSearchQuery"
            type="button"
            data-testid="provider-catalog-more-toggle"
            class="flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            @click="showMoreProviders = !showMoreProviders"
          >
            <Icon
              :icon="showMoreProviders ? 'lucide:chevron-down' : 'lucide:chevron-right'"
              class="size-3.5"
            />
            <span>Other API providers ({{ secondaryProviders.length }})</span>
          </button>

          <div
            v-if="hasSearchQuery || showMoreProviders"
            class="grid grid-cols-1 gap-2 lg:grid-cols-2"
          >
            <button
              v-for="provider in secondaryProviders"
              :key="provider.id"
              :data-provider-id="provider.id"
              type="button"
              class="flex items-center gap-3 rounded-lg border border-border/80 bg-card/60 p-3 text-start transition-colors hover:bg-accent/50"
              @click="$emit('select', provider.id)"
            >
              <ModelIcon
                :model-id="provider.id"
                :custom-class="'w-5 h-5 shrink-0 text-muted-foreground'"
                :is-dark="themeStore.isDark"
              />
              <div class="min-w-0 flex-1">
                <div class="truncate text-sm font-medium">{{ t(provider.name) }}</div>
                <div class="truncate text-xs text-muted-foreground">
                  {{ provider.baseUrl || t('settings.provider.center.noApiUrl') }}
                </div>
              </div>
              <DcBadge v-if="providerStore.isProviderConfigured(provider.id)" variant="outline">
                {{ t('settings.provider.catalog.configured') }}
              </DcBadge>
              <Icon
                v-else
                icon="lucide:chevron-right"
                class="h-4 w-4 shrink-0 text-muted-foreground"
              />
            </button>
          </div>
        </div>

        <div
          v-if="primaryProviders.length === 0 && secondaryProviders.length === 0"
          class="py-10 text-center"
        >
          <p class="text-sm text-muted-foreground">
            {{ t('settings.provider.catalog.noResults') }}
          </p>
        </div>

        <button
          data-testid="catalog-add-custom"
          type="button"
          class="flex items-center gap-3 rounded-xl border border-dashed border-border p-3 text-start transition-colors hover:bg-accent/40"
          @click="$emit('add-custom')"
        >
          <Icon icon="lucide:plus" class="h-4 w-4 shrink-0 text-muted-foreground" />
          <div class="min-w-0 flex-1">
            <div class="truncate text-sm font-medium">
              {{ t('settings.provider.addCustomProvider') }}
            </div>
            <div class="truncate text-xs text-muted-foreground">
              {{ t('settings.provider.dialog.addCustomProvider.description') }}
            </div>
          </div>
          <Icon icon="lucide:chevron-right" class="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </div>
    </ScrollArea>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { refDebounced } from '@vueuse/core'
import { Icon } from '@iconify/vue'
import { Input } from '@shadcn/components/ui/input'
import { ScrollArea } from '@shadcn/components/ui/scroll-area'
import { DcBadge } from '@dc-ui/components/badge'
import ModelIcon from '@/components/icons/ModelIcon.vue'
import { useProviderStore } from '@/stores/providerStore'
import { useThemeStore } from '@/stores/theme'

defineEmits<{
  select: [providerId: string]
  'add-custom': []
}>()

const PRIMARY_ORDER = ['deepseek', 'openai', 'anthropic', 'gemini', 'openrouter']

const { t } = useI18n()
const providerStore = useProviderStore()
const themeStore = useThemeStore()

const searchQueryBase = ref('')
const searchQuery = refDebounced(searchQueryBase, 150)
const showMoreProviders = ref(false)

const hasSearchQuery = computed(() => searchQuery.value.trim().length > 0)

const catalogProviders = computed(() =>
  providerStore.sortedProviders.filter(
    (provider) => provider.id !== 'acp' && provider.id !== 'magpie'
  )
)

const filteredProviders = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query) {
    return catalogProviders.value
  }
  return catalogProviders.value.filter(
    (provider) =>
      t(provider.name).toLowerCase().includes(query) || provider.id.toLowerCase().includes(query)
  )
})

const primaryProviders = computed(() => {
  const map = new Map(filteredProviders.value.map((p) => [p.id, p]))
  return PRIMARY_ORDER.map((id) => map.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p))
})

const secondaryProviders = computed(() => {
  const primarySet = new Set(PRIMARY_ORDER)
  return filteredProviders.value.filter((p) => !primarySet.has(p.id))
})
</script>
