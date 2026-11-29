<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue'

import ManualListItem from '~/components/ManualListItem.vue'
import { getDocumentTitle } from '~/utils/documentTitle'
import { getCategoryTitleForPage, sortManualPagesByCategoryAndTitle } from '~/utils/manualOrdering'

const route = useRoute()
const showHoleMarkers = ref(true)
const previewViewport = ref<HTMLElement | null>(null)
const previewScale = ref(1)
const pageWidthPx = 210 * 96 / 25.4
const pageHeightPx = 297 * 96 / 25.4
const holePositions = [
  'var(--manual-hole-y-1)',
  'var(--manual-hole-y-2)',
  'var(--manual-hole-y-3)',
  'var(--manual-hole-y-4)',
]

const contentComponents = {
  Header: defineAsyncComponent(() => import('~/components/content/Header.vue')),
  Columns: defineAsyncComponent(() => import('~/components/content/Columns.vue')),
  Callout: defineAsyncComponent(() => import('~/components/content/Callout.vue')),
  Contacts: defineAsyncComponent(() => import('~/components/content/Contacts.vue')),
  WriteIn: defineAsyncComponent(() => import('~/components/content/WriteIn.vue')),
  Footer: defineAsyncComponent(() => import('~/components/content/Footer.vue')),
  li: ManualListItem,
}

const selectedAreas = computed(() => {
  const requested = route.query.area
  const values = Array.isArray(requested) ? requested : [requested]

  return [...new Set(values
    .filter((area): area is string => typeof area === 'string')
    .map(area => `/${area.replace(/^\/+|\/+$/g, '')}`))]
})

const { data: printData } = await useAsyncData(
  () => `print-${selectedAreas.value.join(',')}`,
  async () => {
    const [pages, categories] = await Promise.all([
      queryCollection('manualPages').all(),
      queryCollection('categories').all(),
    ])

    return {
      categories,
      pages: sortManualPagesByCategoryAndTitle(
        pages.filter(page => selectedAreas.value.some(area => page.path.startsWith(`${area}/`))),
        categories,
        getDocumentTitle,
      ),
    }
  },
)

const selectedPages = computed(() => printData.value?.pages)
const isSinglePage = computed(() => selectedPages.value?.length === 1)
const previewFrameStyle = computed(() => ({
  width: `${pageWidthPx * previewScale.value}px`,
  height: `${pageHeightPx * previewScale.value}px`,
  '--preview-scale': String(previewScale.value),
}))

let previewResizeObserver: ResizeObserver | undefined

function updatePreviewScale() {
  const viewport = previewViewport.value
  if (!viewport) return

  const style = window.getComputedStyle(viewport)
  const horizontalPadding = Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight)
  const verticalPadding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom)
  const availableWidth = viewport.clientWidth - horizontalPadding
  const availableHeight = viewport.clientHeight - verticalPadding
  const widthScale = availableWidth / pageWidthPx
  const heightScale = isSinglePage.value ? availableHeight / pageHeightPx : 1

  previewScale.value = Math.max(0, Math.min(widthScale, heightScale, 1))
}

onMounted(() => {
  previewResizeObserver = new ResizeObserver(updatePreviewScale)
  if (previewViewport.value) previewResizeObserver.observe(previewViewport.value)
  updatePreviewScale()
})

watch(isSinglePage, async () => {
  await nextTick()
  updatePreviewScale()
})

onBeforeUnmount(() => previewResizeObserver?.disconnect())

function printManual() {
  window.print()
}

function categoryTitle(page: (typeof selectedPages.value)[number]) {
  return getCategoryTitleForPage(page, printData.value?.categories ?? [])
}
</script>

<template>
  <main class="print-page">
    <nav class="print-toolbar screen-only" aria-label="Utskriftsalternativ">
      <NuxtLink to="/">Tillbaka och ändra urval</NuxtLink>
      <label class="hole-toggle">
        <input v-model="showHoleMarkers" type="checkbox">
        Visa hålmarkeringar
      </label>
      <button
        v-if="selectedPages && selectedPages.length > 0"
        class="primary-button"
        type="button"
        @click="printManual"
      >
        Skriv ut
      </button>
    </nav>

    <section v-if="!selectedPages?.length" class="empty-state screen-only">
      <h1>Inga beredskapsområden valda</h1>
      <p>Välj minst ett område för att skapa din utskriftsversion.</p>
      <NuxtLink class="primary-button link-button" to="/">Välj beredskapsområden</NuxtLink>
    </section>

    <div
      v-if="selectedPages?.length"
      ref="previewViewport"
      class="preview-viewport"
      :class="isSinglePage ? 'preview-viewport--single' : 'preview-viewport--multiple'"
    >
      <div class="preview-stack">
        <div
          v-for="page in selectedPages"
          :key="page.path"
          class="manual-sheet-frame"
          :style="previewFrameStyle"
        >
          <article
            class="manual-sheet"
            :aria-label="getDocumentTitle(page)"
            :style="{ '--manual-category-title': JSON.stringify(categoryTitle(page)) }"
          >
            <ContentRenderer :value="page" :components="contentComponents" />
            <div v-if="showHoleMarkers" class="manual-hole-markers" aria-hidden="true">
              <span
                v-for="position in holePositions"
                :key="position"
                class="manual-hole-marker"
                :style="{ '--manual-hole-y': position }"
              />
            </div>
          </article>
        </div>
      </div>
    </div>
  </main>
</template>