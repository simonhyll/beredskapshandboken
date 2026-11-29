import { execFileSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { sortManualPagesByCategoryAndTitle } from '../app/utils/manualOrdering'

const outputDirectory = join(process.cwd(), 'artifacts', 'print')
const testOutputDirectory = join(process.cwd(), 'test-results')

test('dokument grupperas efter kategorins svenska namn och sorteras efter titel inom gruppen', () => {
  const categories = [
    { stem: 'overlevnad/.navigation', meta: { title: 'Överlevnad' } },
    { stem: 'brandsakerhet/.navigation', meta: { title: 'Brandsäkerhet' } },
    { stem: 'hemberedskap/.navigation', meta: { title: 'Hemberedskap' } },
  ]
  const pages = [
    { path: '/hemberedskap/vatten', title: 'Vatten' },
    { path: '/brandsakerhet/slackare', title: 'Brandsläckare' },
    { path: '/hemberedskap/plan', title: 'Plan' },
    { path: '/overlevnad/orientering', title: 'Orientering' },
  ]

  const sorted = sortManualPagesByCategoryAndTitle(pages, categories, page => page.title)

  expect(sorted.map(page => page.path)).toEqual([
    '/brandsakerhet/slackare',
    '/hemberedskap/plan',
    '/hemberedskap/vatten',
    '/overlevnad/orientering',
  ])
})

test('kategorier hämtas från navigation och sorteras enligt svenska alfabetet', async ({ page }) => {
  await page.goto('/')

  const options = page.locator('.area-option')
  await expect(options).toHaveCount(43)
  await expect(options.first().locator('input')).toBeChecked()
  await expect(options.nth(1).locator('input')).toBeDisabled()
  await expect(page.locator('.selection-footer p'))
    .toHaveText(/^42 områden valda · [1-9]\d* sidor\s*$/)
  await expect(page.getByText('Psykisk hälsa', { exact: true })).toBeVisible()

  const titles = await options.locator('.option-title').allTextContents()
  const categories = titles.slice(1)
  expect(categories).toEqual([...categories].sort((first, second) => first.localeCompare(second, 'sv-SE')))

  await options.first().locator('input').uncheck()
  const pregnancy = options.filter({ hasText: 'Graviditet och förlossning' })
  await expect(pregnancy.locator('input')).toBeEnabled()
  await pregnancy.locator('input').check()
  await expect(page.getByText('1 områden valda · 1 sidor')).toBeVisible()
  await page.getByRole('button', { name: 'Skapa handbok' }).last().click()
  await expect(page).toHaveURL(/\/print\?area=graviditet-och-forlossning/)
})

test('referensbladet renderas som standard-Markdown på en A4-sida', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1300 })
  const response = await page.goto('/print?area=graviditet-och-forlossning')

  expect(response?.status()).toBe(200)
  const sheet = page.locator('.manual-sheet')
  await expect(sheet).toHaveCount(1)
  await expect(sheet).toHaveAttribute('aria-label', 'När värkarna startar')
  await expect(sheet.locator('.manual-header')).toHaveCount(1)
  await expect(sheet.locator('.manual-write-in')).toHaveCount(1)
  await expect(sheet.getByRole('heading', { level: 1, name: 'När värkarna startar' })).toBeVisible()
  await expect(sheet.locator('.manual-header__main > h1 + p'))
    .toHaveText('Kontakt med förlossningen, hantering av värkar och förberedelser inför avfärd.')
  await expect.poll(() => sheet.locator('h1').evaluate(element => getComputedStyle(element, '::before').content))
    .toBe('"Graviditet och förlossning"')
  await expect(sheet.getByText('Graviditetsvecka', { exact: true })).toBeVisible()
  await expect(sheet.getByText('Mät värkarna – starta ELSA Birth App.')).toBeVisible()
  await expect(sheet.getByText('Ring även vid behov eller oro.', { exact: true })).toBeVisible()
  await expect(sheet.getByText('Före 37+0: ring direkt vid tecken på förlossningsstart.')).toBeVisible()
  await expect(sheet.getByText('Följ vårdpersonalens råd. Fördröj aldrig vård för att packa.')).toBeVisible()
  await expect(sheet.locator('.manual-contacts')).toHaveCount(2)
  await expect(sheet.locator('.manual-contacts tbody tr')).toHaveCount(5)
  await expect(sheet.locator('li input[type="checkbox"]')).toHaveCount(19)
  await expect(sheet.locator('ol > li')).toHaveCount(4)

  await page.emulateMedia({ media: 'print' })
  await page.evaluate(() => document.fonts.ready)

  const measurements = await sheet.evaluate((element) => {
    const sheetRect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    const pxFromMm = (value: number) => value * 96 / 25.4
    const mmFromPx = (value: string) => Number.parseFloat(value) * 25.4 / 96
    const checkbox = element.querySelector<HTMLInputElement>('li input[type="checkbox"]')
    const firstItem = checkbox?.closest('li')
    const firstText = firstItem
      ? document.createTreeWalker(firstItem, NodeFilter.SHOW_TEXT).nextNode()
      : null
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
  expect(measurements.verticalOverflow).toBe(false)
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
  expect(measurements.listNumbers.every(item =>
    item.counterIncrement === 'manual-step 1' && item.content === 'counter(manual-step)',
  )).toBe(true)
  expect(measurements.listNumbers.every(item =>
    item.display === 'grid'
    && item.placeItems === 'center'
    && Math.abs(item.width - 6 * 96 / 25.4) < 1
    && Math.abs(item.height - 6 * 96 / 25.4) < 1,
  )).toBe(true)
  expect(measurements.primaryNumberSize).toBeGreaterThanOrEqual(24)
  expect(measurements.emergencyNumberSize).toBeGreaterThanOrEqual(18)
  expect(measurements.emergencyNumberColor).toBe('rgb(165, 46, 42)')
  expect(measurements.headingLinks.every(link =>
    link.color === link.headingColor && link.decoration === 'none',
  )).toBe(true)
  expect(measurements.printToolbarVisible).toBe(false)
  expect(measurements.documentMargins).toEqual(['0px', '0px', '0px'])
  expect(measurements.pageNavigationVisible).toBe(false)

  await mkdir(outputDirectory, { recursive: true })
  const pdfPath = join(outputDirectory, 'nar-varkarna-startar.pdf')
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
    join(outputDirectory, 'nar-varkarna-startar'),
  ])

  const pdfInfo = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' })
  expect(pdfInfo).toMatch(/Pages:\s+1\b/)
  expect(pdfInfo).toMatch(/Page size:\s+594(?:\.\d+)? x 841(?:\.\d+)? pts \(A4\)/)
})

test('fristående H1 får automatisk kategoriövertitel och stil på den omedelbara undertiteln', async ({ page }) => {
  await page.goto('/print?area=graviditet-och-forlossning')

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
  await page.goto('/print?area=graviditet-och-forlossning')
  await page.evaluate(() => document.fonts.ready)

  const toggle = page.locator('.hole-toggle input')
  await expect(toggle).toBeChecked()
  const markers = page.locator('.manual-hole-markers')
  await expect(markers).toHaveCount(1)
  await expect(markers.locator('.manual-hole-marker')).toHaveCount(4)

  const holeGeometry = await markers.evaluate((container) => {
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

  const holeCollisions = await page.locator('.manual-sheet').evaluate((sheet) => {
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
  const mobilePreview = await page.locator('.manual-sheet').evaluate((sheet) => {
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

  const layoutWithMarkers = await page.locator('.manual-sheet').evaluate((sheet) => {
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
  const layoutWithoutMarkers = await page.locator('.manual-sheet').evaluate((sheet) => {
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
  await expect(markers).toHaveCount(1)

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
  expect(holesOnInfo).toMatch(/Pages:\s+1\b/)
  expect(holesOnInfo).toMatch(/Page size:\s+594(?:\.\d+)? x 841(?:\.\d+)? pts \(A4\)/)

  await page.emulateMedia({ media: 'screen' })
  await expect(toggle).toBeChecked()
  await expect(markers).toHaveCount(1)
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
  expect(holesOffInfo).toMatch(/Pages:\s+1\b/)
  expect(holesOffInfo).toMatch(/Page size:\s+594(?:\.\d+)? x 841(?:\.\d+)? pts \(A4\)/)

  await page.emulateMedia({ media: 'screen' })
  await toggle.check()
  await expect(markers).toHaveCount(1)
})

test('ett eller flera valda dokument ger en fysisk A4-sida per dokument utan extrasidor', async ({ page }) => {
  await page.goto('/print?area=graviditet-och-forlossning')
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
  await expect(sheets).toHaveCount(1)
  const singlePdfPath = join(testOutputDirectory, 'single-page-check.pdf')
  await page.pdf({
    path: singlePdfPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
  })
  const singleInfo = execFileSync('pdfinfo', [singlePdfPath], { encoding: 'utf8' })
  const singleText = execFileSync('pdftotext', [singlePdfPath, '-'], { encoding: 'utf8' })
  expect(singleInfo).toMatch(/Pages:\s+1\b/)
  expect(singleInfo).toMatch(/Page size:\s+\d+(?:\.\d+)? x \d+(?:\.\d+)? pts \(A4\)/)
  expect(singleText.split('\f').filter(text => text.includes('När värkarna startar'))).toHaveLength(1)

  await page.emulateMedia({ media: 'screen' })
  await page.evaluate(() => {
    const stack = document.querySelector('.preview-stack')!
    const original = stack.querySelector('.manual-sheet-frame')!
    stack.append(original.cloneNode(true))
  })
  await page.emulateMedia({ media: 'print' })
  await expect(sheets).toHaveCount(2)

  const twoPagePdfPath = join(testOutputDirectory, 'two-pages-check.pdf')
  await page.pdf({
    path: twoPagePdfPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
  })
  const twoPageInfo = execFileSync('pdfinfo', [twoPagePdfPath], { encoding: 'utf8' })
  const twoPageText = execFileSync('pdftotext', [twoPagePdfPath, '-'], { encoding: 'utf8' })
  expect(twoPageInfo).toMatch(/Pages:\s+2\b/)
  expect(twoPageText.split('\f').filter(text => text.includes('När värkarna startar'))).toHaveLength(2)

  await page.evaluate(() => {
    const stack = document.querySelector('.preview-stack')!
    const original = stack.querySelector('.manual-sheet-frame')!
    stack.append(original.cloneNode(true))
  })
  await expect(sheets).toHaveCount(3)

  const multiPdfPath = join(testOutputDirectory, 'multiple-pages-check.pdf')
  await page.pdf({
    path: multiPdfPath,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
  })
  const multiInfo = execFileSync('pdfinfo', [multiPdfPath], { encoding: 'utf8' })
  const multiText = execFileSync('pdftotext', [multiPdfPath, '-'], { encoding: 'utf8' })
  expect(multiInfo).toMatch(/Pages:\s+3\b/)
  expect(multiText.split('\f').filter(text => text.includes('När värkarna startar'))).toHaveLength(3)
})

test('enskild A4-förhandsvisning ryms och räknas om vid viewportändringar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/print?area=graviditet-och-forlossning')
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
  await page.goto('/print?area=graviditet-och-forlossning')

  const viewport = page.locator('.preview-viewport')
  await page.waitForLoadState('networkidle')
  await expect(viewport).toHaveClass(/preview-viewport--single/)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.evaluate(() => {
    const viewport = document.querySelector<HTMLElement>('.preview-viewport')!
    const stack = document.querySelector<HTMLElement>('.preview-stack')!
    const original = stack.querySelector<HTMLElement>('.manual-sheet-frame')!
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