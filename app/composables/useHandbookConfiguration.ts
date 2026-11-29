import { onBeforeUnmount, onMounted, watch, type MaybeRefOrGetter, toValue } from 'vue'
import { municipalityById } from '~/data/municipalities'
import {
  createDefaultConfiguration,
  deserializeConfiguration,
  serializeConfiguration,
} from '~/utils/handbookConfiguration'
import type { HandbookConfiguration } from '~/types/handbook'

export function useHandbookConfiguration(areaIds: MaybeRefOrGetter<ReadonlySet<string>>) {
  const configuration = useState<HandbookConfiguration>(
    'handbook-configuration',
    createDefaultConfiguration,
  )
  const initialConfigurationFragment = useState('handbook-initial-configuration-fragment', () => '')
  const ready = useState('handbook-configuration-ready', () => false)
  const message = useState('handbook-configuration-message', () => '')
  const knownMunicipalityIds = new Set(municipalityById.keys())

  function restore(fragment: string) {
    const result = deserializeConfiguration(
      fragment,
      toValue(areaIds),
      knownMunicipalityIds,
    )
    configuration.value = result.configuration
    message.value = result.issues.join(' ')
  }

  function syncUrl() {
    if (!import.meta.client || !ready.value) return
    const fragment = serializeConfiguration(configuration.value)
    const url = `${window.location.pathname}${window.location.search}#${fragment}`
    window.history.replaceState(window.history.state, '', url)
  }

  const stopWatching = watch(configuration, syncUrl, { deep: true })

  function handleHashChange() {
    const fragment = window.location.hash
    if (!fragment || fragment.startsWith('#v1=')) restore(fragment)
    else if (ready.value) syncUrl()
  }

  onMounted(() => {
    const currentFragment = window.location.hash
    const fragment = currentFragment.startsWith('#v1=')
      ? currentFragment
      : initialConfigurationFragment.value || currentFragment
    const hasConfigurationFragment = fragment.startsWith('#v1=')
    const fragmentMatchesCurrentConfiguration = fragment.slice(1) === serializeConfiguration(configuration.value)

    if (!ready.value || (hasConfigurationFragment && !fragmentMatchesCurrentConfiguration)) {
      restore(fragment)
      ready.value = true
      syncUrl()
    }
    initialConfigurationFragment.value = ''
    window.addEventListener('hashchange', handleHashChange)
  })

  onBeforeUnmount(() => {
    stopWatching()
    if (import.meta.client) window.removeEventListener('hashchange', handleHashChange)
  })

  return { configuration, ready, message }
}