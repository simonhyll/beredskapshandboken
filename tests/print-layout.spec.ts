import { execFileSync } from 'node:child_process'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import {
  fallbackManualCategoryColor,
  getCategoryIdFromStem,
  getCategoryHeaderTitleForPage,
  getContrastingManualTextColor,
  getManualAreaColor,
  getManualAreaEntries,
  getManualCategoryColor,
  sortCategoriesByTitle,
  sortManualPagesByCategoryAndTitle,
} from '../app/utils/manualOrdering'
import { deserializeConfiguration, serializeConfiguration } from '../app/utils/handbookConfiguration'
import type { HandbookConfiguration } from '../app/types/handbook'

const outputDirectory = join(process.cwd(), 'artifacts', 'print')
const testOutputDirectory = join(process.cwd(), 'test-results')
const referenceConfiguration: HandbookConfiguration = {
  version: 1,
  municipalityId: '0580',
  household: null,
  areaIds: ['graviditet'],
  documentIds: ['foraldraskap/graviditet/1_nar-varkarna-startar'],
}
const completeConfiguration: HandbookConfiguration = {
  version: 1,
  municipalityId: '0580',
  household: null,
  areaIds: null,
}
const referencePrintUrl = `/print#${serializeConfiguration(referenceConfiguration)}`
const completePrintUrl = `/print#${serializeConfiguration(completeConfiguration)}`

async function readCategoryMetadata() {
  const contentRoot = join(process.cwd(), 'content')
  const groups = await readdir(contentRoot, { withFileTypes: true })
  const categories: Array<{ stem: string, meta: { title: string, color: string } }> = []
  const groupCategories: Array<{ stem: string, meta: { title: string, color: string } }> = []

  for (const group of groups.filter(entry => entry.isDirectory())) {
    const groupDirectory = join(contentRoot, group.name)
    const groupSource = await readFile(join(groupDirectory, '.navigation.yml'), 'utf8')
    const groupTitle = groupSource.match(/^title:\s*(.+)$/m)?.[1]?.trim()
    const groupColor = groupSource.match(/^color:\s*["']?(#[\da-f]{6})["']?\s*$/im)?.[1]
    if (!groupTitle || !groupColor) throw new Error(`Ogiltig gruppmetadata: ${group.name}`)
    groupCategories.push({ stem: `${group.name}/.navigation`, meta: { title: groupTitle, color: groupColor } })

    const entries = await readdir(groupDirectory, { withFileTypes: true })
    for (const category of entries.filter(entry => entry.isDirectory())) {
      const stem = `${group.name}/${category.name}/.navigation`
      const source = await readFile(join(groupDirectory, category.name, '.navigation.yml'), 'utf8')
      const title = source.match(/^title:\s*(.+)$/m)?.[1]?.trim()
      if (!title || /^color:/m.test(source)) throw new Error(`Ogiltig kategorimetadata: ${stem}`)
      categories.push({ stem, meta: { title, color: groupColor } })
    }
  }

  return sortCategoriesByTitle([...groupCategories, ...categories])
    .map(category => ({
      stem: category.stem,
      title: String(category.meta?.title),
      color: String(category.meta?.color),
    }))
}

function getSrgbChannels(color: string): number[] {
  return color.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/)?.slice(1).map(Number) ?? []
}

function getHsl(color: string): { hue: number, saturation: number } {
  const [red, green, blue] = color.slice(1).match(/.{2}/g)!.map(channel => Number.parseInt(channel, 16) / 255)
  const maximum = Math.max(red!, green!, blue!)
  const minimum = Math.min(red!, green!, blue!)
  const delta = maximum - minimum
  let hue = 0

  if (delta) {
    if (maximum === red) hue = 60 * (((green! - blue!) / delta) % 6)
    else if (maximum === green) hue = 60 * ((blue! - red!) / delta + 2)
    else hue = 60 * ((red! - green!) / delta + 4)
  }

  const lightness = (maximum + minimum) / 2
  const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0

  return { hue: (hue + 360) % 360, saturation }
}

function getCircularHueSpread(hues: number[]): number {
  const sorted = [...hues].sort((first, second) => first - second)
  const largestGap = Math.max(...sorted.map((hue, index) =>
    (sorted[(index + 1) % sorted.length]! + (index === sorted.length - 1 ? 360 : 0)) - hue,
  ))

  return 360 - largestGap
}

test('områdesfärger används från gruppmetadata och textaccenter behåller kontrast', () => {
  const category = { stem: 'foraldraskap/graviditet/.navigation', meta: { title: 'Graviditet', color: '#E8D9EB' } }
  const group = { stem: 'foraldraskap/.navigation', meta: { title: 'Föräldraskap', color: '#7E22CE' } }
  expect(getManualAreaColor(group)).toBe('#7E22CE')
  expect(getManualCategoryColor(category, [category, group])).toBe('#7E22CE')
  expect(getManualAreaColor({ stem: 'ogiltig/.navigation', meta: { color: '#E8D9EB' } })).toBe('#E8D9EB')
  expect(getContrastingManualTextColor('#E8D9EB')).not.toBe('#E8D9EB')
  expect(getManualAreaColor({ stem: 'ogiltig/.navigation', meta: { color: 'rgb(10, 20, 30)' } }))
    .toBe(fallbackManualCategoryColor)
  expect(getManualAreaColor({ stem: 'saknad/.navigation', meta: { color: 'var(--manual-warning)' } }))
    .toBe(fallbackManualCategoryColor)
  expect(getManualCategoryColor(category)).toBe(fallbackManualCategoryColor)
})

test('dokument sorteras på kategori, numerisk grupp och svensk titel', () => {
  const categories = [
    { stem: 'overlevnad/.navigation', meta: { title: 'Överlevnad' } },
    { stem: 'brandsakerhet/.navigation', meta: { title: 'Brandsäkerhet' } },
    { stem: 'hemberedskap/.navigation', meta: { title: 'Hemberedskap' } },
  ]
  const pages = [
    { path: '/hemberedskap/vatten', stem: 'hemberedskap/vatten.md', title: 'Vatten' },
    { path: '/brandsakerhet/slackare', title: 'Brandsläckare' },
    { path: '/hemberedskap/kontaktuppgifter', stem: 'hemberedskap/0_kontaktuppgifter.md', title: 'Kontaktuppgifter' },
    { path: '/hemberedskap/telefonnummer', stem: 'hemberedskap/01_telefonnummer.md', title: 'Telefonnummer' },
    { path: '/hemberedskap/forberedelser', stem: 'hemberedskap/1_forberedelser.md', title: 'Förberedelser' },
    { path: '/hemberedskap/aterkomst', stem: 'hemberedskap/2_aterkomst.md', title: 'Återkomst' },
    { path: '/hemberedskap/ovrigt', stem: 'hemberedskap/10_ovrigt.md', title: 'Övrigt' },
    { path: '/overlevnad/orientering', title: 'Orientering' },
  ]

  const sorted = sortManualPagesByCategoryAndTitle(pages, categories, page => page.title)

  expect(sorted.map(page => page.path)).toEqual([
    '/brandsakerhet/slackare',
    '/hemberedskap/kontaktuppgifter',
    '/hemberedskap/vatten',
    '/hemberedskap/forberedelser',
    '/hemberedskap/telefonnummer',
    '/hemberedskap/aterkomst',
    '/hemberedskap/ovrigt',
    '/overlevnad/orientering',
  ])
})

test('organisatoriska nivåer sorteras gemensamt och kategori-ID överlever gruppflytt', () => {
  const categories = [
    { stem: 'natur-och-friluftsliv/jakt/.navigation', meta: { title: 'Jakt' } },
    { stem: 'natur-och-friluftsliv/.navigation', meta: { title: 'Natur och friluftsliv' } },
    { stem: 'foraldraskap/spadbarn/.navigation', meta: { title: 'Spädbarn' } },
    { stem: 'foraldraskap/.navigation', meta: { title: 'Föräldraskap' } },
    { stem: 'foraldraskap/smabarn/.navigation', meta: { title: 'Småbarn' } },
    { stem: 'foraldraskap/graviditet/.navigation', meta: { title: 'Graviditet' } },
  ]

  expect(getManualAreaEntries(categories).map(entry => entry.type === 'group'
    ? `${entry.title}: ${entry.categories.map(category => category.meta?.title).join(', ')}`
    : entry.category.meta?.title,
  )).toEqual([
    'Föräldraskap: Graviditet, Småbarn, Spädbarn',
    'Natur och friluftsliv: Jakt',
  ])
  expect(sortCategoriesByTitle(categories).map(category => category.meta?.title)).toEqual([
    'Graviditet',
    'Småbarn',
    'Spädbarn',
    'Jakt',
  ])
  expect(getCategoryIdFromStem('foraldraskap/graviditet/.navigation')).toBe('graviditet')
  expect(getCategoryIdFromStem('smabarn/.navigation'))
    .toBe(getCategoryIdFromStem('foraldraskap/smabarn/.navigation'))
  expect(getCategoryHeaderTitleForPage(
    { path: '/cyber/digital-sakerhet-och-integritet/grundskydd' },
    [
      { stem: 'cyber/.navigation', meta: { title: 'Cyber' } },
      { stem: 'cyber/digital-sakerhet-och-integritet/.navigation', meta: { title: 'Digital säkerhet och integritet' } },
    ],
  )).toBe('Cyber - Digital säkerhet och integritet')

  const pages = [
    { path: '/natur-och-friluftsliv/jakt/utrustning', title: 'Utrustning' },
    { path: '/foraldraskap/spadbarn/omsorg', title: 'Omsorg' },
    { path: '/foraldraskap/graviditet/forberedelser', title: 'Förberedelser' },
    { path: '/foraldraskap/smabarn/trygghet', title: 'Trygghet' },
  ]
  expect(sortManualPagesByCategoryAndTitle(pages, categories, page => page.title).map(page => page.path)).toEqual([
    '/foraldraskap/graviditet/forberedelser',
    '/foraldraskap/smabarn/trygghet',
    '/foraldraskap/spadbarn/omsorg',
    '/natur-och-friluftsliv/jakt/utrustning',
  ])
})

test('områdesgrupper äger färgerna och kategorier ärver dem', async () => {
  const contentRoot = join(process.cwd(), 'content')
  const groupEntries = await readdir(contentRoot, { withFileTypes: true })
  const groupPaths = groupEntries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort()
  expect(groupPaths).toHaveLength(11)

  let categoryCount = 0
  const groupColors: string[] = []
  const categoryRecords: Array<{ stem: string, meta: { title: string } }> = []
  for (const groupSlug of groupPaths) {
    const groupDirectory = join(contentRoot, groupSlug)
    const groupNavigation = await readFile(join(groupDirectory, '.navigation.yml'), 'utf8')
    expect(groupNavigation).toMatch(/^title:\s*\S+/m)
    const groupColor = groupNavigation.match(/^color:\s*["']?(#[\da-f]{6})["']?\s*$/im)?.[1]
    expect(groupColor).toBeTruthy()
    expect(getManualAreaColor({ stem: `${groupSlug}/.navigation`, meta: { color: groupColor } })).toBe(groupColor)
    groupColors.push(groupColor!)

    const entries = await readdir(groupDirectory, { withFileTypes: true })
    const categoryDirectories = entries.filter(entry => entry.isDirectory()).map(entry => entry.name)
    for (const categorySlug of categoryDirectories) {
      const path = join(groupDirectory, categorySlug, '.navigation.yml')
      const source = await readFile(path, 'utf8')
      const title = source.match(/^title:\s*(.+)$/m)?.[1]?.trim()
      expect(title).toBeTruthy()
      expect(source).not.toMatch(/^color:/m)
      categoryRecords.push({ stem: `${groupSlug}/${categorySlug}/.navigation`, meta: { title: title! } })
      categoryCount += 1
    }
  }
  expect(categoryCount).toBe(41)
  expect(new Set(groupColors).size).toBe(11)
  for (const category of categoryRecords) {
    const groupSlug = category.stem.split('/')[0]!
    const groupColor = (await readFile(join(contentRoot, groupSlug, '.navigation.yml'), 'utf8'))
      .match(/^color:\s*["']?(#[\da-f]{6})["']?\s*$/im)?.[1]
    expect(getManualCategoryColor(category, [
      ...categoryRecords,
      { stem: `${groupSlug}/.navigation`, meta: { title: groupSlug, color: groupColor } },
    ])).toBe(groupColor)
  }

  const familyHues = new Map<string, number[]>()
  for (const category of await readCategoryMetadata()) {
    const color = getHsl(category.color)
    if (color.saturation < 0.25) continue
    const family = category.stem.split('/')[0]!
    familyHues.set(family, [...familyHues.get(family) ?? [], color.hue])
  }
  for (const hues of familyHues.values()) {
    expect(getCircularHueSpread(hues)).toBeCloseTo(0, 10)
  }

  const navigationPaths: string[] = []
  async function collectNavigationPaths(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) await collectNavigationPaths(path)
      else if (entry.name === '.navigation.yml') navigationPaths.push(path)
    }
  }
  await collectNavigationPaths(contentRoot)
  expect(navigationPaths).toHaveLength(52)
})

test('aktiva områdesgrupper är kollapsade som standard och visar sina kategorier vid expansion', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.area-group')).toHaveCount(11)
  await expect(page.locator('.area-group-disclosure[aria-expanded="true"]')).toHaveCount(0)
  const parentingRegion = page.getByRole('region', { name: 'Föräldraskap' })
  await expect(parentingRegion.locator('.area-group-summary')).toHaveText('5 av 5 valda · 5 blad')
  await page.getByRole('button', { name: 'Visa kategorier i Föräldraskap' }).click()
  await expect(parentingRegion.locator('.area-group-categories .area-option')).toHaveCount(5)
  await expect(page.getByRole('checkbox', { name: /Graviditet/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Skolbarn/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Småbarn/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Spädbarn/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: /Tonåringar/ })).toBeVisible()
})

test('numeriska prefix från verkliga innehållsfiler styr utskriftsordningen utan att synas i titeln', async ({ page }) => {
  const configuration: HandbookConfiguration = {
    version: 1,
    household: null,
    areaIds: ['graviditet'],
  }
  await page.goto(`/print#${serializeConfiguration(configuration)}`)

  await expect(page.locator('.manual-sheet:not(.manual-metadata-sheet) h1')).toHaveText([
    'När värkarna startar',
  ])
  await expect(page.locator('.manual-metadata-area-count')).toHaveText(['1'])
})

test('startsidan visar kategorifärger på hela urvalskortet och behåller den neutrala kompletta handboken', async ({ page }) => {
  await page.goto('/')
  const expandParenting = page.getByRole('button', { name: 'Visa kategorier i Föräldraskap' })
  await expect(expandParenting).toHaveAttribute('aria-expanded', 'false')
  await expandParenting.click()
  await page.screenshot({ path: join(testOutputDirectory, 'category-selection.png'), fullPage: true })

  const options = page.locator('.area-option')
  expect(await options.count()).toBeGreaterThan(1)
  await expect(options.first().locator('input')).toBeChecked()
  await expect(options.nth(1).locator('input')).toBeDisabled()
  await expect(options.first()).toContainText('Komplett beredskapshandbok')
  const groupCheckbox = page.getByRole('checkbox', { name: 'Välj alla beredskapsområden i Föräldraskap' })
  const parentingRegion = page.getByRole('region', { name: 'Föräldraskap' })
  const groupColorStyles = await parentingRegion.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      color: style.getPropertyValue('--area-group-color').trim(),
      background: style.backgroundColor,
      border: style.borderTopColor,
    }
  })
  const firstCategoryColor = await parentingRegion.locator('.area-option--category').first().evaluate(element =>
    getComputedStyle(element).getPropertyValue('--area-color').trim(),
  )
  const expectedParentingColor = (await readCategoryMetadata()).find(category => category.title === 'Graviditet')?.color
  expect(groupColorStyles.color).toBe(firstCategoryColor)
  expect(groupColorStyles.color).toBe(expectedParentingColor)
  expect(groupColorStyles.background).not.toBe('rgb(255, 255, 255)')
  expect(groupColorStyles.border).not.toBe('rgb(214, 223, 216)')
  const parentingSummary = parentingRegion.locator('.area-group-summary')
  await expect(groupCheckbox).toBeChecked()
  await expect(groupCheckbox).toBeDisabled()
  const initialGroupSummary = (await parentingSummary.innerText()).trim()
  const initialCounts = initialGroupSummary.match(/^(\d+) av (\d+) valda · (\d+) blad$/)
  expect(initialCounts).not.toBeNull()
  const groupCategoryCount = Number(initialCounts?.[2])
  const groupPageCount = Number(initialCounts?.[3])
  expect(Number(initialCounts?.[1])).toBe(groupCategoryCount)
  expect(groupCategoryCount).toBeGreaterThan(1)
  await expect(page.getByRole('radio')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Skapa handbok' })).toHaveCount(1)

  const titles = await options.locator('.option-title').allTextContents()
  const categories = titles.slice(1)
  expect(categories).toContain('Graviditet')
  expect(categories).toHaveLength(groupCategoryCount)
  await expect(options.first()).not.toHaveAttribute('style', /--area-color/)
  const categoryOption = options.nth(1)
  await expect(categoryOption).toHaveClass(/area-option--category/)
  await expect(categoryOption).toHaveClass(/area-option--selected/)
  await expect(categoryOption).toHaveClass(/area-option-disabled/)
  await expect(categoryOption).not.toContainText('●')
  await expect(categoryOption.locator('.area-color-mark')).toHaveCount(0)
  const disabledCategoryColors = await categoryOption.evaluate((element) => {
    const style = getComputedStyle(element)
    return { background: style.backgroundColor, border: style.borderTopColor, text: style.color }
  })
  expect(disabledCategoryColors.background).not.toBe('rgb(255, 255, 255)')
  expect(await categoryOption.evaluate(element => getComputedStyle(element).getPropertyValue('--area-color').trim()))
    .toBe(expectedParentingColor)
  expect(disabledCategoryColors.border).not.toBe('rgb(214, 223, 216)')
  expect(disabledCategoryColors.text).toBe('rgb(33, 55, 70)')
  await expect(options.nth(1).locator('.option-description')).toHaveText(/\d+( av \d+)? blad/)
  const allCategoryCount = (await readCategoryMetadata()).length
  const initialSelectionSummary = (await page.locator('.selection-footer p').innerText()).trim()
  const initialSelectionCounts = initialSelectionSummary.match(/^(\d+) områden valda · (\d+) innehållsblad$/)
  expect(initialSelectionCounts).not.toBeNull()
  expect(Number(initialSelectionCounts?.[1])).toBe(allCategoryCount)
  expect(Number(initialSelectionCounts?.[2])).toBeGreaterThanOrEqual(allCategoryCount)

  const disclosure = page.getByRole('button', { name: 'Dölj kategorier i Föräldraskap' })
  await disclosure.click()
  await expect(page.getByRole('button', { name: 'Visa kategorier i Föräldraskap' })).toHaveAttribute('aria-expanded', 'false')
  await expect(parentingRegion.locator('.area-group-categories .area-option')).toHaveCount(0)
  await expect(groupCheckbox).toBeChecked()
  await page.getByRole('button', { name: 'Visa kategorier i Föräldraskap' }).click()
  await options.first().locator('input').uncheck()

  const pregnancy = options.filter({ hasText: 'Graviditet' })
  const pregnancyPages = Number((await pregnancy.locator('.option-description').innerText()).match(/^(\d+)/)?.[1] ?? 0)
  await expect(groupCheckbox).toBeEnabled()
  await expect(groupCheckbox).not.toBeChecked()
  await expect(pregnancy.locator('input')).toBeEnabled()
  const defaultCategoryBackground = await pregnancy.evaluate(element => getComputedStyle(element).backgroundColor)
  await pregnancy.hover()
  const hoverCategoryBackground = await pregnancy.evaluate(element => getComputedStyle(element).backgroundColor)
  expect(hoverCategoryBackground).not.toBe(defaultCategoryBackground)
  await pregnancy.locator('input').check()
  await expect(pregnancy).toHaveClass(/area-option--selected/)
  await expect(groupCheckbox).not.toBeChecked()
  await expect(groupCheckbox).toHaveJSProperty('indeterminate', true)
  await expect(parentingSummary).toHaveText(`1 av ${groupCategoryCount} valda · ${pregnancyPages} blad`)
  await groupCheckbox.check()
  await expect(parentingSummary).toHaveText(`${groupCategoryCount} av ${groupCategoryCount} valda · ${groupPageCount} blad`)
  await groupCheckbox.uncheck()
  await expect(parentingSummary).toHaveText(`0 av ${groupCategoryCount} valda · 0 blad`)
  await pregnancy.locator('input').check()
  await pregnancy.locator('input').focus()
  await expect(pregnancy).toHaveCSS('outline-width', '2px')
  await expect(page.locator('.selection-footer p')).toContainText(/^1 område valt · \d+ innehållsblad/)
  await page.getByRole('button', { name: 'Skapa handbok' }).last().click()
  await expect(page).toHaveURL(/\/print#v1=/)
})

test('referensbladet renderas efter metadatabladet med lokala kontaktdata', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1300 })
  const response = await page.goto(referencePrintUrl)

  expect(response?.status()).toBe(200)
  await expect(page.locator('.manual-sheet')).toHaveCount(2)
  const metadataSheet = page.locator('.manual-metadata-sheet')
  const sheet = page.locator('.manual-sheet[aria-label="När värkarna startar"]')
  await expect(metadataSheet.getByRole('heading', { level: 1, name: 'Beredskapshandboken' })).toBeVisible()
  const metadataSectionHeadings = metadataSheet.locator(':scope > section > h2')
  await expect(metadataSectionHeadings).toHaveText([
    'Områden i handboken',
    'Så använder du handboken',
    'Öva och sprid kunskap',
  ])
  const metadataHeadingStyles = await metadataSectionHeadings.evaluateAll(headings => headings.map((heading) => {
    const style = getComputedStyle(heading)
    const numberStyle = getComputedStyle(heading, '::before')
    return {
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      lineHeight: style.lineHeight,
      marginTop: style.marginTop,
      marginBottom: style.marginBottom,
      numberSize: numberStyle.fontSize,
      numberWeight: numberStyle.fontWeight,
      numberColor: numberStyle.color,
      numberGap: style.columnGap,
    }
  }))
  expect(metadataHeadingStyles[0]).toEqual(metadataHeadingStyles[1])
  expect(metadataHeadingStyles[1]).toEqual(metadataHeadingStyles[2])
  const metadataSectionNumbers = await metadataSectionHeadings.evaluateAll(headings => headings.map(heading =>
    getComputedStyle(heading, '::before').content,
  ))
  expect(metadataSectionNumbers).toEqual([
    'counter(manual-section, decimal-leading-zero)',
    'counter(manual-section, decimal-leading-zero)',
    'counter(manual-section, decimal-leading-zero)',
  ])
  await expect(metadataSheet.locator('.manual-metadata-practice li')).toHaveCount(3)
  await expect(metadataSheet.locator('.manual-metadata-practice li strong')).toHaveText([
    'Inventera',
    'Öva',
    'Sprid kunskapen',
  ])
  await expect(metadataSheet.locator('.manual-metadata-footer-left > .manual-metadata-principle')).toBeVisible()
  await expect(metadataSheet.locator('.manual-metadata-footer-details > .manual-metadata-project')).toBeVisible()
  await expect(metadataSheet.locator('.manual-metadata-footer-details > .manual-metadata-attribution')).toBeVisible()
  await expect(metadataSheet.locator('.manual-metadata-attribution strong')).toHaveText('Initiativtagare')
  await expect(metadataSheet.locator('.manual-metadata-attribution')).toContainText('Simon Hyll')
  await expect(metadataSheet.locator('.manual-metadata-attribution'))
    .toContainText('Det här är handboken jag själv önskar jag haft genom livet. Lycka till!')
  await expect(metadataSheet.locator('.manual-metadata-footer > .manual-metadata-qr')).toBeVisible()
  await expect(metadataSheet.locator('.manual-metadata-footer-left > .manual-metadata-principle + .manual-metadata-footer-details')).toHaveCount(1)
  await page.emulateMedia({ media: 'print' })
  const metadataLayout = await metadataSheet.evaluate((sheet) => {
    const sheetRect = sheet.getBoundingClientRect()
    const footerRect = sheet.querySelector<HTMLElement>('.manual-metadata-footer')!.getBoundingClientRect()
    const sheetStyle = getComputedStyle(sheet)
    const area = sheet.querySelector<HTMLElement>('.manual-metadata-area')!
    const areaNumber = area.querySelector<HTMLElement>('.manual-metadata-area-number')!

    return {
      footerGap: sheetRect.bottom - Number.parseFloat(sheetStyle.paddingBottom) - footerRect.bottom,
      sectionGap: Number.parseFloat(sheetStyle.rowGap),
      areaFontSize: Number.parseFloat(getComputedStyle(area).fontSize),
      areaPaddingTop: Number.parseFloat(getComputedStyle(area).paddingTop),
      areaNumberFontSize: Number.parseFloat(getComputedStyle(areaNumber).fontSize),
    }
  })
  expect(Math.abs(metadataLayout.footerGap)).toBeLessThan(1)
  expect(metadataLayout.sectionGap).toBeCloseTo(3 * 96 / 25.4, 1)
  expect(metadataLayout.areaFontSize).toBeGreaterThan(9.4)
  expect(metadataLayout.areaPaddingTop).toBeGreaterThan(2.8)
  expect(metadataLayout.areaNumberFontSize).toBeGreaterThan(9.1)
  const summaryRows = await metadataSheet.locator('.manual-metadata-summary-item').evaluateAll(items => items.map(item => [
    item.querySelector('.manual-metadata-summary-label')!.getBoundingClientRect(),
    item.querySelector('strong')!.getBoundingClientRect(),
    item.querySelector('.manual-metadata-summary-detail')!.getBoundingClientRect(),
  ].map(rect => rect.top)))
  for (let rowIndex = 0; rowIndex < 3; rowIndex += 1) {
    const tops = summaryRows.map(rows => rows[rowIndex]!)
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1)
  }
  await expect(metadataSheet).toContainText('Linköping')
  await expect(metadataSheet.locator('.manual-metadata-summary-item').nth(3).locator('strong')).toHaveText('1')
  await expect(metadataSheet.locator('.manual-metadata-area-number')).toHaveText(['01'])
  await expect(metadataSheet.locator('.manual-metadata-area-number')).toHaveCSS('color', 'rgb(72, 27, 131)')
  await expect(metadataSheet.locator('.manual-metadata-area-number')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(metadataSheet.locator('.manual-metadata-area-title')).toHaveText(['Graviditet'])
  await expect(metadataSheet.locator('.manual-metadata-area-count')).toHaveText(['1'])
  await expect(metadataSheet.locator('.manual-metadata-areas')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(metadataSheet.locator('.manual-metadata-areas')).toHaveCSS('border-left-width', '0px')
  const metadataAreaBox = metadataSheet.locator('.manual-metadata-area')
  const metadataBoxColors = await metadataAreaBox.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      border: style.borderTopColor,
      borderStyle: style.borderTopStyle,
      tint: style.getPropertyValue('--category-color-tint'),
      borderTint: style.getPropertyValue('--category-color-border'),
    }
  })
  expect(getSrgbChannels(metadataBoxColors.background)).toEqual([
    expect.closeTo(229.38 / 255, 3),
    expect.closeTo(223.08 / 255, 3),
    expect.closeTo(237.64 / 255, 3),
  ])
  expect(metadataBoxColors.borderStyle).toBe('none')
  expect(metadataBoxColors.tint).toContain('14%')
  expect(metadataBoxColors.borderTint).toContain('55%')
  await expect(metadataSheet).toHaveAttribute('aria-label', 'Beredskapshandbokens metadatablad')
  await expect(sheet).toHaveCount(1)
  await expect(sheet).toHaveAttribute('aria-label', 'När värkarna startar')
  await expect(sheet.locator('.manual-header')).toHaveCount(1)
  await expect(sheet.locator('.manual-write-in')).toHaveCount(1)
  await expect(sheet.getByRole('heading', { level: 1, name: 'När värkarna startar' })).toBeVisible()
  await expect(sheet.locator('.manual-header__main > h1 + p'))
    .toHaveText('Så hanterar ni värkar och förbereder er för avfärd.')
  await expect.poll(() => sheet.locator('h1').evaluate(element => getComputedStyle(element, '::before').content))
    .toBe('"Föräldraskap - Graviditet"')
  await expect.poll(() => sheet.locator('h1').evaluate(element => getComputedStyle(element, '::before').color))
    .toBe('rgb(72, 27, 131)')
  await expect(sheet.getByText('Graviditetsvecka', { exact: true })).toBeVisible()
  await expect(sheet.getByText('Mät värkarna – längd och tid mellan värkstarterna.')).toBeVisible()
  expect(await sheet.innerText()).not.toMatch(/ELSA|Birth App/i)
  await expect(sheet.getByText(/Stödperson:/)).toHaveCount(0)
  await expect(sheet.getByText('Ring även vid behov eller oro.', { exact: true })).toBeVisible()
  await expect(sheet.getByText('Före 37+0: ring direkt vid tecken på förlossningsstart.')).toBeVisible()
  await expect(sheet.getByText('Följ vårdpersonalens råd. Fördröj aldrig vård för att packa.')).toBeVisible()
  await expect(sheet.locator('.manual-contacts')).toHaveCount(2)
  await expect(sheet.locator('.manual-contacts tbody tr:visible')).toHaveCount(5)
  await expect(sheet.getByText('Förlossningen · US Linköping · 24/7')).toBeVisible()
  await expect(sheet.getByText('010-105 95 94')).toBeVisible()
  await expect(sheet.locator('li input[type="checkbox"]')).toHaveCount(19)
  await expect(sheet.locator('.manual-illustrated-checklist li')).toHaveCount(2)
  await expect(sheet.locator('.manual-illustrated-checklist li input[type="checkbox"]')).toHaveCount(2)
  await expect(sheet.locator('.manual-illustrated-checklist')).toContainText('≈ 60 sek')
  await expect(sheet.locator('.manual-illustrated-checklist')).toContainText('3–4 värkar')
  await expect(sheet.locator('.manual-callout--info ul > li')).toHaveCount(4)
  await expect(sheet.locator('.manual-callout--info ol')).toHaveCount(0)
  await expect(sheet.locator('img')).toHaveCount(6)
  await expect(sheet.locator('blockquote')).toContainText('Jag andas.')
  await expect(sheet.locator('blockquote')).toContainText('Jag tar en värk i taget.')
  await expect.poll(() => sheet.locator('img').evaluateAll(images =>
    images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0),
  )).toBe(true)

  await page.emulateMedia({ media: 'print' })
  await page.evaluate(() => document.fonts.ready)
  await expect(metadataSheet.locator('.manual-metadata-qr-image svg')).toBeVisible()

  const metadataMeasurements = await metadataSheet.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const qr = element.querySelector<HTMLElement>('.manual-metadata-qr-image')
    const contentBounds = {
      left: rect.left + Number.parseFloat(style.paddingLeft),
      right: rect.right - Number.parseFloat(style.paddingRight),
      top: rect.top + Number.parseFloat(style.paddingTop),
      bottom: rect.bottom - Number.parseFloat(style.paddingBottom),
    }
    const textOutOfBounds: string[] = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()

    while (node) {
      if (node.textContent?.trim()) {
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const textRect of range.getClientRects()) {
          if (textRect.width && textRect.height && (
            textRect.left < contentBounds.left - 1
            || textRect.right > contentBounds.right + 1
            || textRect.top < contentBounds.top - 1
            || textRect.bottom > contentBounds.bottom + 1
          )) textOutOfBounds.push(node.textContent.trim())
        }
      }
      node = walker.nextNode()
    }

    return {
      width: rect.width,
      height: rect.height,
      expectedWidth: 210 * 96 / 25.4,
      expectedHeight: 297 * 96 / 25.4,
      horizontalOverflow: element.scrollWidth > element.clientWidth + 1,
      verticalOverflow: element.scrollHeight > element.clientHeight + 1,
      textOutOfBounds,
      qrWidth: qr?.getBoundingClientRect().width ?? 0,
      pxPerMm: rect.width / 210,
    }
  })
  expect(metadataMeasurements.width).toBeCloseTo(metadataMeasurements.expectedWidth, 0)
  expect(metadataMeasurements.height).toBeCloseTo(metadataMeasurements.expectedHeight, 0)
  expect(metadataMeasurements.horizontalOverflow).toBe(false)
  expect(metadataMeasurements.verticalOverflow).toBe(false)
  expect(metadataMeasurements.textOutOfBounds).toEqual([])
  expect(metadataMeasurements.qrWidth).toBeCloseTo(34 * metadataMeasurements.pxPerMm, 0)

  const measurements = await sheet.evaluate((element) => {
    const sheetRect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const pxFromMm = (value: number) => value * 96 / 25.4
    const mmFromPx = (value: string) => Number.parseFloat(value) * 25.4 / 96
    const checkbox = element.querySelector<HTMLInputElement>('li input[type="checkbox"]')
    const firstItem = checkbox?.closest('li')
    const textWalker = firstItem
      ? document.createTreeWalker(firstItem, NodeFilter.SHOW_TEXT, {
          acceptNode: node => node.textContent?.trim()
            ? NodeFilter.FILTER_ACCEPT
            : NodeFilter.FILTER_REJECT,
        })
      : null
    const firstText = textWalker?.nextNode() ?? null
    const firstTextRange = document.createRange()
    if (firstText) firstTextRange.selectNodeContents(firstText)
    const firstTextRect = firstTextRange.getClientRects()[0]
    const footer = element.querySelector<HTMLElement>('.manual-footer')
    const primaryNumber = element.querySelector<HTMLElement>(
      '.manual-contacts--primary .manual-contact__number',
    )
    const emergencyNumber = element.querySelector<HTMLElement>(
      '.manual-contact--alert .manual-contact__number',
    )
    const secondaryNumber = element.querySelector<HTMLElement>(
      '.manual-contacts:not(.manual-contacts--primary) tr:not(.manual-contact--alert) .manual-contact__number',
    )
    const warningBody = element.querySelector<HTMLElement>('.manual-callout--alert p:not(:has(strong))')
    const criticalWarning = element.querySelector<HTMLElement>('.manual-callout--alert strong')
    const mantra = element.querySelector<HTMLElement>('blockquote')
    const illustratedCards = [...element.querySelectorAll<HTMLElement>('.manual-illustrated-checklist > ul > li')]
    const illustratedCardSizes = illustratedCards.map((card) => {
      const rect = card.getBoundingClientRect()
      return { width: rect.width, height: rect.height }
    })
    const illustratedCardLabels = illustratedCards.map(card =>
      card.querySelector<HTMLElement>('.manual-list-item__content > strong:first-of-type')?.innerText,
    )
    const toolGrid = element.querySelector<HTMLElement>('.manual-callout--info ul:has(img)')
    const toolIcon = element.querySelector<HTMLImageElement>('.manual-callout--info ul img')
    const contentBounds = {
      left: sheetRect.left + Number.parseFloat(style.paddingLeft),
      right: sheetRect.right - Number.parseFloat(style.paddingRight),
      top: sheetRect.top + Number.parseFloat(style.paddingTop),
      bottom: sheetRect.bottom - Number.parseFloat(style.paddingBottom),
    }
    const textOutOfBounds: string[] = []
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()

    while (node) {
      if (node.textContent?.trim()) {
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          if (rect.width && rect.height && (
            rect.left < contentBounds.left - 1
            || rect.right > contentBounds.right + 1
            || rect.top < contentBounds.top - 1
            || rect.bottom > contentBounds.bottom + 1
          )) {
            textOutOfBounds.push(node.textContent.trim())
          }
        }
      }
      node = walker.nextNode()
    }

    const sections = [...element.querySelectorAll('h2:not(.manual-callout h2)')]
      .map(heading => getComputedStyle(heading, '::before').counterIncrement)
    const calloutSectionCounters = [...element.querySelectorAll('.manual-callout h2')]
      .map(heading => getComputedStyle(heading, '::before').counterIncrement)
    const listNumbers = [...element.querySelectorAll('ol > li')].map((item) => {
      const marker = getComputedStyle(item, '::before')
      return {
        counterIncrement: getComputedStyle(item).counterIncrement,
        content: marker.content,
        display: marker.display,
        placeItems: marker.placeItems,
        width: Number.parseFloat(marker.width),
        height: Number.parseFloat(marker.height),
      }
    })
    const headingLinks = [...element.querySelectorAll<HTMLElement>('h1 a, h2 a, h3 a, h4 a')]
      .map((anchor) => ({
        color: getComputedStyle(anchor).color,
        decoration: getComputedStyle(anchor).textDecorationLine,
        headingColor: getComputedStyle(anchor.closest('h1, h2, h3, h4')!).color,
      }))

    return {
      width: sheetRect.width,
      height: sheetRect.height,
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      boxSizing: style.boxSizing,
      boxShadow: style.boxShadow,
      transform: style.transform,
      zoom: style.zoom,
      frameDisplay: getComputedStyle(element.parentElement!).display,
      expectedWidth: pxFromMm(210),
      expectedHeight: pxFromMm(297),
      horizontalOverflow: element.scrollWidth > element.clientWidth + 1,
      verticalOverflow: element.scrollHeight > element.clientHeight + 1,
      textOutOfBounds,
      leftPadding: mmFromPx(style.paddingLeft),
      rightPadding: mmFromPx(style.paddingRight),
      topPadding: mmFromPx(style.paddingTop),
      bottomPadding: mmFromPx(style.paddingBottom),
      checkboxWidth: checkbox?.getBoundingClientRect().width ?? 0,
      checkboxHeight: checkbox?.getBoundingClientRect().height ?? 0,
      checkboxLeftInset: checkbox
        ? (checkbox.getBoundingClientRect().left - contentBounds.left) * 25.4 / 96
        : Number.POSITIVE_INFINITY,
      checkboxCenterOffset: checkbox && firstTextRect
        ? Math.abs(
            checkbox.getBoundingClientRect().y + checkbox.getBoundingClientRect().height / 2
            - (firstTextRect.y + firstTextRect.height / 2),
          )
        : Number.POSITIVE_INFINITY,
      footerAlignment: footer ? getComputedStyle(footer).textAlign : 'missing',
      footerCentered: footer
        ? Math.abs(footer.getBoundingClientRect().left + footer.getBoundingClientRect().width / 2
          - (contentBounds.left + contentBounds.right) / 2)
        : Number.POSITIVE_INFINITY,
      sectionHeadingTransform: getComputedStyle(
        element.querySelector('h2:not(.manual-callout h2)')!,
      ).textTransform,
      columnsAlignment: getComputedStyle(element.querySelector('.manual-columns')!).alignItems,
      writeInLines: element.querySelectorAll('.manual-write-in__line').length,
      sections,
      calloutSectionCounters,
      listNumbers,
      primaryNumberSize: primaryNumber ? Number.parseFloat(getComputedStyle(primaryNumber).fontSize) * 0.75 : 0,
      emergencyNumberSize: emergencyNumber ? Number.parseFloat(getComputedStyle(emergencyNumber).fontSize) * 0.75 : 0,
      emergencyNumberColor: emergencyNumber ? getComputedStyle(emergencyNumber).color : 'missing',
      secondaryNumberSize: secondaryNumber ? Number.parseFloat(getComputedStyle(secondaryNumber).fontSize) * 0.75 : 0,
      warningBodyColor: warningBody ? getComputedStyle(warningBody).color : 'missing',
      criticalWarningColor: criticalWarning ? getComputedStyle(criticalWarning).color : 'missing',
      mantraAlignment: mantra ? getComputedStyle(mantra).textAlign : 'missing',
      mantraFontSize: mantra ? Number.parseFloat(getComputedStyle(mantra).fontSize) * 0.75 : 0,
      illustratedCardSizes,
      illustratedCardLabels,
      toolGridColumns: toolGrid ? getComputedStyle(toolGrid).gridTemplateColumns.split(' ').length : 0,
      toolIconWidth: toolIcon?.getBoundingClientRect().width ?? 0,
      toolIconCount: element.querySelectorAll('img[src^="/illustrations/tool-"]').length,
      headingLinks,
      printToolbarVisible: [...document.querySelectorAll<HTMLElement>('.screen-only')]
        .some(item => getComputedStyle(item).display !== 'none'),
      documentMargins: [
        getComputedStyle(document.documentElement).margin,
        getComputedStyle(document.body).margin,
        getComputedStyle(document.querySelector('.print-page')!).margin,
      ],
      pageNavigationVisible: [...document.querySelectorAll<HTMLElement>('nav')]
        .some(item => getComputedStyle(item).display !== 'none'),
    }
  })

  expect(measurements.width).toBeCloseTo(measurements.expectedWidth, 0)
  expect(measurements.height).toBeCloseTo(measurements.expectedHeight, 0)
  expect(measurements.boxSizing).toBe('border-box')
  expect(measurements.boxShadow).toBe('none')
  expect(measurements.transform).toBe('none')
  expect(measurements.zoom).toBe('1')
  expect(measurements.frameDisplay).toBe('contents')
  expect(measurements.leftPadding).toBeCloseTo(16, 0)
  expect(measurements.rightPadding).toBeCloseTo(10, 0)
  expect(measurements.topPadding).toBeCloseTo(10, 0)
  expect(measurements.bottomPadding).toBeCloseTo(10, 0)
  expect(measurements.horizontalOverflow).toBe(false)
  expect(measurements.verticalOverflow, JSON.stringify({
    clientHeight: measurements.clientHeight,
    scrollHeight: measurements.scrollHeight,
  })).toBe(false)
  expect(measurements.textOutOfBounds).toEqual([])
  expect(measurements.checkboxWidth).toBeCloseTo(3.2 * 96 / 25.4, 0)
  expect(measurements.checkboxHeight).toBeCloseTo(3.2 * 96 / 25.4, 0)
  expect(measurements.checkboxLeftInset).toBeCloseTo(0, 0)
  expect(measurements.checkboxCenterOffset).toBeLessThan(2)
  expect(measurements.footerAlignment).toBe('center')
  expect(measurements.footerCentered).toBeLessThan(1)
  expect(measurements.sectionHeadingTransform).toBe('uppercase')
  expect(measurements.columnsAlignment).toBe('stretch')
  expect(measurements.writeInLines).toBe(2)
  expect(measurements.sections).toEqual(['manual-section 1', 'manual-section 1', 'manual-section 1'])
  expect(measurements.calloutSectionCounters).toEqual(['none', 'none', 'none'])
  expect(measurements.listNumbers).toEqual([])
  expect(measurements.primaryNumberSize).toBeGreaterThanOrEqual(24)
  expect(measurements.emergencyNumberSize).toBeGreaterThanOrEqual(20)
  expect(measurements.emergencyNumberSize).toBeGreaterThan(measurements.secondaryNumberSize)
  expect(measurements.emergencyNumberColor).toBe('rgb(165, 46, 42)')
  expect(measurements.warningBodyColor).toBe('rgb(33, 55, 70)')
  expect(measurements.criticalWarningColor).toBe('rgb(165, 46, 42)')
  expect(measurements.mantraAlignment).toBe('center')
  expect(measurements.mantraFontSize).toBeGreaterThanOrEqual(12)
  expect(measurements.illustratedCardSizes).toHaveLength(2)
  expect(measurements.illustratedCardSizes[0].width).toBeCloseTo(measurements.illustratedCardSizes[1].width, 0)
  expect(measurements.illustratedCardSizes[0].height).toBeCloseTo(measurements.illustratedCardSizes[1].height, 0)
  expect(measurements.illustratedCardLabels).toEqual(['VÄRKENS LÄNGD', 'VÄRKARNAS FREKVENS'])
  expect(measurements.toolGridColumns).toBe(2)
  expect(measurements.toolIconWidth).toBeCloseTo(12 * 96 / 25.4, 0)
  expect(measurements.toolIconCount).toBe(4)
  expect(measurements.headingLinks.every(link =>
    link.color === link.headingColor && link.decoration === 'none',
  )).toBe(true)
  expect(measurements.printToolbarVisible).toBe(false)
  expect(measurements.documentMargins).toEqual(['0px', '0px', '0px'])
  expect(measurements.pageNavigationVisible).toBe(false)

  await mkdir(outputDirectory, { recursive: true })
  const pdfPath = join(outputDirectory, 'beredskapshandboken.pdf')
  await page.pdf({
    path: pdfPath,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  })
  execFileSync('pdftoppm', [
    '-png', '-r', '150', '-f', '1', '-l', '1', '-singlefile',
    pdfPath,
    join(outputDirectory, 'beredskapshandboken-metadatablad'),
  ])
  execFileSync('pdftoppm', [
    '-png', '-r', '150', '-f', '2', '-l', '2', '-singlefile',
    pdfPath,
    join(outputDirectory, 'nar-varkarna-startar'),
  ])

  const pdfInfo = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' })
  expect(pdfInfo).toMatch(/Pages:\s+2\b/)
  expect(pdfInfo).toMatch(/Page size:\s+594(?:\.\d+)? x 841(?:\.\d+)? pts \(A4\)/)
})

test('kategoriraderna länkar till första sidan utan att ändra konfigurationens URL-fragment', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1300 })
  await page.goto(referencePrintUrl)

  const metadataSheet = page.locator('.manual-metadata-sheet')
  const categoryLink = metadataSheet.locator('.manual-metadata-area').first()
  await expect(categoryLink).toHaveAttribute('href', /#manual-category-/)
  const groupTitle = metadataSheet.getByRole('heading', { name: 'Föräldraskap' })
  await expect(groupTitle).toBeVisible()
  expect(await groupTitle.evaluate(element => element.closest('a'))).toBeNull()
  const previewStyles = await categoryLink.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      columns: style.gridTemplateColumns,
      fontSize: style.fontSize,
      padding: style.padding,
      textDecoration: style.textDecorationLine,
      width: element.getBoundingClientRect().width,
      listWidth: element.closest('ul')!.getBoundingClientRect().width,
    }
  })
  expect(previewStyles.textDecoration).toBe('none')
  expect(previewStyles.width).toBeCloseTo(previewStyles.listWidth, 1)

  await page.emulateMedia({ media: 'print' })
  const printStyles = await categoryLink.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      columns: style.gridTemplateColumns,
      fontSize: style.fontSize,
      padding: style.padding,
      textDecoration: style.textDecorationLine,
    }
  })
  expect(printStyles).toEqual({
    background: previewStyles.background,
    columns: previewStyles.columns,
    fontSize: previewStyles.fontSize,
    padding: previewStyles.padding,
    textDecoration: previewStyles.textDecoration,
  })
  await page.emulateMedia({ media: 'screen' })

  const targetId = (await categoryLink.getAttribute('href'))!.slice(1)
  const targetPage = page.locator(`#${targetId}`)
  await expect(targetPage).toHaveCount(1)

  const originalFragment = new URL(page.url()).hash
  await categoryLink.click({ position: { x: 1, y: 1 } })

  await expect.poll(() => page.locator('.preview-viewport').evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  expect(new URL(page.url()).hash).toBe(originalFragment)
  await expect(targetPage).toBeVisible()
})

test('metadatabladet ryms på en A4-sida med samtliga 41 kategorier', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1300 })
  await page.goto(completePrintUrl)
  const categories = await readCategoryMetadata()
  expect(categories).toHaveLength(41)
  await expect(page.locator('.manual-sheet')).toHaveCount(42)
  await page.emulateMedia({ media: 'print' })
  await page.evaluate(() => document.fonts.ready)

  const metadataSheet = page.locator('.manual-metadata-sheet')
  const dimensions = await metadataSheet.evaluate(element => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    itemCount: element.querySelectorAll('.manual-metadata-areas li').length,
    categoryFontSize: Number.parseFloat(getComputedStyle(element.querySelector('.manual-metadata-area')!).fontSize),
    numberFontSize: Number.parseFloat(getComputedStyle(element.querySelector('.manual-metadata-area-number')!).fontSize),
    countFontSize: Number.parseFloat(getComputedStyle(element.querySelector('.manual-metadata-area-count')!).fontSize),
    categoryPaddingTop: Number.parseFloat(getComputedStyle(element.querySelector('.manual-metadata-area')!).paddingTop),
    footerGap: element.getBoundingClientRect().bottom
      - Number.parseFloat(getComputedStyle(element).paddingBottom)
      - element.querySelector<HTMLElement>('.manual-metadata-footer')!.getBoundingClientRect().bottom,
  }))
  expect(dimensions.itemCount).toBe(41)
  expect(await page.locator('.manual-metadata-area-count').count()).toBe(41)
  expect(dimensions.categoryFontSize).toBeGreaterThanOrEqual(10.3)
  expect(dimensions.numberFontSize).toBeGreaterThanOrEqual(10)
  expect(dimensions.countFontSize).toBeGreaterThanOrEqual(10)
  expect(dimensions.categoryPaddingTop).toBeGreaterThanOrEqual(2.2)
  expect(dimensions.scrollHeight).toBeLessThanOrEqual(dimensions.clientHeight + 1)
  expect(Math.abs(dimensions.footerGap)).toBeLessThan(1)
  await expect(page.locator('.manual-metadata-areas')).toHaveClass(/manual-metadata-areas--three-columns/)
  const areaGroups = metadataSheet.locator('.manual-metadata-area-group')
  await expect(areaGroups).toHaveCount(11)
  const firstGroupStyles = await areaGroups.first().evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      color: style.getPropertyValue('--area-group-color').trim(),
      background: style.backgroundColor,
      border: style.borderTopColor,
    }
  })
  expect(firstGroupStyles.color).toBeTruthy()
  expect(firstGroupStyles.background).not.toBe('rgb(255, 255, 255)')
  expect(firstGroupStyles.border).not.toBe('rgb(255, 255, 255)')
  const groupTitles = await areaGroups.locator('.manual-metadata-area-group-title').allTextContents()
  expect(groupTitles).toEqual([...groupTitles].sort((first, second) => first.localeCompare(second, 'sv-SE')))
  expect(await areaGroups.locator('.manual-metadata-area').count()).toBe(41)
  await expect(metadataSheet.locator('.manual-metadata-area-number').first()).toHaveText('01')
  await expect(metadataSheet.locator('.manual-metadata-area-number').last()).toHaveText('41')
  const renderedCategories = await metadataSheet.locator('.manual-metadata-area').evaluateAll(items => items.map(item => ({
    title: item.querySelector('.manual-metadata-area-title')!.textContent,
    color: item.style.getPropertyValue('--area-color'),
    textColor: item.style.getPropertyValue('--area-text-color'),
  })))
  expect(renderedCategories).toEqual(categories.map(category => ({
    title: category.title,
    color: category.color,
    textColor: getContrastingManualTextColor(category.color),
  })))
  const balancedColumns = await metadataSheet.locator('.manual-metadata-area-groups').evaluate((container) => {
    const columns = [...container.querySelectorAll<HTMLElement>('.manual-metadata-area-column')]
    const groups = [...container.querySelectorAll<HTMLElement>('.manual-metadata-area-group')]
    const gap = Number.parseFloat(getComputedStyle(columns[0]!).rowGap)
    const groupHeights = groups.map(group => group.getBoundingClientRect().height)
    let bestSpread = Number.POSITIVE_INFINITY

    for (let firstEnd = 1; firstEnd < groups.length - 1; firstEnd += 1) {
      for (let secondEnd = firstEnd + 1; secondEnd < groups.length; secondEnd += 1) {
        const heights = [
          groupHeights.slice(0, firstEnd).reduce((total, height) => total + height, 0) + (firstEnd - 1) * gap,
          groupHeights.slice(firstEnd, secondEnd).reduce((total, height) => total + height, 0) + (secondEnd - firstEnd - 1) * gap,
          groupHeights.slice(secondEnd).reduce((total, height) => total + height, 0) + (groups.length - secondEnd - 1) * gap,
        ]
        bestSpread = Math.min(bestSpread, Math.max(...heights) - Math.min(...heights))
      }
    }

    return {
      columnCount: columns.length,
      heights: columns.map(column => column.getBoundingClientRect().height),
      bestSpread,
    }
  })
  expect(balancedColumns.columnCount).toBe(3)
  expect(Math.max(...balancedColumns.heights) - Math.min(...balancedColumns.heights)).toBeCloseTo(balancedColumns.bestSpread, 1)

  await mkdir(outputDirectory, { recursive: true })
  const pdfPath = join(outputDirectory, 'beredskapshandboken-41-kategorier.pdf')
  await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true })
  const pdfInfo = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' })
  expect(pdfInfo).toMatch(/Pages:\s+42\b/)
  expect(pdfInfo).toMatch(/Page size:\s+594(?:\.\d+)? x 841(?:\.\d+)? pts \(A4\)/)
  execFileSync('pdftoppm', ['-png', '-r', '150', '-f', '1', '-l', '1', '-singlefile', pdfPath, join(outputDirectory, 'beredskapshandboken-41-kategorier')])
  await expect(page.locator('.manual-metadata-practice li')).toHaveCount(3)
})

test('sammanfattningskorten håller raderna i linje utan kommun eller hushåll', async ({ page }) => {
  const configuration: HandbookConfiguration = {
    version: 1,
    household: null,
    areaIds: ['graviditet'],
  }
  await page.goto(`/print#${serializeConfiguration(configuration)}`)

  const summary = page.locator('.manual-metadata-summary-item')
  await expect(summary).toHaveCount(4)
  await expect(summary.nth(0).locator('strong')).toHaveText('Inte angiven')
  await expect(summary.nth(1).locator('strong')).toHaveText('Inte angivet')
  const rowTops = await summary.evaluateAll(items => items.map(item => [
    item.querySelector('.manual-metadata-summary-label')!.getBoundingClientRect().top,
    item.querySelector('strong')!.getBoundingClientRect().top,
    item.querySelector('.manual-metadata-summary-detail')!.getBoundingClientRect().top,
  ]))
  for (let rowIndex = 0; rowIndex < 3; rowIndex += 1) {
    const tops = rowTops.map(rows => rows[rowIndex]!)
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1)
  }
})

test('fristående H1 får automatisk kategoriövertitel och stil på den omedelbara undertiteln', async ({ page }) => {
  await page.goto(referencePrintUrl)

  const headingStyles = await page.evaluate(() => {
    const sheet = document.createElement('article')
    sheet.className = 'manual-sheet'
    sheet.style.setProperty('--manual-category-title', '"Hemberedskap"')
    sheet.innerHTML = '<div data-content-id="manualPages/hemberedskap/stormkok.md"><h1>Stormkök</h1><p>Säker användning, rengöring och underhåll av stormkök.</p><h2>Förberedelser</h2><p>Vanlig brödtext.</p></div>'
    document.body.append(sheet)

    const heading = sheet.querySelector('h1')!
    const subtitle = heading.nextElementSibling as HTMLElement
    const regularParagraph = sheet.querySelector('h2 + p')!

    return {
      eyebrow: getComputedStyle(heading, '::before').content,
      subtitleColor: getComputedStyle(subtitle).color,
      subtitleSize: getComputedStyle(subtitle).fontSize,
      regularColor: getComputedStyle(regularParagraph).color,
    }
  })

  expect(headingStyles.eyebrow).toBe('"Hemberedskap"')
  expect(headingStyles.subtitleColor).toBe('rgb(95, 110, 119)')
  expect(headingStyles.subtitleSize).toBe('13.3333px')
  expect(headingStyles.regularColor).toBe('rgb(33, 55, 70)')
})

test('hålmarkeringar kan slås av och har säkerhetszon endast i förhandsvisningen', async ({ page }) => {
  await page.goto(referencePrintUrl)
  await page.evaluate(() => document.fonts.ready)

  const toggle = page.locator('.hole-toggle input')
  await expect(toggle).toBeChecked()
  const markers = page.locator('.manual-hole-markers')
  await expect(markers).toHaveCount(2)
  await expect(markers.first().locator('.manual-hole-marker')).toHaveCount(4)

  const holeGeometry = await markers.first().evaluate((container) => {
    const sheet = container.closest<HTMLElement>('.manual-sheet')!
    const pxPerMm = 96 / 25.4
    const markers = [...container.querySelectorAll<HTMLElement>('.manual-hole-marker')]
    const firstMarker = markers[0]
    const containerStyle = getComputedStyle(container)

    return {
      centerX: markers.map(marker => Number.parseFloat(getComputedStyle(marker).left) / pxPerMm),
      centerY: markers.map(marker => Number.parseFloat(getComputedStyle(marker).top) / pxPerMm),
      holeDiameter: Number.parseFloat(getComputedStyle(firstMarker, '::after').width) / pxPerMm,
      safetyDiameter: Number.parseFloat(getComputedStyle(firstMarker, '::before').width) / pxPerMm,
      position: containerStyle.position,
      zIndex: Number(containerStyle.zIndex),
      pointerEvents: containerStyle.pointerEvents,
    }
  })
  expect(holeGeometry.centerX.every(value => Math.abs(value - 10.5) < 0.1)).toBe(true)
  expect(holeGeometry.centerY.every((value, index) =>
    Math.abs(value - [92.5, 113.5, 183.5, 204.5][index]) < 0.1,
  )).toBe(true)
  expect(holeGeometry.holeDiameter).toBeCloseTo(6, 0)
  expect(holeGeometry.safetyDiameter).toBeCloseTo(10, 0)
  expect(holeGeometry.position).toBe('absolute')
  expect(holeGeometry.zIndex).toBeGreaterThanOrEqual(10)
  expect(holeGeometry.pointerEvents).toBe('none')

  const contentSheet = page.locator('.manual-sheet[aria-label="När värkarna startar"]')
  const holeCollisions = await contentSheet.evaluate((sheet) => {
    const sheetRect = sheet.getBoundingClientRect()
    const pxPerMm = sheetRect.width / 210
    const radius = 5 * pxPerMm
    const holes = [...sheet.querySelectorAll<HTMLElement>('.manual-hole-marker')].map((marker) => {
      const markerRect = marker.getBoundingClientRect()
      return {
        x: markerRect.left,
        y: markerRect.top,
      }
    })
    const collisions: string[] = []
    const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()

    while (node) {
      if (node.textContent?.trim()) {
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const rect of range.getClientRects()) {
          for (const hole of holes) {
            const nearestX = Math.max(rect.left, Math.min(hole.x, rect.right))
            const nearestY = Math.max(rect.top, Math.min(hole.y, rect.bottom))
            if (Math.hypot(nearestX - hole.x, nearestY - hole.y) < radius) {
              collisions.push(node.textContent.trim().replace(/\s+/g, ' ').slice(0, 60))
              break
            }
          }
        }
      }
      node = walker.nextNode()
    }

    for (const checkbox of sheet.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      const rect = checkbox.getBoundingClientRect()
      for (const hole of holes) {
        const nearestX = Math.max(rect.left, Math.min(hole.x, rect.right))
        const nearestY = Math.max(rect.top, Math.min(hole.y, rect.bottom))
        if (Math.hypot(nearestX - hole.x, nearestY - hole.y) < radius) {
          collisions.push('checkbox')
        }
      }
    }

    return [...new Set(collisions)]
  })
  expect(holeCollisions).toEqual([])

  await page.setViewportSize({ width: 375, height: 812 })
  const mobilePreview = await contentSheet.evaluate((sheet) => {
    const sheetRect = sheet.getBoundingClientRect()
    const markerRects = [...sheet.querySelectorAll<HTMLElement>('.manual-hole-marker')]
      .map(marker => marker.getBoundingClientRect())

    return {
      aspectRatio: sheetRect.width / sheetRect.height,
      holeCenters: markerRects.map(rect => ({
        x: (rect.left - sheetRect.left) / sheetRect.width * 210,
        y: (rect.top - sheetRect.top) / sheetRect.height * 297,
      })),
      columnTemplate: getComputedStyle(sheet.querySelector('.manual-columns')!).gridTemplateColumns,
      safetyZoneDisplay: getComputedStyle(
        sheet.querySelector('.manual-hole-marker')!,
        '::before',
      ).display,
    }
  })
  expect(mobilePreview.aspectRatio).toBeCloseTo(210 / 297, 2)
  expect(mobilePreview.holeCenters.every((center, index) =>
    Math.abs(center.x - 10.5) < 0.1
    && Math.abs(center.y - [92.5, 113.5, 183.5, 204.5][index]) < 0.1,
  )).toBe(true)
  const columnWidths = mobilePreview.columnTemplate.split(' ').map(Number.parseFloat)
  expect(columnWidths).toHaveLength(2)
  expect(columnWidths[0] / columnWidths[1]).toBeCloseTo(1.5, 1)
  expect(mobilePreview.safetyZoneDisplay).not.toBe('none')
  await page.setViewportSize({ width: 1200, height: 1300 })
  await expect.poll(() => contentSheet.evaluate(sheet => sheet.getBoundingClientRect().width))
    .toBeGreaterThan(700)

  const layoutWithMarkers = await contentSheet.evaluate((sheet) => {
    const sheetRect = sheet.getBoundingClientRect()
    const flowChildren = [...sheet.children]
      .filter(child => !child.classList.contains('manual-hole-markers'))
      .map((child) => {
        const rect = child.getBoundingClientRect()
        return [rect.left, rect.top, rect.width, rect.height]
      })

    return [sheetRect.left, sheetRect.top, sheetRect.width, sheetRect.height, ...flowChildren.flat()]
  })

  await toggle.uncheck()
  await expect(markers).toHaveCount(0)
  const layoutWithoutMarkers = await contentSheet.evaluate((sheet) => {
    const sheetRect = sheet.getBoundingClientRect()
    const flowChildren = [...sheet.children]
      .filter(child => !child.classList.contains('manual-hole-markers'))
      .map((child) => {
        const rect = child.getBoundingClientRect()
        return [rect.left, rect.top, rect.width, rect.height]
      })

    return [sheetRect.left, sheetRect.top, sheetRect.width, sheetRect.height, ...flowChildren.flat()]
  })
  expect(layoutWithoutMarkers).toEqual(layoutWithMarkers)

  await toggle.check()
  await expect(markers).toHaveCount(2)

  await page.emulateMedia({ media: 'print' })
  const markerStyles = await markers.locator('.manual-hole-marker').first().evaluate((marker) => ({
    containerDisplay: getComputedStyle(marker.closest('.manual-hole-markers')!).display,
    markerBounds: marker.getBoundingClientRect().toJSON(),
  }))
  expect(markerStyles.containerDisplay).toBe('none')
  expect(markerStyles.markerBounds.width).toBe(0)
  expect(markerStyles.markerBounds.height).toBe(0)
  await expect(toggle).toBeChecked()
  await mkdir(testOutputDirectory, { recursive: true })
  const holesOnPdf = join(testOutputDirectory, 'holes-on-check.pdf')
  await page.pdf({
    path: holesOnPdf,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  })
  const holesOnInfo = execFileSync('pdfinfo', [holesOnPdf], { encoding: 'utf8' })
  expect(holesOnInfo).toMatch(/Pages:\s+2\b/)
  expect(holesOnInfo).toMatch(/Page size:\s+594(?:\.\d+)? x 841(?:\.\d+)? pts \(A4\)/)

  await page.emulateMedia({ media: 'screen' })
  await expect(toggle).toBeChecked()
  await expect(markers).toHaveCount(2)
  await toggle.uncheck()
  await expect(markers).toHaveCount(0)
  await page.emulateMedia({ media: 'print' })
  await expect(toggle).not.toBeChecked()
  const holesOffPdf = join(testOutputDirectory, 'holes-off-check.pdf')
  await page.pdf({
    path: holesOffPdf,
    format: 'A4',
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  })
  const holesOffInfo = execFileSync('pdfinfo', [holesOffPdf], { encoding: 'utf8' })
  expect(holesOffInfo).toMatch(/Pages:\s+2\b/)
  expect(holesOffInfo).toMatch(/Page size:\s+594(?:\.\d+)? x 841(?:\.\d+)? pts \(A4\)/)

  await page.emulateMedia({ media: 'screen' })
  await toggle.check()
  await expect(markers).toHaveCount(2)
})

test('ett eller flera valda dokument ger en fysisk A4-sida per dokument utan extrasidor', async ({ page }) => {
  await page.goto(referencePrintUrl)
  await page.evaluate(() => {
    const developmentWidget = document.createElement('devframes-onboard')
    developmentWidget.style.lineHeight = '24px'
    developmentWidget.textContent = 'Devframes overlay'
    document.body.append(developmentWidget)
  })

  const screenDimensions = await page.locator('devframes-onboard').evaluate((widget) => ({
    documentHeight: document.documentElement.scrollHeight,
    viewportHeight: document.documentElement.clientHeight,
    widgetPosition: getComputedStyle(widget).position,
  }))
  expect(screenDimensions.documentHeight).toBeLessThanOrEqual(screenDimensions.viewportHeight)
  expect(screenDimensions.widgetPosition).toBe('fixed')

  await page.emulateMedia({ media: 'print' })
  await expect.poll(() => page.locator('devframes-onboard').evaluate(widget => getComputedStyle(widget).display))
    .toBe('none')
  await mkdir(testOutputDirectory, { recursive: true })

  const sheets = page.locator('.manual-sheet')
  await expect(sheets).toHaveCount(2)
  const singlePdfPath = join(testOutputDirectory, 'single-page-check.pdf')
  await page.pdf({
    path: singlePdfPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
  })
  const singleInfo = execFileSync('pdfinfo', [singlePdfPath], { encoding: 'utf8' })
  const singleText = execFileSync('pdftotext', [singlePdfPath, '-'], { encoding: 'utf8' })
  expect(singleInfo).toMatch(/Pages:\s+2\b/)
  expect(singleInfo).toMatch(/Page size:\s+\d+(?:\.\d+)? x \d+(?:\.\d+)? pts \(A4\)/)
  expect(singleText.split('\f').filter(text => text.includes('När värkarna startar'))).toHaveLength(1)

  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => {
    const stack = document.querySelector('.preview-stack')!
    const original = stack.querySelector('.manual-sheet:not(.manual-metadata-sheet)')!.parentElement!
    stack.append(original.cloneNode(true))
  })
  await page.emulateMedia({ media: 'print' })
  await expect(sheets).toHaveCount(3)

  const twoPagePdfPath = join(testOutputDirectory, 'two-pages-check.pdf')
  await page.pdf({
    path: twoPagePdfPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
  })
  const twoPageInfo = execFileSync('pdfinfo', [twoPagePdfPath], { encoding: 'utf8' })
  const twoPageText = execFileSync('pdftotext', [twoPagePdfPath, '-'], { encoding: 'utf8' })
  expect(twoPageInfo).toMatch(/Pages:\s+3\b/)
  expect(twoPageText.split('\f').filter(text => text.includes('När värkarna startar'))).toHaveLength(2)

  await page.evaluate(() => {
    const stack = document.querySelector('.preview-stack')!
    const original = stack.querySelector('.manual-sheet:not(.manual-metadata-sheet)')!.parentElement!
    stack.append(original.cloneNode(true))
  })
  await expect(sheets).toHaveCount(4)

  const multiPdfPath = join(testOutputDirectory, 'multiple-pages-check.pdf')
  await page.pdf({
    path: multiPdfPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
  })
  const multiInfo = execFileSync('pdfinfo', [multiPdfPath], { encoding: 'utf8' })
  const multiText = execFileSync('pdftotext', [multiPdfPath, '-'], { encoding: 'utf8' })
  expect(multiInfo).toMatch(/Pages:\s+4\b/)
  expect(multiText.split('\f').filter(text => text.includes('När värkarna startar'))).toHaveLength(3)
})

test('enskild A4-förhandsvisning ryms och räknas om vid viewportändringar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(`/print#${serializeConfiguration({ version: 1, household: null, areaIds: [] })}`)
  await page.evaluate(() => document.fonts.ready)

  const measurePreview = () => page.locator('.preview-viewport').evaluate((viewport) => {
    const sheet = viewport.querySelector<HTMLElement>('.manual-sheet')!
    const frame = sheet.parentElement!
    const viewportRect = viewport.getBoundingClientRect()
    const sheetRect = sheet.getBoundingClientRect()
    const viewportStyle = getComputedStyle(viewport)
    const paddingLeft = Number.parseFloat(viewportStyle.paddingLeft)
    const paddingRight = Number.parseFloat(viewportStyle.paddingRight)
    const paddingTop = Number.parseFloat(viewportStyle.paddingTop)
    const paddingBottom = Number.parseFloat(viewportStyle.paddingBottom)
    const availableWidth = viewportRect.width - paddingLeft - paddingRight
    const availableHeight = viewportRect.height - paddingTop - paddingBottom
    const pageWidth = 210 * 96 / 25.4
    const pageHeight = 297 * 96 / 25.4

    return {
      scale: sheetRect.width / pageWidth,
      expectedScale: Math.min(availableWidth / pageWidth, availableHeight / pageHeight, 1),
      sheetWidth: sheetRect.width,
      sheetHeight: sheetRect.height,
      frameWidth: frame.getBoundingClientRect().width,
      frameHeight: frame.getBoundingClientRect().height,
      aspectRatio: sheetRect.width / sheetRect.height,
      fits: sheetRect.left >= viewportRect.left + paddingLeft - 1
        && sheetRect.right <= viewportRect.right - paddingRight + 1
        && sheetRect.top >= viewportRect.top + paddingTop - 1
        && sheetRect.bottom <= viewportRect.bottom - paddingBottom + 1,
      hasPreviewScrollbars: viewport.scrollWidth > viewport.clientWidth + 1
        || viewport.scrollHeight > viewport.clientHeight + 1,
      pageScrollHeight: document.documentElement.scrollHeight,
      viewportHeight: innerHeight,
      pageScrollWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
    }
  })

  let measurements = await measurePreview()
  expect(measurements.scale).toBeCloseTo(measurements.expectedScale, 2)
  expect(measurements.aspectRatio).toBeCloseTo(210 / 297, 2)
  expect(measurements.fits).toBe(true)
  expect(measurements.hasPreviewScrollbars).toBe(false)
  expect(measurements.pageScrollHeight).toBeLessThanOrEqual(measurements.viewportHeight + 1)
  expect(measurements.pageScrollWidth).toBeLessThanOrEqual(measurements.viewportWidth + 1)
  expect(measurements.frameWidth).toBeCloseTo(measurements.sheetWidth, 0)
  expect(measurements.frameHeight).toBeCloseTo(measurements.sheetHeight, 0)
  expect(await page.locator('.manual-sheet').evaluate(element => getComputedStyle(element).transform)).toBe('none')
  expect(await page.locator('.manual-sheet').evaluate(element => Number.parseFloat(getComputedStyle(element).zoom)))
    .toBeCloseTo(measurements.scale, 2)

  await page.setViewportSize({ width: 375, height: 812 })
  await expect.poll(async () => (await measurePreview()).scale).toBeLessThan(measurements.scale)
  measurements = await measurePreview()
  expect(measurements.scale).toBeCloseTo(measurements.expectedScale, 2)
  expect(measurements.fits).toBe(true)
  expect(measurements.hasPreviewScrollbars).toBe(false)

  await page.setViewportSize({ width: 1200, height: 600 })
  await expect.poll(async () => (await measurePreview()).scale).not.toBe(measurements.scale)
  measurements = await measurePreview()
  expect(measurements.scale).toBeCloseTo(measurements.expectedScale, 2)
  expect(measurements.fits).toBe(true)
  expect(measurements.hasPreviewScrollbars).toBe(false)
  expect(measurements.pageScrollHeight).toBeLessThanOrEqual(measurements.viewportHeight + 1)
  expect(measurements.pageScrollWidth).toBeLessThanOrEqual(measurements.viewportWidth + 1)
})

test('flera ark kan scrollas i förhandsvisningen utan att hela sidan blir större', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(referencePrintUrl)

  const viewport = page.locator('.preview-viewport')
  await page.waitForLoadState('networkidle')
  await expect(viewport).toHaveClass(/preview-viewport--multiple/)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.evaluate(() => {
    const viewport = document.querySelector<HTMLElement>('.preview-viewport')!
    const stack = document.querySelector<HTMLElement>('.preview-stack')!
    const original = stack.querySelector<HTMLElement>('.manual-sheet:not(.manual-metadata-sheet)')!.parentElement!
    const pageWidth = 210 * 96 / 25.4
    const pageHeight = 297 * 96 / 25.4

    viewport.classList.remove('preview-viewport--single')
    viewport.classList.add('preview-viewport--multiple')

    for (let index = 0; index < 2; index++) {
      stack.append(original.cloneNode(true))
    }

    for (const frame of stack.querySelectorAll<HTMLElement>('.manual-sheet-frame')) {
      frame.style.width = `${pageWidth}px`
      frame.style.height = `${pageHeight}px`
      frame.style.setProperty('--preview-scale', '1')
    }
  })

  const dimensions = await viewport.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
    pageScrollHeight: document.documentElement.scrollHeight,
    pageClientHeight: document.documentElement.clientHeight,
    stackRect: element.querySelector('.preview-stack')?.getBoundingClientRect().toJSON(),
    frames: [...element.querySelectorAll<HTMLElement>('.manual-sheet-frame')].map((frame) => ({
      rect: frame.getBoundingClientRect().toJSON(),
      height: getComputedStyle(frame).height,
      sheetRect: frame.querySelector('.manual-sheet')?.getBoundingClientRect().toJSON(),
      zoom: getComputedStyle(frame.querySelector('.manual-sheet')!).zoom,
    })),
  }))
  expect(dimensions.scrollHeight, JSON.stringify(dimensions)).toBeGreaterThan(dimensions.clientHeight)
  expect(dimensions.pageScrollHeight).toBeLessThanOrEqual(dimensions.pageClientHeight)

  await viewport.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect.poll(() => viewport.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
})