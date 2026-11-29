export interface ManualCategoryRecord {
  stem: string
  meta?: { title?: unknown, color?: unknown }
}

export interface ManualPageRecord {
  path: string
  stem?: string
}

export type ManualAreaEntry<T extends ManualCategoryRecord> =
  | { type: 'group', id: string, title: string, color: string, categories: T[] }
  | { type: 'category', category: T }

const swedishCollator = new Intl.Collator('sv-SE', { sensitivity: 'base' })
export const fallbackManualCategoryColor = '#176C68'

function hasSufficientContrastOnWhite(color: string): boolean {
  const channels = color.slice(1).match(/.{2}/g)?.map(channel => Number.parseInt(channel, 16) / 255)
  if (!channels || channels.length !== 3) return false

  const luminance = channels
    .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
    .reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index]!, 0)

  return 1.05 / (luminance + 0.05) >= 4.5
}

export function getContrastingManualTextColor(color: string): string {
  if (!/^#[\da-f]{6}$/i.test(color)) return fallbackManualCategoryColor
  if (hasSufficientContrastOnWhite(color)) return color

  const channels = color.slice(1).match(/.{2}/g)?.map(channel => Number.parseInt(channel, 16))
  if (!channels || channels.length !== 3) return fallbackManualCategoryColor

  let lower = 0
  let upper = 1
  let result = '#000000'

  for (let iteration = 0; iteration < 16; iteration += 1) {
    const blackMix = (lower + upper) / 2
    const candidate = `#${channels.map(channel => Math.round(channel * (1 - blackMix)).toString(16).padStart(2, '0')).join('')}`

    if (hasSufficientContrastOnWhite(candidate)) {
      result = candidate
      upper = blackMix
    }
    else {
      lower = blackMix
    }
  }

  return result
}

export function getManualAreaColor(area?: ManualCategoryRecord): string {
  const color = area?.meta?.color
  return typeof color === 'string'
    && /^#[\da-f]{6}$/i.test(color)
    ? color
    : fallbackManualCategoryColor
}

export function getManualCategoryColor(
  category: ManualCategoryRecord,
  categories: readonly ManualCategoryRecord[] = [],
): string {
  const categoryPath = getCategoryPathFromStem(category.stem)
  const group = categories.find(item => getCategoryPathFromStem(item.stem) === parentPath(categoryPath))
  return getManualAreaColor(group)
}

export function getManualPageSortGroup(page: ManualPageRecord): string {
  const sourcePath = page.stem || page.path
  const fileName = sourcePath.replace(/\.[^/.]+$/, '').split('/').at(-1) || ''
  const prefix = fileName.match(/^(\d+)_/)?.[1]
  return prefix ? prefix.replace(/^0+(?=\d)/, '') : '0'
}

function compareSortGroups(first: ManualPageRecord, second: ManualPageRecord): number {
  const firstGroup = getManualPageSortGroup(first)
  const secondGroup = getManualPageSortGroup(second)

  return firstGroup.length - secondGroup.length || firstGroup.localeCompare(secondGroup)
}

export function getCategoryPathFromStem(stem: string): string {
  return stem.split('/').slice(0, -1).join('/')
}

export function getCategoryIdFromStem(stem: string): string {
  return getCategoryPathFromStem(stem).split('/').at(-1) || ''
}

export function getPageCategoryPath(pagePath: string): string {
  return pagePath.replace(/^\/+|\/+$/g, '').split('/').slice(0, -1).join('/')
}

export function getPageCategoryId(pagePath: string): string {
  return getPageCategoryPath(pagePath).split('/').at(-1) || ''
}

function categoryTitle(category: ManualCategoryRecord): string {
  return typeof category.meta?.title === 'string' ? category.meta.title : ''
}

function parentPath(path: string): string {
  return path.split('/').slice(0, -1).join('/')
}

export function getManualAreaEntries<T extends ManualCategoryRecord>(
  categories: readonly T[],
): ManualAreaEntry<T>[] {
  const categoriesByPath = new Map(categories.map(category => [getCategoryPathFromStem(category.stem), category]))
  const categoryPaths = [...categoriesByPath.keys()]
  const groupPaths = new Set(categoryPaths.filter(path =>
    categoryPaths.some(candidate => parentPath(candidate) === path),
  ))
  const groups = [...groupPaths].flatMap((path) => {
    const group = categoriesByPath.get(path)
    if (!group) return []

    return [{
      type: 'group' as const,
      id: path,
      title: categoryTitle(group),
      color: getManualAreaColor(group),
      categories: [...categoriesByPath.entries()]
        .filter(([categoryPath]) => parentPath(categoryPath) === path)
        .map(([, category]) => category)
        .sort((first, second) => swedishCollator.compare(categoryTitle(first), categoryTitle(second))
          || swedishCollator.compare(getCategoryPathFromStem(first.stem), getCategoryPathFromStem(second.stem))),
    }]
  })
  const standaloneCategories = [...categoriesByPath.entries()]
    .filter(([path]) => !groupPaths.has(path) && !groupPaths.has(parentPath(path)))
    .map(([, category]) => ({ type: 'category' as const, category }))
  const entries: ManualAreaEntry<T>[] = [...groups, ...standaloneCategories]

  return entries.sort((first, second) => {
    const firstTitle = first.type === 'group' ? first.title : categoryTitle(first.category)
    const secondTitle = second.type === 'group' ? second.title : categoryTitle(second.category)
    const firstPath = first.type === 'group'
      ? first.id
      : getCategoryPathFromStem(first.category.stem)
    const secondPath = second.type === 'group'
      ? second.id
      : getCategoryPathFromStem(second.category.stem)

    return swedishCollator.compare(firstTitle, secondTitle) || swedishCollator.compare(firstPath, secondPath)
  })
}

export function getCategoryTitleForPage(
  page: ManualPageRecord,
  categories: readonly ManualCategoryRecord[],
): string {
  const categoryPath = getPageCategoryPath(page.path)
  const category = categories.find(item => getCategoryPathFromStem(item.stem) === categoryPath)

  return typeof category?.meta?.title === 'string' ? category.meta.title : ''
}

export function getCategoryHeaderTitleForPage(
  page: ManualPageRecord,
  categories: readonly ManualCategoryRecord[],
): string {
  const categoryPath = getPageCategoryPath(page.path)
  const category = categories.find(item => getCategoryPathFromStem(item.stem) === categoryPath)
  const title = categoryTitle(category ?? { stem: categoryPath })
  const group = categories.find(item => getCategoryPathFromStem(item.stem) === parentPath(categoryPath))
  const groupTitle = categoryTitle(group ?? { stem: parentPath(categoryPath) })

  return groupTitle ? `${groupTitle} - ${title}` : title
}

export function getCategoryColorForPage(
  page: ManualPageRecord,
  categories: readonly ManualCategoryRecord[],
): string {
  const categoryPath = getPageCategoryPath(page.path)
  const category = categories.find(item => getCategoryPathFromStem(item.stem) === categoryPath)

  return category ? getManualCategoryColor(category, categories) : fallbackManualCategoryColor
}

export function sortCategoriesByTitle<T extends ManualCategoryRecord>(categories: readonly T[]): T[] {
  return getManualAreaEntries(categories).flatMap(entry =>
    entry.type === 'group' ? entry.categories : [entry.category],
  )
}

export function sortManualPagesByCategoryAndTitle<T extends ManualPageRecord>(
  pages: readonly T[],
  categories: readonly ManualCategoryRecord[],
  getTitle: (page: T) => string,
): T[] {
  const categorySortKeys = new Map<string, { parentTitle: string, categoryTitle: string }>()
  for (const entry of getManualAreaEntries(categories)) {
    if (entry.type === 'group') {
      for (const category of entry.categories) {
        categorySortKeys.set(getCategoryPathFromStem(category.stem), {
          parentTitle: entry.title,
          categoryTitle: categoryTitle(category),
        })
      }
    }
    else {
      const path = getCategoryPathFromStem(entry.category.stem)
      categorySortKeys.set(path, { parentTitle: categoryTitle(entry.category), categoryTitle: '' })
    }
  }

  return [...pages].sort((first, second) => {
    const firstCategoryPath = getPageCategoryPath(first.path)
    const secondCategoryPath = getPageCategoryPath(second.path)
    const firstCategorySort = categorySortKeys.get(firstCategoryPath)
    const secondCategorySort = categorySortKeys.get(secondCategoryPath)
    const firstParentTitle = firstCategorySort?.parentTitle || firstCategoryPath
    const secondParentTitle = secondCategorySort?.parentTitle || secondCategoryPath

    return swedishCollator.compare(firstParentTitle, secondParentTitle)
      || swedishCollator.compare(firstCategorySort?.categoryTitle || '', secondCategorySort?.categoryTitle || '')
      || swedishCollator.compare(firstCategoryPath, secondCategoryPath)
      || compareSortGroups(first, second)
      || swedishCollator.compare(getTitle(first), getTitle(second))
  })
}