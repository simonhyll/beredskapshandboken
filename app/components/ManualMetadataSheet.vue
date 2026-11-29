<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { HandbookConfiguration, Municipality } from '~/types/handbook'
import { isHouseholdRelevanceFilteringActive } from '~/utils/documentRelevance'
import { deriveHouseholdSummary } from '~/utils/household'
import { serializeConfiguration } from '~/utils/handbookConfiguration'
import { getContrastingManualTextColor } from '~/utils/manualOrdering'

interface MetadataArea {
  id: string
  path: string
  title: string
  color: string
  pageCount: number
}

interface MetadataAreaEntry {
  id: string
  title?: string
  color: string
  areas: MetadataArea[]
}

const props = defineProps<{
  configuration: HandbookConfiguration
  municipality?: Municipality
  areaCount: number
  areaEntries: MetadataAreaEntry[]
  pageCount: number
  showHoleMarkers: boolean
}>()

const site = useSiteConfig()
const generatedDate = ref('')
const holePositions = [
  'var(--manual-hole-y-1)',
  'var(--manual-hole-y-2)',
  'var(--manual-hole-y-3)',
  'var(--manual-hole-y-4)',
]

const householdSummary = computed(() => deriveHouseholdSummary(props.configuration.household))
const relevanceFilteringActive = computed(() => isHouseholdRelevanceFilteringActive(props.configuration))
const areaGroupsContainer = ref<HTMLElement | null>(null)
const areaGroupHeights = ref<number[]>([])

function navigateToArea(areaId: string) {
  document.getElementById(`manual-category-${areaId}`)?.scrollIntoView({
    behavior: 'smooth',
    block: 'start',
  })
}

const numberedAreaEntries = computed(() => {
  let number = 0

  return props.areaEntries.map(entry => ({
    ...entry,
    areas: entry.areas.map(area => ({ ...area, number: ++number })),
  }))
})
const metadataAreaColumnCount = computed(() =>
  Math.max(1, Math.min(props.areaCount >= 12 ? 3 : 2, numberedAreaEntries.value.length)),
)
const numberedAreaColumns = computed(() => {
  const entries = numberedAreaEntries.value
  const columnCount = metadataAreaColumnCount.value
  const groupGap = 96 / 25.4
  const heights = entries.map((entry, index) =>
    areaGroupHeights.value[index] ?? entry.areas.length * 17 + 16,
  )
  const cumulativeHeights = [0]
  heights.forEach((height) => {
    cumulativeHeights.push(cumulativeHeights.at(-1)! + height)
  })

  let bestRanges: Array<[number, number]> = []
  let bestSpread = Number.POSITIVE_INFINITY
  let bestVariance = Number.POSITIVE_INFINITY
  const findBalancedRanges = (start: number, ranges: Array<[number, number]>) => {
    if (ranges.length === columnCount - 1) {
      const completedRanges = [...ranges, [start, entries.length] as [number, number]]
      const columnHeights = completedRanges.map(([from, to]) =>
        cumulativeHeights[to]! - cumulativeHeights[from]! + Math.max(0, to - from - 1) * groupGap,
      )
      const spread = Math.max(...columnHeights) - Math.min(...columnHeights)
      const average = columnHeights.reduce((total, height) => total + height, 0) / columnCount
      const variance = columnHeights.reduce((total, height) => total + (height - average) ** 2, 0)

      if (spread < bestSpread || (spread === bestSpread && variance < bestVariance)) {
        bestSpread = spread
        bestVariance = variance
        bestRanges = completedRanges
      }
      return
    }

    const remainingColumns = columnCount - ranges.length
    const lastEnd = entries.length - (remainingColumns - 1)
    for (let end = start + 1; end <= lastEnd; end += 1) {
      findBalancedRanges(end, [...ranges, [start, end]])
    }
  }

  findBalancedRanges(0, [])
  return bestRanges.map(([start, end]) => entries.slice(start, end))
})
const publicSite = computed(() => {
  if (typeof site.url !== 'string' || !site.url) return undefined
  const baseUrl = site.url.endsWith('/') ? site.url : `${site.url}/`
  const url = new URL(baseUrl)
  return {
    href: url.href,
    label: `${url.host}${url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')}`,
  }
})
const qrUrl = computed(() => {
  if (!publicSite.value) return ''
  const url = new URL('print', publicSite.value.href)
  url.hash = serializeConfiguration(props.configuration)
  return url.toString()
})

const measureAreaGroups = async () => {
  await nextTick()
  await document.fonts.ready
  const container = areaGroupsContainer.value
  if (!container) return

  const groups = [...container.querySelectorAll<HTMLElement>('.manual-metadata-area-group')]
  if (groups.length === numberedAreaEntries.value.length) {
    areaGroupHeights.value = groups.map(group => group.getBoundingClientRect().height)
  }
}

watch(numberedAreaEntries, measureAreaGroups)

onMounted(() => {
  measureAreaGroups()
  generatedDate.value = new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'long',
  }).format(new Date())
})
</script>

<template>
  <article class="manual-sheet manual-metadata-sheet" aria-label="Beredskapshandbokens metadatablad">
    <header class="manual-metadata-header">
      <p class="manual-metadata-eyebrow">Handbokens inställningar</p>
      <h1>Beredskapshandboken</h1>
      <p class="manual-metadata-subtitle">Ett ideellt, kostnadsfritt verktyg för att skapa en handbok anpassad efter ditt hushåll.</p>
    </header>

    <section class="manual-metadata-summary" aria-label="Handbokens sammanfattning">
      <div class="manual-metadata-summary-item">
        <span class="manual-metadata-summary-label">Bostadsort</span>
        <strong>{{ municipality?.name ?? 'Inte angiven' }}</strong>
        <span class="manual-metadata-summary-detail">{{ municipality?.regionName ?? '' }}</span>
      </div>
      <div class="manual-metadata-summary-item">
        <span class="manual-metadata-summary-label">Hushåll</span>
        <strong>{{ householdSummary.specified ? `${householdSummary.personCount} ${householdSummary.personCount === 1 ? 'person' : 'personer'}` : 'Inte angivet' }}</strong>
        <span class="manual-metadata-summary-detail">
          {{ householdSummary.specified ? `${householdSummary.petCount} husdjur · ${householdSummary.livestockCount} boskap` : '' }}
        </span>
      </div>
      <div class="manual-metadata-summary-item">
        <span class="manual-metadata-summary-label">Beredskapsområden</span>
        <strong>{{ areaCount }} {{ areaCount === 1 ? 'område' : 'områden' }}</strong>
        <span class="manual-metadata-summary-detail">{{ relevanceFilteringActive ? 'Filtrerad' : 'Ofiltrerad' }}</span>
      </div>
      <div class="manual-metadata-summary-item">
        <span class="manual-metadata-summary-label">Innehållsblad</span>
        <strong>{{ pageCount }}</strong>
        <span class="manual-metadata-summary-detail">{{ generatedDate ? `Skapad ${generatedDate}` : 'Skapas' }}</span>
      </div>
    </section>

    <section
      class="manual-metadata-areas"
      :class="{ 'manual-metadata-areas--three-columns': areaCount >= 12 }"
      aria-label="Valda beredskapsområden"
    >
      <h2>Områden i handboken</h2>
      <div
        ref="areaGroupsContainer"
        class="manual-metadata-area-groups"
        :style="{ '--metadata-area-columns': metadataAreaColumnCount }"
      >
        <div v-for="(column, columnIndex) in numberedAreaColumns" :key="columnIndex" class="manual-metadata-area-column">
          <section
            v-for="entry in column"
            :key="entry.id"
            class="manual-metadata-area-group"
            :class="{ 'manual-metadata-area-group--single': !entry.title }"
            :data-area-group="entry.id"
            :aria-label="entry.title || entry.areas[0]?.title"
            :style="{
              '--area-group-color': entry.color,
              '--area-group-text-color': getContrastingManualTextColor(entry.color),
            }"
          >
            <h3 v-if="entry.title" class="manual-metadata-area-group-title">{{ entry.title }}</h3>
            <ul>
              <li v-for="area in entry.areas" :key="area.id" class="manual-metadata-area-list-item">
                <a
                  :href="`#manual-category-${area.id}`"
                  class="manual-metadata-area"
                  :data-area-id="area.id"
                  :style="{
                    '--area-color': area.color,
                    '--area-text-color': getContrastingManualTextColor(area.color),
                  }"
                  @click.prevent="navigateToArea(area.id)"
                >
                  <span class="manual-metadata-area-number">{{ String(area.number).padStart(2, '0') }}</span>
                  <span class="manual-metadata-area-title">{{ area.title }}</span>
                  <span class="manual-metadata-area-count">{{ area.pageCount }}</span>
                </a>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </section>

    <section class="manual-metadata-guide">
      <h2>Så använder du handboken</h2>
      <ol>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 4h12l5 5v19H8zM20 4v6h6M12 16h9M12 21h9M12 26h6" /></svg>
          <span><strong>Skriv ut</strong> handboken på A4-papper.</span>
        </li>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 4 6 8v7c0 6 4 10 10 13 6-3 10-7 10-13V8zM12 16l3 3 6-7" /></svg>
          <span><strong>Laminera</strong> bladen så de blir slitstarka och återanvändbara.</span>
        </li>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 5h15a3 3 0 0 1 3 3v18H11a3 3 0 0 1-3-3zM11 5v18M15 11h7M15 16h7M15 21h5" /><circle cx="11" cy="10" r="1" /><circle cx="11" cy="16" r="1" /><circle cx="11" cy="22" r="1" /></svg>
          <span><strong>Hålstansa</strong> bladen och förvara dem i en pärm.</span>
        </li>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 6h22v20H5zM11 6v20M16 11h7M16 16h7M16 21h5" /><path d="m7 4 3 4m15-4-3 4" /></svg>
          <span><strong>Plocka ut</strong> relevanta blad och sätt upp där de behövs.</span>
        </li>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M7 25h18M10 22l3-12 8 2 3 10M13 10l1-4 8 2-1 4M15 16l4 1" /></svg>
          <span><strong>Skriv med whiteboardpenna</strong> på den laminerade ytan.</span>
        </li>
      </ol>
    </section>

    <section class="manual-metadata-practice">
      <h2>Öva och sprid kunskap</h2>
      <ul>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 10 16 4l12 6-12 6Zm0 0v12l12 6 12-6V10M16 16v12" /><path d="m4 16 12 6 12-6" /></svg>
          <span><strong>Inventera</strong> Kontrollera regelbundet utrustning, förråd och förbrukningsvaror.</span>
        </li>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M25 11a10 10 0 0 0-17-3L5 11m0-6v6h6m-4 10a10 10 0 0 0 17 3l3-3m0 6v-6h-6" /></svg>
          <span><strong>Öva</strong> Följ rutiner och öva praktiska färdigheter regelbundet.</span>
        </li>
        <li>
          <svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="12" cy="10" r="4" /><circle cx="23" cy="12" r="3" /><path d="M4 26v-2a8 8 0 0 1 16 0v2Zm16 0v-2a7 7 0 0 1 7-7h1v9Z" /></svg>
          <span><strong>Sprid kunskapen</strong> Involvera hushållet och dela kunskapen med andra.</span>
        </li>
      </ul>
    </section>

    <footer class="manual-metadata-footer">
      <div class="manual-metadata-footer-left">
        <aside class="manual-metadata-principle">
          <strong>Behåll en komplett handbok i pärmen.</strong>
          <span>Skriv ut extra exemplar av bladen du vill ha permanent uppsatta hemma. Använd handboken både i vardagen och när något oväntat händer.</span>
        </aside>
        <div class="manual-metadata-footer-details">
          <section class="manual-metadata-project">
            <strong>Om projektet</strong>
            <p>Innehållet följer den aktuella versionen av handboken.</p>
            <a v-if="publicSite" :href="publicSite.href">{{ publicSite.label }}</a>
          </section>
          <section class="manual-metadata-attribution">
            <strong>Initiativtagare</strong>
            <p>Simon Hyll</p>
            <p><i>Det här är handboken jag själv önskar jag haft genom livet. Lycka till!</i></p>
          </section>
        </div>
      </div>
      <ClientOnly>
        <ManualMetadataQr :url="qrUrl" />
        <template #fallback>
          <section class="manual-metadata-qr" aria-label="Återskapa handbokens konfiguration">
            <div class="manual-metadata-qr-pending" aria-hidden="true" />
            <span>Skanna med mobilkameran för att återskapa eller ändra handboken.</span>
          </section>
        </template>
      </ClientOnly>
    </footer>

    <div v-if="showHoleMarkers" class="manual-hole-markers" aria-hidden="true">
      <span
        v-for="position in holePositions"
        :key="position"
        class="manual-hole-marker"
        :style="{ '--manual-hole-y': position }"
      />
    </div>
  </article>
</template>