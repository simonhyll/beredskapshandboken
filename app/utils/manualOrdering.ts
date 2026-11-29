export interface ManualCategoryRecord {
  stem: string
  meta?: { title?: unknown }
}

export interface ManualPageRecord {
  path: string
}

const swedishCollator = new Intl.Collator('sv-SE', { sensitivity: 'base' })

export function getCategoryPathFromStem(stem: string): string {
  return stem.split('/').slice(0, -1).join('/')
}

export function getPageCategoryPath(pagePath: string): string {
  return pagePath.replace(/^\/+|\/+$/g, '').split('/').slice(0, -1).join('/')
}

export function getCategoryTitleForPage(
  page: ManualPageRecord,
  categories: readonly ManualCategoryRecord[],
): string {
  const categoryPath = getPageCategoryPath(page.path)
  const category = categories.find(item => getCategoryPathFromStem(item.stem) === categoryPath)

  return typeof category?.meta?.title === 'string' ? category.meta.title : ''
}

export function sortCategoriesByTitle<T extends ManualCategoryRecord>(categories: readonly T[]): T[] {
  return [...categories].sort((first, second) => {
    const firstTitle = typeof first.meta?.title === 'string' ? first.meta.title : ''
    const secondTitle = typeof second.meta?.title === 'string' ? second.meta.title : ''

    return swedishCollator.compare(firstTitle, secondTitle)
      || swedishCollator.compare(getCategoryPathFromStem(first.stem), getCategoryPathFromStem(second.stem))
  })
}

export function sortManualPagesByCategoryAndTitle<T extends ManualPageRecord>(
  pages: readonly T[],
  categories: readonly ManualCategoryRecord[],
  getTitle: (page: T) => string,
): T[] {
  const categoryTitles = new Map(categories.map((category) => {
    const title = typeof category.meta?.title === 'string' ? category.meta.title : ''
    return [getCategoryPathFromStem(category.stem), title]
  }))

  return [...pages].sort((first, second) => {
    const firstCategoryPath = getPageCategoryPath(first.path)
    const secondCategoryPath = getPageCategoryPath(second.path)
    const firstCategoryTitle = categoryTitles.get(firstCategoryPath) || firstCategoryPath
    const secondCategoryTitle = categoryTitles.get(secondCategoryPath) || secondCategoryPath

    return swedishCollator.compare(firstCategoryTitle, secondCategoryTitle)
      || swedishCollator.compare(firstCategoryPath, secondCategoryPath)
      || swedishCollator.compare(getTitle(first), getTitle(second))
  })
}