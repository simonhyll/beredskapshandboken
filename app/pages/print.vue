<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ManualMetadataSheet from '~/components/ManualMetadataSheet.vue'
import ManualDocumentRenderer from '~/components/ManualDocumentRenderer.vue'
import { municipalityById } from '~/data/municipalities'
import { getDocumentTitle } from '~/utils/documentTitle'
import { filterManualPagesByRelevance, isHouseholdRelevanceFilteringActive } from '~/utils/documentRelevance'
import { createDocumentDataResolver } from '~/utils/documentData'
import {
  getCategoryIdFromStem,
  getCategoryHeaderTitleForPage,
  getCategoryPathFromStem,
  getManualCategoryColor,
  getManualAreaEntries,
  getPageCategoryId,
  getPageCategoryPath,
  sortCategoriesByTitle,
  sortManualPagesByCategoryAndTitle,
} from '~/utils/manualOrdering'
import { serializeConfiguration } from '~/utils/handbookConfiguration'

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

const { data: printData } = await useAsyncData('print-data', async () => {
  const [pages, categories, dataSources] = await Promise.all([
    queryCollection('manualPages').all(),
    queryCollection('categories').all(),
    queryCollection('sharedData').all(),
  ])

  const resolvePageData = createDocumentDataResolver(dataSources)

  return {
    categories,
    pages: pages.map(resolvePageData),
  }
})

const availableAreaIds = computed(() => new Set(
  sortCategoriesByTitle(printData.value?.categories ?? []).map(category => getCategoryIdFromStem(category.stem)),
))
const { configuration, ready: configurationReady, message: configurationMessage } = useHandbookConfiguration(availableAreaIds)
const relevanceFilteringActive = computed(() => isHouseholdRelevanceFilteringActive(configuration.value))
const relevantPages = computed(() => filterManualPagesByRelevance(
  printData.value?.pages ?? [],
  configuration.value.household,
  relevanceFilteringActive.value,
))
const activeAreaIds = computed(() => configuration.value.areaIds === null
  ? [...availableAreaIds.value]
  : configuration.value.areaIds.filter(id => availableAreaIds.value.has(id)),
)
const selectedPages = computed(() => {
  if (!configurationReady.value || !printData.value) return []

  return sortManualPagesByCategoryAndTitle(
    relevantPages.value.filter((page) => {
      const selectedArea = activeAreaIds.value.includes(getPageCategoryId(page.path))
      const selectedDocument = configuration.value.documentIds === undefined
        || configuration.value.documentIds.includes(page.path.replace(/^\//, ''))
      return selectedArea && selectedDocument
    }),
    printData.value.categories,
    getDocumentTitle,
  )
})
const firstPageByAreaId = computed(() => {
  const firstPages = new Map<string, string>()

  for (const page of selectedPages.value) {
    const areaId = getPageCategoryId(page.path)
    if (!firstPages.has(areaId)) firstPages.set(areaId, page.path)
  }

  return firstPages
})
const selectedAreas = computed(() => sortCategoriesByTitle(printData.value?.categories ?? [])
  .filter((category) => {
    const categoryPath = getCategoryPathFromStem(category.stem)
    return activeAreaIds.value.includes(getCategoryIdFromStem(category.stem))
      && selectedPages.value.some(page => getPageCategoryPath(page.path) === categoryPath)
  })
  .map(category => ({
    id: getCategoryIdFromStem(category.stem),
    path: getCategoryPathFromStem(category.stem),
    title: typeof category.meta?.title === 'string' ? category.meta.title : '',
    color: getManualCategoryColor(category, printData.value?.categories ?? []),
    pageCount: selectedPages.value.filter(page =>
      getCategoryPathFromStem(category.stem) === getPageCategoryPath(page.path),
    ).length,
  }))
  .filter(category => category.title),
)
const selectedAreaByPath = computed(() => new Map(selectedAreas.value.map(area => [area.path, area])))
const metadataAreaEntries = computed(() => getManualAreaEntries(printData.value?.categories ?? []).flatMap((entry) => {
  if (entry.type === 'group') {
    const areas = entry.categories.flatMap((category) => {
      const area = selectedAreaByPath.value.get(getCategoryPathFromStem(category.stem))
      return area ? [area] : []
    })

    return areas.length
      ? [{ id: entry.id, title: entry.title, color: entry.color, areas }]
      : []
  }

  const path = getCategoryPathFromStem(entry.category.stem)
  const area = selectedAreaByPath.value.get(path)
  return area ? [{ id: path, color: area.color, areas: [area] }] : []
}))
const selectedCategoryCount = computed(() => selectedAreas.value.length)
const totalPageCount = computed(() => selectedPages.value.length + 1)
const isSinglePage = computed(() => totalPageCount.value === 1)
const backLink = computed(() => `/#${serializeConfiguration(configuration.value)}`)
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

watch(previewViewport, (viewport) => {
  if (!previewResizeObserver) return
  if (viewport) previewResizeObserver.observe(viewport)
  updatePreviewScale()
}, { flush: 'post' })

watch(isSinglePage, async () => {
  await nextTick()
  updatePreviewScale()
})

onBeforeUnmount(() => previewResizeObserver?.disconnect())

function printManual() {
  window.print()
}

function categoryTitle(page: (typeof selectedPages.value)[number]) {
  return getCategoryHeaderTitleForPage(page, printData.value?.categories ?? [])
}

function categoryColor(page: (typeof selectedPages.value)[number]) {
  return getCategoryColorForPage(page, printData.value?.categories ?? [])
}
</script>

<template>
  <main class="print-page">
    <nav class="print-toolbar screen-only" aria-label="Utskriftsalternativ">
      <NuxtLink :to="backLink">Tillbaka och ändra urval</NuxtLink>
      <label class="hole-toggle">
        <input v-model="showHoleMarkers" type="checkbox">
        Visa hålmarkeringar
      </label>
      <button
        v-if="configurationReady"
        class="primary-button"
        type="button"
        @click="printManual"
      >
        Skriv ut
      </button>
    </nav>

    <p v-if="configurationMessage" class="configuration-message screen-only" role="status">
      {{ configurationMessage }}
    </p>

    <section v-if="configurationReady && !selectedPages.length" class="empty-state screen-only">
      <h1>Inga innehållsblad valda</h1>
      <p>Metadatabladet ingår ändå. Gå tillbaka och välj minst ett beredskapsområde för en fullständig handbok.</p>
      <NuxtLink class="primary-button link-button" :to="backLink">Välj beredskapsområden</NuxtLink>
    </section>

    <div
      v-if="configurationReady"
      ref="previewViewport"
      class="preview-viewport"
      :class="isSinglePage ? 'preview-viewport--single' : 'preview-viewport--multiple'"
    >
      <div class="preview-stack">
        <div class="manual-sheet-frame" :style="previewFrameStyle">
          <ManualMetadataSheet
            :configuration="configuration"
            :municipality="configuration.municipalityId ? municipalityById.get(configuration.municipalityId) : undefined"
            :area-count="selectedCategoryCount"
            :area-entries="metadataAreaEntries"
            :page-count="selectedPages.length"
            :show-hole-markers="showHoleMarkers"
          />
        </div>
        <div
          v-for="page in selectedPages"
          :key="page.path"
          class="manual-sheet-frame"
          :style="previewFrameStyle"
        >
          <article
            class="manual-sheet"
            :id="firstPageByAreaId.get(getPageCategoryId(page.path)) === page.path ? `manual-category-${getPageCategoryId(page.path)}` : undefined"
            :aria-label="getDocumentTitle(page)"
            :data-document-id="page.path.replace(/^\//, '')"
            :style="{
              '--manual-category-title': JSON.stringify(categoryTitle(page)),
              '--manual-category-color': categoryColor(page),
            }"
          >
            <ManualDocumentRenderer :page="page" />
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