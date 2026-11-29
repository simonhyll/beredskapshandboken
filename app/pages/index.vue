<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { municipalities } from '~/data/municipalities'
import type { HouseholdGender, HouseholdMemberType } from '~/types/handbook'
import { createHouseholdMemberId, serializeConfiguration } from '~/utils/handbookConfiguration'
import { filterManualPagesByRelevance, isHouseholdRelevanceFilteringActive } from '~/utils/documentRelevance'
import {
  getCategoryIdFromStem,
  getCategoryPathFromStem,
  getManualAreaEntries,
  getManualCategoryColor,
  getPageCategoryId,
  getPageCategoryPath,
  sortCategoriesByTitle,
} from '~/utils/manualOrdering'

const { data: categoryMetadata } = await useAsyncData('manual-categories', () =>
  queryCollection('categories').all(),
)
const { data: manualPages } = await useAsyncData('manual-pages', () =>
  queryCollection('manualPages').all(),
)

const areaMetadata = computed(() => sortCategoriesByTitle(categoryMetadata.value ?? [])
  .flatMap((category) => {
    const path = getCategoryPathFromStem(category.stem)
    const pageCount = (manualPages.value ?? []).filter(page => getPageCategoryPath(page.path) === path).length
    if (!pageCount) return []

    return {
      ...category,
      id: getCategoryIdFromStem(category.stem),
      path,
      title: typeof category.meta.title === 'string' ? category.meta.title : '',
      color: getManualCategoryColor(category, categoryMetadata.value ?? []),
      pageCount,
    }
  })
)
const areaIds = computed(() => new Set(areaMetadata.value.map(area => area.id)))
const { configuration, ready: configurationReady, message: configurationMessage } = useHandbookConfiguration(areaIds)
const householdSpecified = computed(() => Boolean(configuration.value.household?.length))
const relevanceFilteringActive = computed(() => isHouseholdRelevanceFilteringActive(configuration.value))
const pagesAfterRelevanceFiltering = computed(() => filterManualPagesByRelevance(
  manualPages.value ?? [],
  configuration.value.household,
  relevanceFilteringActive.value,
))
const pagesAfterDocumentSelection = computed(() => pagesAfterRelevanceFiltering.value.filter(page =>
  configuration.value.documentIds === undefined
  || configuration.value.documentIds.includes(page.path.replace(/^\//, '')),
))
const areas = computed(() => areaMetadata.value.map(area => ({
  ...area,
  includedPageCount: pagesAfterDocumentSelection.value.filter(page => getPageCategoryPath(page.path) === area.path).length,
})))
const areaEntries = computed(() => getManualAreaEntries(categoryMetadata.value ?? []).flatMap((entry) => {
  if (entry.type === 'group') {
    const categories = entry.categories.flatMap(category => {
      const area = areas.value.find(item => item.path === getCategoryPathFromStem(category.stem))
      return area ? [area] : []
    })
    return categories.length ? [{ ...entry, categories }] : []
  }

  const area = areas.value.find(item => item.path === getCategoryPathFromStem(entry.category.stem))
  return area ? [{ type: 'category' as const, area }] : []
}))

const activeAreaIds = computed(() => configuration.value.areaIds === null
  ? areas.value.map(area => area.id)
  : configuration.value.areaIds.filter(id => areaIds.value.has(id)),
)
const completeManual = computed(() => configuration.value.areaIds === null)
const expandedAreaGroups = ref(new Set<string>())
const selectedPages = computed(() => pagesAfterDocumentSelection.value
  .filter(page => activeAreaIds.value.includes(getPageCategoryId(page.path))),
)
const selectedPageCount = computed(() => selectedPages.value.length)
const selectedAreaSummary = computed(() => {
  const includedAreaPaths = new Set(selectedPages.value.map(page => getPageCategoryPath(page.path)))
  const areaCount = areas.value.filter(area => includedAreaPaths.has(area.path)).length
  const pageCount = selectedPageCount.value
  return `${areaCount} ${areaCount === 1 ? 'område valt' : 'områden valda'} · ${pageCount} innehållsblad`
})

const municipalityOptions = computed(() => [...municipalities]
  .sort((first, second) => first.name.localeCompare(second.name, 'sv-SE')))
const municipalitySearch = ref('')
const municipalityMessage = ref('')

watch(() => configuration.value.municipalityId, (municipalityId) => {
  municipalitySearch.value = municipalities.find(municipality => municipality.id === municipalityId)?.name ?? ''
}, { immediate: true })

function selectMunicipality() {
  const search = municipalitySearch.value.trim()
  if (!search) {
    delete configuration.value.municipalityId
    municipalityMessage.value = ''
    return
  }

  const match = municipalityOptions.value.find(municipality => municipality.name.toLocaleLowerCase('sv-SE') === search.toLocaleLowerCase('sv-SE'))
  if (!match) {
    delete configuration.value.municipalityId
    municipalityMessage.value = 'Välj en kommun från listan eller lämna fältet tomt.'
    return
  }

  configuration.value.municipalityId = match.id
  municipalitySearch.value = match.name
  municipalityMessage.value = ''
}

function clearMunicipality() {
  municipalitySearch.value = ''
  delete configuration.value.municipalityId
  municipalityMessage.value = ''
}

function toggleCompleteManual(event: Event) {
  configuration.value.areaIds = (event.currentTarget as HTMLInputElement).checked ? null : []
}

function toggleArea(areaId: string, event: Event) {
  const checked = (event.currentTarget as HTMLInputElement).checked
  const selected = new Set(activeAreaIds.value)

  if (checked) {
    selected.add(areaId)
  }
  else {
    selected.delete(areaId)
  }

  configuration.value.areaIds = [...selected]
}

function selectedAreaCountInGroup(group: { categories: Array<{ id: string }> }): number {
  return group.categories.filter(category => activeAreaIds.value.includes(category.id)).length
}

function selectedPageCountInGroup(group: { categories: Array<{ id: string }> }): number {
  const categoryIds = new Set(group.categories.map(category => category.id))
  return selectedPages.value.filter(page => categoryIds.has(getPageCategoryId(page.path))).length
}

function isAreaGroupExpanded(groupId: string): boolean {
  return expandedAreaGroups.value.has(groupId)
}

function toggleAreaGroupExpansion(groupId: string) {
  const expanded = new Set(expandedAreaGroups.value)
  if (expanded.has(groupId)) expanded.delete(groupId)
  else expanded.add(groupId)
  expandedAreaGroups.value = expanded
}

function toggleAreaGroup(group: { categories: Array<{ id: string }> }, event: Event) {
  const checked = (event.currentTarget as HTMLInputElement).checked
  const selected = new Set(activeAreaIds.value)
  for (const category of group.categories) {
    if (checked) selected.add(category.id)
    else selected.delete(category.id)
  }
  configuration.value.areaIds = [...selected]
}

function setRelevanceFiltering(event: Event) {
  configuration.value.relevanceFiltering = (event.currentTarget as HTMLInputElement).checked
}

function addMember() {
  if (configuration.value.household === null) configuration.value.household = []
  configuration.value.household.push({ id: createHouseholdMemberId(), type: 'person' })
}

function findMember(memberId: string) {
  return configuration.value.household?.find(member => member.id === memberId)
}

function updateMemberType(memberId: string, event: Event) {
  const member = findMember(memberId)
  if (!member) return
  member.type = (event.currentTarget as HTMLSelectElement).value as HouseholdMemberType
  if (member.type === 'person') delete member.species
}

function updateMemberAge(memberId: string, event: Event) {
  const member = findMember(memberId)
  if (!member) return
  const input = (event.currentTarget as HTMLInputElement).value
  const age = Number(input)
  if (!input) delete member.age
  else if (Number.isInteger(age) && age >= 0 && age <= 120) member.age = age
  else delete member.age
}

function updateMemberGender(memberId: string, event: Event) {
  const member = findMember(memberId)
  if (!member) return
  const gender = (event.currentTarget as HTMLSelectElement).value as HouseholdGender | ''
  if (gender) member.gender = gender
  else delete member.gender
}

function updateMemberSpecies(memberId: string, event: Event) {
  const member = findMember(memberId)
  if (!member) return
  const species = (event.currentTarget as HTMLInputElement).value.trim()
  if (species) member.species = species.slice(0, 60)
  else delete member.species
}

function removeMember(memberId: string) {
  if (configuration.value.household === null) return
  configuration.value.household = configuration.value.household.filter(member => member.id !== memberId)
  if (!configuration.value.household.length) configuration.value.household = null
}

function openPrintView() {
  if (!activeAreaIds.value.length) {
    return
  }

  navigateTo(`/print#${serializeConfiguration(configuration.value)}`)
}
</script>

<template>
  <main class="page-shell">
    <header class="intro">
      <p class="eyebrow">Ideellt och kostnadsfritt</p>
      <h1>Beredskapshandboken</h1>
      <p class="intro-copy">Välj kommun, hushåll och beredskapsområden. Skapa och skriv ut din handbok.</p>
    </header>

    <form class="selection-form" @submit.prevent="openPrintView">
      <fieldset class="configuration-section municipality-section">
        <legend>Bostadsort</legend>
        <label for="municipality-search">Kommun <span>(valfritt)</span></label>
        <div class="municipality-input-row">
          <input
            id="municipality-search"
            v-model="municipalitySearch"
            type="search"
            list="municipality-options"
            autocomplete="off"
            placeholder="Sök bland Sveriges 290 kommuner"
            :aria-describedby="municipalityMessage ? 'municipality-message' : 'municipality-help'"
            @change="selectMunicipality"
          >
          <datalist id="municipality-options">
            <option v-for="municipality in municipalityOptions" :key="municipality.id" :value="municipality.name" :label="municipality.regionName" />
          </datalist>
          <button v-if="configuration.municipalityId" class="secondary-button" type="button" @click="clearMunicipality">
            Rensa
          </button>
        </div>
        <p v-if="municipalityMessage" id="municipality-message" class="field-error" role="status">{{ municipalityMessage }}</p>
        <p v-else id="municipality-help" class="field-help">
          Används där dokument har lokala uppgifter. Valet sparas i länken.
        </p>
      </fieldset>

      <fieldset class="configuration-section household-section">
        <legend>Hushållets sammansättning</legend>
        <p>Valfritt. Lägg till personer och djur för att filtrera blad och visa hushållsanpassade värden.</p>

        <div class="household-members">
          <fieldset v-for="(member, index) in configuration.household ?? []" :key="member.id" class="household-member">
            <legend>Individ {{ index + 1 }}</legend>
            <div class="member-fields">
              <label>
                Typ
                <select :value="member.type" @change="updateMemberType(member.id, $event)">
                  <option value="person">Person</option>
                  <option value="pet">Husdjur</option>
                  <option value="livestock">Boskap</option>
                </select>
              </label>
              <label>
                Ålder i år <span>(valfritt)</span>
                <input type="number" min="0" max="120" step="1" :value="member.age ?? ''" placeholder="Okänd" @input="updateMemberAge(member.id, $event)">
              </label>
              <label>
                Kön <span>(valfritt)</span>
                <select :value="member.gender ?? ''" @change="updateMemberGender(member.id, $event)">
                  <option value="">Inte angivet</option>
                  <option value="female">Kvinna</option>
                  <option value="male">Man</option>
                  <option value="other">Annat</option>
                </select>
              </label>
              <label v-if="member.type !== 'person'">
                Djurslag <span>(valfritt)</span>
                <input
                  type="text"
                  maxlength="60"
                  list="animal-species"
                  :value="member.species ?? ''"
                  placeholder="Välj eller skriv"
                  @input="updateMemberSpecies(member.id, $event)"
                >
              </label>
              <button class="remove-member-button" type="button" @click="removeMember(member.id)">
                Ta bort individ
              </button>
            </div>
          </fieldset>
          <datalist id="animal-species">
            <option value="Hund" />
            <option value="Katt" />
            <option value="Häst" />
            <option value="Nötkreatur" />
            <option value="Får" />
            <option value="Get" />
            <option value="Gris" />
            <option value="Fjäderfä" />
          </datalist>
          <button class="secondary-button add-member-button" type="button" @click="addMember">
            Lägg till individ
          </button>
        </div>
        <label class="household-relevance-option">
          <input
            type="checkbox"
            :checked="relevanceFilteringActive"
            :disabled="!householdSpecified"
            @change="setRelevanceFiltering"
          >
          <span class="option-copy">
            <span class="option-title">Anpassa innehållet efter hushållet</span>
            <span class="option-description">Utelämna innehållsblad som inte är relevanta för ditt hushåll.</span>
          </span>
        </label>
        <p v-if="!householdSpecified" class="field-help">
          Filtrering aktiveras automatiskt när du lägger till en individ.
        </p>
        <p class="field-help">
          Hushållsanpassade beräkningar och kommundata påverkas inte av den här inställningen.
        </p>
      </fieldset>

      <fieldset class="area-options">
        <legend>Välj beredskapsområden</legend>
        <label class="area-option">
          <input type="checkbox" :checked="completeManual" @change="toggleCompleteManual">
          <span class="option-copy">
            <span class="option-title">Komplett beredskapshandbok</span>
            <span class="option-description">Inkluderar alla områden. Hushållsfiltreringen kan fortfarande utelämna irrelevanta blad.</span>
          </span>
        </label>
        <template v-for="entry in areaEntries" :key="entry.type === 'group' ? `group:${entry.id}` : `category:${entry.area.id}`">
          <section
            v-if="entry.type === 'group'"
            class="area-group"
            :class="{ 'area-group--expanded': isAreaGroupExpanded(entry.id) }"
            :style="{ '--area-group-color': entry.color }"
            :aria-label="entry.title"
          >
            <header class="area-group-header">
              <label class="area-group-select">
                <input
                  type="checkbox"
                  :checked="selectedAreaCountInGroup(entry) === entry.categories.length"
                  :indeterminate="selectedAreaCountInGroup(entry) > 0 && selectedAreaCountInGroup(entry) < entry.categories.length"
                  :disabled="completeManual"
                  :aria-label="`Välj alla beredskapsområden i ${entry.title}`"
                  @change="toggleAreaGroup(entry, $event)"
                >
                <span class="option-title">{{ entry.title }}</span>
              </label>
              <div class="area-group-actions">
                <span class="area-group-summary">
                  {{ selectedAreaCountInGroup(entry) }} av {{ entry.categories.length }} valda · {{ selectedPageCountInGroup(entry) }} blad
                </span>
                <button
                  class="area-group-disclosure"
                  type="button"
                  :aria-expanded="isAreaGroupExpanded(entry.id)"
                  :aria-controls="`area-group-${entry.id}`"
                  :aria-label="`${isAreaGroupExpanded(entry.id) ? 'Dölj' : 'Visa'} kategorier i ${entry.title}`"
                  @click="toggleAreaGroupExpansion(entry.id)"
                >
                  <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 7 5 5 5-5" /></svg>
                </button>
              </div>
            </header>
            <div v-if="isAreaGroupExpanded(entry.id)" :id="`area-group-${entry.id}`" class="area-group-categories">
              <label
                v-for="area in entry.categories"
                :key="area.id"
                class="area-option area-option--category"
                :class="{
                  'area-option--selected': activeAreaIds.includes(area.id),
                  'area-option-disabled': completeManual,
                }"
                :style="{ '--area-color': area.color }"
              >
                <input
                  type="checkbox"
                  :value="area.id"
                  :checked="activeAreaIds.includes(area.id)"
                  :disabled="completeManual"
                  @change="toggleArea(area.id, $event)"
                >
                <span class="option-copy">
                  <span class="option-title">{{ area.title }}</span>
                  <span class="option-description">
                    {{ relevanceFilteringActive ? `${area.includedPageCount} av ${area.pageCount} blad` : `${area.includedPageCount} blad` }}
                  </span>
                </span>
              </label>
            </div>
          </section>
          <label
            v-else
            class="area-option area-option--category"
            :class="{
              'area-option--selected': activeAreaIds.includes(entry.area.id),
              'area-option-disabled': completeManual,
            }"
            :style="{ '--area-color': entry.area.color }"
          >
            <input
              type="checkbox"
              :value="entry.area.id"
              :checked="activeAreaIds.includes(entry.area.id)"
              :disabled="completeManual"
              @change="toggleArea(entry.area.id, $event)"
            >
            <span class="option-copy">
              <span class="option-title">{{ entry.area.title }}</span>
              <span class="option-description">
                {{ relevanceFilteringActive ? `${entry.area.includedPageCount} av ${entry.area.pageCount} blad` : `${entry.area.includedPageCount} blad` }}
              </span>
            </span>
          </label>
        </template>
      </fieldset>

      <div class="selection-footer">
        <p aria-live="polite">
          {{ selectedAreaSummary }}
        </p>
        <button class="primary-button" type="submit" :disabled="activeAreaIds.length === 0 || !configurationReady">
          Skapa handbok
        </button>
      </div>
      <p v-if="configurationMessage" class="configuration-message" role="status">{{ configurationMessage }}</p>
    </form>
  </main>
</template>