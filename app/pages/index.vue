<script setup lang="ts">
import { getCategoryPathFromStem, sortCategoriesByTitle } from '~/utils/manualOrdering'

const { data: categoryMetadata } = await useAsyncData('manual-categories', () =>
  queryCollection('categories').all(),
)
const { data: manualPages } = await useAsyncData('manual-pages', () =>
  queryCollection('manualPages').all(),
)

const areas = computed(() => sortCategoriesByTitle(categoryMetadata.value ?? [])
  .map(category => ({
    path: `/${getCategoryPathFromStem(category.stem)}`,
    title: typeof category.meta.title === 'string' ? category.meta.title : '',
  }))
)

const completeManual = ref(true)
const selectedAreaNames = ref<string[]>([])
const activeAreaPaths = computed(() => completeManual.value
  ? areas.value.map(area => area.path)
  : selectedAreaNames.value,
)
const selectedPageCount = computed(() => (manualPages.value ?? [])
  .filter(page => activeAreaPaths.value.some(path => page.path.startsWith(`${path}/`)))
  .length,
)

function toggleArea(areaPath: string, event: Event) {
  const checked = (event.currentTarget as HTMLInputElement).checked
  const selected = new Set(selectedAreaNames.value)

  if (checked) {
    selected.add(areaPath)
  }
  else {
    selected.delete(areaPath)
  }

  selectedAreaNames.value = [...selected]
}

function openPrintView() {
  if (activeAreaPaths.value.length === 0) {
    return
  }

  navigateTo({
    path: '/print',
    query: { area: activeAreaPaths.value.map(path => path.slice(1)) },
  })
}
</script>

<template>
  <main class="page-shell">
    <header class="intro">
      <p class="eyebrow">Din egen beredskapspärm</p>
      <h1>Beredskapshandboken</h1>
      <p class="intro-copy">
        Välj vilka beredskapsområden du vill ha med. Du får en utskriftsvänlig sida per ämne,
        redo att sätta in i din pärm.
      </p>
    </header>

    <form class="selection-form" @submit.prevent="openPrintView">
      <div class="selection-top-action">
        <button class="primary-button" type="submit" :disabled="activeAreaPaths.length === 0">
          Skapa handbok
        </button>
      </div>
      <fieldset class="area-options">
        <legend>Välj beredskapsområden</legend>
        <label class="area-option">
          <input v-model="completeManual" type="checkbox">
          <span class="option-copy">
            <span class="option-title">Komplett beredskapsmanual</span>
            <span class="option-description">Inkluderar alla beredskapsområden och låser urvalet.</span>
          </span>
        </label>
        <label
          v-for="area in areas"
          :key="area.path"
          class="area-option"
          :class="{ 'area-option-disabled': completeManual }"
        >
          <input
            type="checkbox"
            :value="area.path"
            :checked="completeManual || selectedAreaNames.includes(area.path)"
            :disabled="completeManual"
            @change="toggleArea(area.path, $event)"
          >
          <span class="option-copy">
            <span class="option-title">{{ area.title }}</span>
          </span>
        </label>
      </fieldset>

      <div class="selection-footer">
        <p aria-live="polite">
          {{ activeAreaPaths.length }} områden valda · {{ selectedPageCount }} sidor
        </p>
        <button class="primary-button" type="submit" :disabled="activeAreaPaths.length === 0">
          Skapa handbok
        </button>
      </div>
    </form>
  </main>
</template>