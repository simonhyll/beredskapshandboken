import LZString from 'lz-string'
import type {
  HandbookConfiguration,
  HouseholdGender,
  HouseholdMember,
  HouseholdMemberType,
} from '~/types/handbook'

const memberTypes: Record<HouseholdMemberType, string> = {
  person: 'p',
  pet: 'd',
  livestock: 'b',
}
const memberTypeByCode = Object.fromEntries(
  Object.entries(memberTypes).map(([type, code]) => [code, type]),
) as Record<string, HouseholdMemberType>
const genderCodes: Record<HouseholdGender, string> = {
  female: 'f',
  male: 'm',
  other: 'o',
}
const genderByCode = Object.fromEntries(
  Object.entries(genderCodes).map(([gender, code]) => [code, gender]),
) as Record<string, HouseholdGender>
const safeKey = /^[a-z][a-zA-Z0-9._-]{0,40}$/
const safeSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function createHouseholdMemberId(): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  return uuid ? uuid.replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 14)
}

export interface ConfigurationDecodeResult {
  configuration: HandbookConfiguration
  valid: boolean
  issues: string[]
  present: boolean
}

interface NormalizedConfigurationResult {
  configuration: HandbookConfiguration
  valid: boolean
  issues: string[]
}

export function createDefaultConfiguration(): HandbookConfiguration {
  return {
    version: 1,
    household: null,
    areaIds: null,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizedMember(value: unknown): HouseholdMember | undefined {
  const isCompact = Array.isArray(value)
  const memberData = isCompact ? undefined : isRecord(value) ? value : undefined
  if (!isCompact && !memberData) return undefined

  const rawType = isCompact ? value[0] : memberData?.type
  if (typeof rawType !== 'string') return undefined
  const type = isCompact
    ? memberTypeByCode[rawType]
    : Object.hasOwn(memberTypes, rawType) ? rawType as HouseholdMemberType : undefined
  if (!type) return undefined

  const rawId = isCompact ? value[1] : memberData?.id
  const rawAge = isCompact ? value[2] : memberData?.age
  const rawGender = isCompact ? value[3] : memberData?.gender
  const rawSpecies = isCompact ? value[4] : memberData?.species
  const member: HouseholdMember = {
    id: typeof rawId === 'string' && /^[a-z0-9_-]{6,24}$/i.test(rawId)
      ? rawId
      : createHouseholdMemberId(),
    type,
  }
  const age = rawAge
  if (typeof age === 'number' && Number.isInteger(age) && age >= 0 && age <= 120) {
    member.age = age
  }

  const gender = typeof rawGender === 'string'
    ? isCompact ? genderByCode[rawGender] : rawGender
    : undefined
  if (gender === 'female' || gender === 'male' || gender === 'other') {
    member.gender = gender
  }

  if (typeof rawSpecies === 'string' && rawSpecies.trim()) {
    member.species = rawSpecies.trim().slice(0, 60)
  }

  if (type === 'person') delete member.species
  if (type === 'person') return member

  return member
}

function compactMember(member: HouseholdMember): unknown[] {
  const values: unknown[] = [memberTypes[member.type], member.id]
  if (member.age !== undefined || member.gender !== undefined || member.species !== undefined) {
    values.push(member.age ?? null)
  }
  if (member.gender !== undefined || member.species !== undefined) {
    values.push(member.gender ? genderCodes[member.gender] : null)
  }
  if (member.species !== undefined) values.push(member.species)
  return values
}

export function normalizeConfiguration(
  input: unknown,
  knownAreaIds?: ReadonlySet<string>,
  knownMunicipalityIds?: ReadonlySet<string>,
): NormalizedConfigurationResult {
  const issues: string[] = []
  if (!isRecord(input)) {
    return {
      configuration: createDefaultConfiguration(),
      valid: false,
      issues: ['Konfigurationen kunde inte läsas.'],
    }
  }

  const rawVersion = input.v ?? input.version ?? 1
  if (rawVersion !== 1) {
    return {
      configuration: createDefaultConfiguration(),
      valid: false,
      issues: ['Länken använder ett okänt konfigurationsformat.'],
    }
  }

  const configuration = createDefaultConfiguration()
  const municipalityId = input.m ?? input.municipalityId
  if (municipalityId === null || municipalityId === undefined || municipalityId === '') {
    delete configuration.municipalityId
  }
  else if (
    typeof municipalityId === 'string'
    && /^\d{4}$/.test(municipalityId)
    && (!knownMunicipalityIds || knownMunicipalityIds.has(municipalityId))
  ) {
    configuration.municipalityId = municipalityId
  }
  else {
    issues.push('En okänd kommun i länken ignorerades.')
  }

  const rawHousehold = input.h ?? input.household
  if (rawHousehold === null || rawHousehold === undefined) {
    configuration.household = null
  }
  else if (Array.isArray(rawHousehold)) {
    if (rawHousehold.length > 50) issues.push('Hushållet begränsades till 50 individer.')
    const memberIds = new Set<string>()
    const members = rawHousehold.slice(0, 50).flatMap((value) => {
      let member = normalizedMember(value)
      if (!member) issues.push('En ogiltig hushållspost ignorerades.')
      if (member && memberIds.has(member.id)) {
        member = { ...member, id: createHouseholdMemberId() }
        issues.push('Ett upprepat individ-ID ersattes.')
      }
      if (member) memberIds.add(member.id)
      return member ? [member] : []
    })
    configuration.household = members.length ? members : null
  }
  else {
    configuration.household = null
    issues.push('Hushållsuppgifterna kunde inte läsas och lämnades ospecificerade.')
  }

  const rawRelevanceFiltering = Object.hasOwn(input, 'r') ? input.r : input.relevanceFiltering
  if (typeof rawRelevanceFiltering === 'boolean') {
    configuration.relevanceFiltering = rawRelevanceFiltering
  }
  else if (rawRelevanceFiltering !== undefined && rawRelevanceFiltering !== null) {
    issues.push('En ogiltig inställning för innehållsfiltrering ignorerades.')
  }

  const rawAreas = input.a ?? input.areaIds
  if (rawAreas === null || rawAreas === undefined) {
    configuration.areaIds = null
  }
  else if (Array.isArray(rawAreas)) {
    const areaIds = new Set<string>()
    for (const value of rawAreas) {
      if (typeof value !== 'string' || !safeSlug.test(value)) {
        issues.push('Ett ogiltigt beredskapsområde ignorerades.')
        continue
      }
      if (knownAreaIds && !knownAreaIds.has(value)) {
        issues.push('Ett okänt beredskapsområde ignorerades.')
        continue
      }
      areaIds.add(value)
    }
    configuration.areaIds = [...areaIds].sort()
  }
  else {
    configuration.areaIds = null
    issues.push('Områdesurvalet kunde inte läsas; alla områden valdes.')
  }

  const rawDocumentIds = input.d ?? input.documentIds
  if (Array.isArray(rawDocumentIds)) {
    configuration.documentIds = [...new Set(rawDocumentIds
      .filter((value): value is string => typeof value === 'string' && /^[a-z0-9/_-]+$/.test(value)))]
      .slice(0, 200)
      .sort()
  }

  const rawOptions = input.c ?? input.contentOptions
  if (isRecord(rawOptions)) {
    configuration.contentOptions = Object.fromEntries(Object.entries(rawOptions)
      .filter(([key, value]) => safeKey.test(key)
        && ((typeof value === 'string' && value.length <= 100)
          || (typeof value === 'number' && Number.isFinite(value))
          || typeof value === 'boolean'))
      .slice(0, 40)) as HandbookConfiguration['contentOptions']
  }

  return { configuration, valid: true, issues }
}

export function serializeConfiguration(configuration: HandbookConfiguration): string {
  const { configuration: normalized } = normalizeConfiguration(configuration)
  const packed: Record<string, unknown> = {
    v: 1,
    h: normalized.household?.map(compactMember) ?? null,
    a: normalized.areaIds,
  }

  if (normalized.municipalityId) packed.m = normalized.municipalityId
  if (normalized.relevanceFiltering !== undefined) packed.r = normalized.relevanceFiltering
  if (normalized.documentIds !== undefined) packed.d = [...normalized.documentIds].sort()
  if (normalized.contentOptions && Object.keys(normalized.contentOptions).length) {
    packed.c = normalized.contentOptions
  }

  return `v1=${LZString.compressToEncodedURIComponent(JSON.stringify(packed))}`
}

export function deserializeConfiguration(
  fragment: string,
  knownAreaIds?: ReadonlySet<string>,
  knownMunicipalityIds?: ReadonlySet<string>,
): ConfigurationDecodeResult {
  const value = fragment.replace(/^#/, '')
  if (!value) {
    return { configuration: createDefaultConfiguration(), valid: true, issues: [], present: false }
  }
  if (!value.startsWith('v1=') || value.length > 20_000) {
    return {
      configuration: createDefaultConfiguration(),
      valid: false,
      issues: ['Länken innehåller en ogiltig eller för stor konfiguration.'],
      present: true,
    }
  }

  try {
    const decompressed = LZString.decompressFromEncodedURIComponent(value.slice(3))
    if (!decompressed) throw new Error('Empty configuration payload')
    const json = JSON.parse(decompressed) as unknown
    const normalized = normalizeConfiguration(json, knownAreaIds, knownMunicipalityIds)
    return { ...normalized, present: true }
  }
  catch {
    return {
      configuration: createDefaultConfiguration(),
      valid: false,
      issues: ['Länken innehåller en ogiltig konfiguration. Standardurvalet visas.'],
      present: true,
    }
  }
}