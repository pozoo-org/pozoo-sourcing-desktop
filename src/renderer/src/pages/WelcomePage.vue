<template>
  <div
    data-testid="pozoo-welcome-page"
    class="relative flex h-full w-full flex-col overflow-y-auto bg-background window-drag-region"
  >
    <div class="mx-auto flex flex-1 w-full max-w-[560px] flex-col items-center justify-center px-6 py-10">
      <div class="mb-5">
        <img
          src="@/assets/logo-dark.png"
          class="size-14 rounded-2xl shadow-[var(--dc-panel-shadow)]"
          alt="Pozoo"
          loading="lazy"
        />
      </div>

      <h1 class="mb-2 text-center text-[28px] font-semibold tracking-[-0.03em] text-foreground">
        Welcome to Pozoo
      </h1>
      <p class="mb-8 max-w-md text-center text-sm leading-relaxed text-muted-foreground">
        Connect your AI model to start sourcing audited global factories and messaging suppliers
        directly on WhatsApp.
      </p>

      <div
        data-testid="welcome-provider-grid"
        class="mb-5 grid w-full grid-cols-2 gap-2.5"
      >
        <button
          v-for="provider in coreProviders"
          :key="provider.id"
          type="button"
          :data-testid="`welcome-provider-${provider.id}`"
          class="group flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3.5 text-left transition-colors hover:border-[#0E4430]/40 hover:bg-accent/50 active:scale-[0.985] dark:hover:border-[#26BA83]/45"
          @click="openProviderConfig(provider.id)"
        >
          <div
            class="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background"
          >
            <ModelIcon
              :model-id="provider.iconId"
              custom-class="w-5 h-5"
              :is-dark="themeStore.isDark"
            />
          </div>
          <div class="flex min-w-0 flex-1 items-center gap-1.5">
            <span class="whitespace-nowrap text-sm font-medium text-foreground">{{
              provider.label
            }}</span>
            <span
              v-if="provider.recommended"
              class="ms-auto shrink-0 rounded-full bg-[#0E4430]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#0E4430] dark:bg-[#26BA83]/15 dark:text-[#26BA83]"
            >
              Recommended
            </span>
          </div>
        </button>
      </div>

      <div class="mb-4 flex w-full items-center gap-3">
        <div class="h-px flex-1 bg-border" />
        <span class="text-xs text-muted-foreground">or sign in without an API key</span>
        <div class="h-px flex-1 bg-border" />
      </div>

      <div
        data-testid="welcome-chatgpt"
        class="mb-6 flex w-full flex-col items-center gap-2 text-center"
      >
        <ContinueWithChatGPTButton
          v-if="!chatgpt.isPending.value && !chatgpt.isConnected.value"
          :loading="chatgpt.busy.value"
          @click="chatgpt.startLogin(chatgpt.status.value.state === 'plan-disabled')"
        />
        <div
          v-if="chatgpt.isPending.value"
          data-testid="welcome-chatgpt-pending"
          class="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground"
        >
          <Spinner class="size-3.5" />
          <span>{{ t('chatgpt.waiting') }}</span>
          <button
            type="button"
            class="underline-offset-2 hover:underline"
            @click="chatgpt.reopenBrowser"
          >
            {{ t('chatgpt.reopenBrowser') }}
          </button>
          <button
            type="button"
            class="underline-offset-2 hover:underline"
            @click="chatgpt.cancelLogin"
          >
            {{ t('common.cancel') }}
          </button>
        </div>
        <div
          v-else-if="chatgpt.isConnected.value"
          data-testid="welcome-chatgpt-connected"
          class="flex flex-wrap items-center justify-center gap-2 text-sm"
        >
          <span class="text-foreground/85">
            {{
              chatgpt.status.value.email
                ? t('chatgpt.connectedAs', { email: chatgpt.status.value.email })
                : t('chatgpt.connected')
            }}
          </span>
          <button
            type="button"
            class="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            @click="enterWorkspace"
          >
            Enter workspace
          </button>
        </div>
        <p
          v-else-if="chatgpt.status.value.state === 'plan-disabled'"
          class="text-xs text-muted-foreground"
        >
          {{ t('chatgpt.planDisabled') }}
        </p>
        <p v-else-if="chatgpt.status.value.state === 'error'" class="text-xs text-muted-foreground">
          {{ t('chatgpt.signInFailed') }}
        </p>
      </div>

      <div class="flex items-center justify-center gap-5 text-xs">
        <button
          type="button"
          data-testid="welcome-more-providers"
          class="text-muted-foreground transition-colors hover:text-foreground"
          @click="openProviderConfig()"
        >
          More model providers
        </button>
        <span class="text-border" aria-hidden="true">|</span>
        <button
          type="button"
          data-testid="welcome-enter-workspace"
          class="inline-flex items-center gap-1 font-medium text-[#0E4430] transition-colors hover:opacity-80 dark:text-[#26BA83]"
          @click="enterWorkspace"
        >
          <span>Enter workspace</span>
          <Icon icon="lucide:arrow-right" class="size-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { watch } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { createConfigClient } from '@api/ConfigClient'
import { createOnboardingClient } from '@api/OnboardingClient'
import { useThemeStore } from '@/stores/theme'
import { usePageRouterStore } from '@/stores/ui/pageRouter'
import ModelIcon from '@/components/icons/ModelIcon.vue'
import ContinueWithChatGPTButton from '@/components/chatgpt/ContinueWithChatGPTButton.vue'
import { Spinner } from '@shadcn/components/ui/spinner'
import { useChatGPTAuth } from '@/composables/useChatGPTAuth'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const configClient = createConfigClient()
const onboardingClient = createOnboardingClient()
const themeStore = useThemeStore()
const pageRouter = usePageRouterStore()
const chatgpt = useChatGPTAuth()

const coreProviders = [
  {
    id: 'deepseek',
    iconId: 'deepseek',
    label: 'DeepSeek',
    recommended: true
  },
  {
    id: 'openai',
    iconId: 'openai',
    label: 'OpenAI',
    recommended: false
  },
  {
    id: 'anthropic',
    iconId: 'claude',
    label: 'Claude',
    recommended: false
  },
  {
    id: 'gemini',
    iconId: 'gemini',
    label: 'Gemini',
    recommended: false
  }
]

const openProviderConfig = async (providerId?: string) => {
  await configClient.openSettings({
    routeName: 'settings-provider',
    params: providerId ? { providerId } : undefined
  })
}

const enterWorkspace = async () => {
  try {
    await onboardingClient.complete({ force: true })
  } catch (error) {
    console.warn('Failed to mark onboarding complete:', error)
  }
  pageRouter.goToNewThread({ refresh: true })
  if (route.name === 'welcome') {
    await router.replace({ name: 'chat' })
  }
}

watch(
  () => chatgpt.status.value.state,
  async (state, previous) => {
    if (state !== 'authenticated' || previous !== 'pending-browser') return
    await enterWorkspace()
  }
)
</script>

<style scoped>
.window-drag-region {
  -webkit-app-region: drag;
}

button,
a,
input,
select,
textarea,
[role='button'] {
  -webkit-app-region: no-drag;
}
</style>
