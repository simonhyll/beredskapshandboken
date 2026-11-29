import { getHouseholdValue } from './household'
import type { HouseholdMember } from '../types/handbook'

const unsafePathParts = new Set(['__proto__', 'prototype', 'constructor'])

function getPathValue(source: unknown, path: readonly string[]): unknown {
  let value = source
  for (const part of path) {
    if (unsafePathParts.has(part) || typeof value !== 'object' || value === null || !Object.hasOwn(value, part)) {
      return undefined
    }
    value = (value as Record<string, unknown>)[part]
  }
  return value
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parseRecord(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) return value
  if (typeof value !== 'string') return undefined

  try {
    const parsed: unknown = JSON.parse(value)
    return isRecord(parsed) ? parsed : undefined
  }
  catch {
    return undefined
  }
}

export interface DocumentDataSource {
  stem?: string
  path?: string
  data?: unknown
  kommuner?: unknown
  meta?: unknown
}

interface DocumentDataMetadata {
  data?: unknown
  kommuner?: unknown
}

function cloneValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(cloneValue)
  if (!isRecord(value)) return value

  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !unsafePathParts.has(key))
    .map(([key, child]) => [key, cloneValue(child)]))
}

function mergeRecords(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
  mergeNested: (base: Record<string, unknown>, override: Record<string, unknown>) => Record<string, unknown> = mergeRecords,
): Record<string, unknown> {
  const result = cloneValue(base) as Record<string, unknown>

  for (const [key, value] of Object.entries(override)) {
    if (unsafePathParts.has(key)) continue

    const previous = result[key]
    result[key] = isRecord(previous) && isRecord(value)
      ? mergeNested(previous, value)
      : cloneValue(value)
  }

  return result
}

function isLeafRecord(value: Record<string, unknown>): boolean {
  return Object.values(value).every(child => !isRecord(child))
}

function mergeMunicipalityValues(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
): Record<string, unknown> {
  if (isLeafRecord(override)) return cloneValue(override) as Record<string, unknown>
  return mergeRecords(base, override, mergeMunicipalityValues)
}

function getSourceMetadata(source: DocumentDataSource): DocumentDataMetadata {
  if (Object.hasOwn(source, 'data') || Object.hasOwn(source, 'kommuner')) return source
  if (isRecord(source.meta)) return source.meta as DocumentDataMetadata
  return source
}

function normalizeContentPath(path: string): string[] {
  const parts = path.replaceAll('\\', '/').replace(/^\/+/, '').split('/').filter(Boolean)
  if (parts[0] === 'content') parts.shift()
  return parts
}

function getDataDirectory(source: DocumentDataSource): string {
  const parts = normalizeContentPath(source.stem ?? source.path ?? '')
  const fileName = parts.at(-1) ?? ''
  if (fileName === '.data' || fileName === '.data.yml' || fileName === '.data.yaml') parts.pop()
  return parts.join('/')
}

function getPageDirectory(page: DocumentDataSource): string[] {
  const parts = normalizeContentPath(page.stem ?? page.path ?? '')
  if (parts.length) parts[parts.length - 1] = parts.at(-1)!.replace(/\.(?:md|mdc|mdx)$/i, '')
  parts.pop()
  return parts
}

export function mergeDocumentDataLayers(sources: readonly DocumentDataSource[]): DocumentDataMetadata {
  let data: Record<string, unknown> = {}
  let kommuner: Record<string, unknown> = {}

  for (const source of sources) {
    const metadata = getSourceMetadata(source)
    const nextData = parseRecord(metadata.data)
    const nextKommuner = parseRecord(metadata.kommuner)

    if (nextData) data = mergeRecords(data, nextData)
    if (nextKommuner) kommuner = mergeMunicipalityValues(kommuner, nextKommuner)
  }

  return { data, kommuner }
}

export function createDocumentDataResolver(dataSources: readonly DocumentDataSource[]) {
  const sourcesByDirectory = new Map(dataSources.map(source => [getDataDirectory(source), source]))
  const resolvedDirectories = new Map<string, DocumentDataMetadata>()

  function resolveDirectory(directory: string): DocumentDataMetadata {
    const cached = resolvedDirectories.get(directory)
    if (cached) return cached

    const parts = directory ? directory.split('/') : []
    const currentSource = sourcesByDirectory.get(directory)
    if (!parts.length) {
      const rootData = currentSource ? mergeDocumentDataLayers([currentSource]) : { data: {}, kommuner: {} }
      resolvedDirectories.set(directory, rootData)
      return rootData
    }

    const parentDirectory = parts.slice(0, -1).join('/')
    const parentData = resolveDirectory(parentDirectory)
    const resolved = currentSource
      ? mergeDocumentDataLayers([parentData, currentSource])
      : parentData
    resolvedDirectories.set(directory, resolved)
    return resolved
  }

  return <T extends DocumentDataSource>(page: T): T & DocumentDataMetadata => {
    const inherited = resolveDirectory(getPageDirectory(page).join('/'))
    const merged = mergeDocumentDataLayers([inherited, page])
    return { ...page, ...merged }
  }
}

export function inheritDocumentData<T extends DocumentDataSource>(
  page: T,
  dataSources: readonly DocumentDataSource[],
): T & DocumentDataMetadata {
  return createDocumentDataResolver(dataSources)(page)
}

function getMunicipalityValues(value: unknown, municipalityId: string): unknown {
  const record = parseRecord(value)
  return /^\d{4}$/.test(municipalityId) ? record?.[`c${municipalityId}`] : undefined
}

function applyMunicipalityValues(
  data: Record<string, unknown>,
  municipalityValues: unknown,
): Record<string, unknown> {
  const local = parseRecord(municipalityValues)
  return local ? mergeMunicipalityValues(data, local) : data
}

export function resolveDocumentValue(
  key: string,
  metadata: unknown,
  municipalityId: string | undefined,
  household: HouseholdMember[] | null,
): string | number | undefined {
  const path = key.split('.').filter(Boolean)
  if (!path.length || path.some(part => unsafePathParts.has(part))) return undefined

  if (path[0] === 'hushall') return getHouseholdValue(household, key)
  const data = isRecord(metadata) ? parseRecord(metadata.data) ?? {} : {}
  const localValues = isRecord(metadata) && municipalityId
    ? getMunicipalityValues(metadata.kommuner, municipalityId)
    : undefined
  const resolvedData = applyMunicipalityValues(data, localValues)
  const value = getPathValue(resolvedData, path)

  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
    ? value
    : undefined
}