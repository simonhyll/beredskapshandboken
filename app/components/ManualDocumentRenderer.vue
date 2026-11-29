<script setup lang="ts">
import { computed, defineAsyncComponent, provide } from 'vue'
import ManualListItem from '~/components/ManualListItem.vue'

const props = defineProps<{
  page: {
    body: unknown
    data?: unknown
    kommuner?: unknown
  }
}>()

provide('manual-document-context', computed(() => ({
  metadata: {
    data: props.page.data,
    kommuner: props.page.kommuner,
  },
})))

const DynamicValue = defineAsyncComponent(() => import('~/components/content/Value.vue'))
const components = {
  Value: DynamicValue,
  value: DynamicValue,
  Header: defineAsyncComponent(() => import('~/components/content/Header.vue')),
  Columns: defineAsyncComponent(() => import('~/components/content/Columns.vue')),
  Callout: defineAsyncComponent(() => import('~/components/content/Callout.vue')),
  Contacts: defineAsyncComponent(() => import('~/components/content/Contacts.vue')),
  WriteIn: defineAsyncComponent(() => import('~/components/content/WriteIn.vue')),
  Footer: defineAsyncComponent(() => import('~/components/content/Footer.vue')),
  IllustratedChecklist: defineAsyncComponent(() => import('~/components/content/IllustratedChecklist.vue')),
  li: ManualListItem,
}
</script>

<template>
  <ContentRenderer :value="page" :components="components" />
</template>