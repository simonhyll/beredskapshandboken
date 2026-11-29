<script setup lang="ts">
import { computed, inject, type ComputedRef } from 'vue'
import { resolveDocumentValue } from '~/utils/documentData'
import type { HandbookConfiguration } from '~/types/handbook'

const props = defineProps<{ name: string }>()

interface DocumentContext {
  metadata: unknown
}

const context = inject<ComputedRef<DocumentContext> | undefined>('manual-document-context', undefined)
const configuration = useState<HandbookConfiguration>('handbook-configuration')
const value = computed(() => {
  if (!context?.value) return undefined
  return resolveDocumentValue(
    props.name,
    context.value.metadata,
    configuration.value.municipalityId,
    configuration.value.household,
  )
})
</script>

<template>
  <span
    class="manual-value"
    :class="{ 'manual-value--missing': value === undefined || value === '' }"
    :data-manual-value-missing="value === undefined || value === '' ? 'true' : undefined"
  >{{ value ?? '' }}</span>
</template>