import type { HandbookConfiguration, HouseholdMember, HouseholdMemberType } from '~/types/handbook'

interface RelevanceMetadata {
  species?: unknown
  householdTypes?: unknown
}

interface PageWithRelevance {
  relevance?: unknown
}

const speciesAliases: Record<string, string> = {
  cat: 'cat',
  cats: 'cat',
  katt: 'cat',
  katter: 'cat',
  dog: 'dog',
  dogs: 'dog',
  hund: 'dog',
  hundar: 'dog',
  horse: 'horse',
  horses: 'horse',
  hast: 'horse',
  hastar: 'horse',
  cattle: 'cattle',
  cow: 'cattle',
  cows: 'cattle',
  notkreatur: 'cattle',
  ko: 'cattle',
  kor: 'cattle',
  sheep: 'sheep',
  far: 'sheep',
  goat: 'goat',
  goats: 'goat',
  get: 'goat',
  getter: 'goat',
  pig: 'pig',
  pigs: 'pig',
  gris: 'pig',
  grisar: 'pig',
  svin: 'pig',
  poultry: 'poultry',
  fjaderfa: 'poultry',
  hen: 'poultry',
  hens: 'poultry',
  hona: 'poultry',
  hons: 'poultry',
}

function normalizedSpecies(species: string): string {
  const slug = species.trim().toLocaleLowerCase('sv-SE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

  return speciesAliases[slug] ?? slug
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function matchesSpecies(relevance: RelevanceMetadata, household: readonly HouseholdMember[]): boolean {
  if (!Array.isArray(relevance.species)) return true

  const targetSpecies = relevance.species
    .filter((species): species is string => typeof species === 'string' && species.trim().length > 0)
    .map(normalizedSpecies)
  if (!targetSpecies.length) return true

  const animals = household.filter(member => member.type === 'pet' || member.type === 'livestock')
  if (!animals.length) return false
  if (animals.some(member => !member.species?.trim())) return true

  const householdSpecies = new Set(animals.map(member => normalizedSpecies(member.species!)))
  return targetSpecies.some(species => householdSpecies.has(species))
}

function matchesHouseholdTypes(relevance: RelevanceMetadata, household: readonly HouseholdMember[]): boolean {
  if (!Array.isArray(relevance.householdTypes)) return true

  const validTypes = new Set<HouseholdMemberType>(['person', 'pet', 'livestock'])
  const targetTypes = relevance.householdTypes.filter(
    (type): type is HouseholdMemberType => typeof type === 'string' && validTypes.has(type as HouseholdMemberType),
  )
  if (!targetTypes.length || targetTypes.length !== relevance.householdTypes.length) return true

  return household.some(member => targetTypes.includes(member.type))
}

export function isHouseholdRelevanceFilteringActive(
  configuration: Pick<HandbookConfiguration, 'household' | 'relevanceFiltering'>,
): boolean {
  return Boolean(configuration.household?.length) && configuration.relevanceFiltering !== false
}

export function isManualPageRelevant(
  relevanceValue: unknown,
  household: readonly HouseholdMember[] | null,
): boolean {
  if (!household?.length || !isRecord(relevanceValue)) return true

  return matchesSpecies(relevanceValue, household) && matchesHouseholdTypes(relevanceValue, household)
}

export function filterManualPagesByRelevance<T extends PageWithRelevance>(
  pages: readonly T[],
  household: readonly HouseholdMember[] | null,
  filteringActive: boolean,
): T[] {
  if (!filteringActive || !household?.length) return [...pages]
  return pages.filter(page => isManualPageRelevant(page.relevance, household))
}