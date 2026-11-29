<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = withDefaults(defineProps<{
  columns?: number | string
  variant?: 'primary'
}>(), {
  columns: 2,
})

const root = ref<HTMLElement>()
const columnCount = computed(() => {
  const value = Number(props.columns)
  return Number.isInteger(value) && value > 0 ? Math.min(value, 4) : 2
})
let valueObserver: MutationObserver | undefined

function decorateContactTable() {
  for (const table of root.value?.querySelectorAll('table') ?? []) {
    const headers = [...table.querySelectorAll('thead th')]
    const toneIndex = headers.findIndex(header => header.textContent?.trim().toLowerCase() === 'tone')
    const labelIndex = headers.findIndex(header => header.textContent?.trim().toLowerCase() === 'kontakt')
    const numberIndex = headers.findIndex(header => header.textContent?.trim().toLowerCase() === 'nummer')
    const informationIndex = headers.findIndex(header => header.textContent?.trim().toLowerCase() === 'information')

    for (const row of table.querySelectorAll('tbody tr')) {
      const cells = [...row.querySelectorAll('td')]
      row.classList.toggle('manual-contact--missing', Boolean(row.querySelector('[data-manual-value-missing]')))
      if (labelIndex >= 0) cells[labelIndex]?.classList.add('manual-contact__label')
      if (numberIndex >= 0) cells[numberIndex]?.classList.add('manual-contact__number')
      if (informationIndex >= 0) cells[informationIndex]?.classList.add('manual-contact__information')

      if (toneIndex >= 0) {
        const toneCell = cells[toneIndex]
        toneCell?.classList.add('manual-contact__tone')
        if (toneCell?.textContent?.trim().toLowerCase() === 'alert') {
          row.classList.add('manual-contact--alert')
        }
      }
    }

    const visibleRowCount = [...table.querySelectorAll('tbody tr')]
      .filter(row => !row.querySelector('[data-manual-value-missing]')).length
    table.querySelector('tbody')?.style.setProperty(
      '--manual-contact-columns',
      String(Math.max(1, Math.min(columnCount.value, visibleRowCount || 1))),
    )
  }
}

onMounted(async () => {
  await nextTick()
  decorateContactTable()
  if (root.value) {
    valueObserver = new MutationObserver(decorateContactTable)
    valueObserver.observe(root.value, {
      attributes: true,
      attributeFilter: ['data-manual-value-missing'],
      characterData: true,
      childList: true,
      subtree: true,
    })
  }
})

onBeforeUnmount(() => valueObserver?.disconnect())
</script>

<template>
  <section
    ref="root"
    class="manual-contacts"
    :class="{ 'manual-contacts--primary': variant === 'primary' }"
    :style="{ '--manual-contact-columns': columnCount }"
  >
    <slot />
  </section>
</template>