import LZString from 'lz-string'
import jsQR from 'jsqr'
import { expect, test } from '@playwright/test'
import { municipalities, municipalityById } from '../app/data/municipalities'
import type { HandbookConfiguration, HouseholdMember } from '../app/types/handbook'
import { inheritDocumentData, resolveDocumentValue } from '../app/utils/documentData'
import { filterManualPagesByRelevance, isHouseholdRelevanceFilteringActive } from '../app/utils/documentRelevance'
import { deriveHouseholdSummary } from '../app/utils/household'
import { deserializeConfiguration, serializeConfiguration } from '../app/utils/handbookConfiguration'

const availableAreas = new Set([
  'graviditet',
  'hemberedskap',
  'brandsakerhet',
])
const availableMunicipalities = new Set(municipalityById.keys())

test('SCB-datakällan innehåller 290 kommuner med unika koder och länskoppling', () => {
  expect(municipalities).toHaveLength(290)
  expect(new Set(municipalities.map(municipality => municipality.id)).size).toBe(290)
  expect(municipalities.every(municipality => municipality.name && municipality.regionId && municipality.regionName))
    .toBe(true)
  expect(municipalityById.get('0580')).toMatchObject({
    name: 'Linköping',
    regionId: '05',
    regionName: 'Östergötlands län',
  })

  const sortedNames = [...municipalities]
    .map(municipality => municipality.name)
    .sort((first, second) => first.localeCompare(second, 'sv-SE'))
  expect(new Set(sortedNames).size).toBe(290)
})

test('konfigurationen kodas kompakt och återskapar kommun, individer och områden exakt', () => {
  const configuration: HandbookConfiguration = {
    version: 1,
    municipalityId: '0580',
    household: [
      { id: 'adult0001', type: 'person', age: 42, gender: 'female' },
      { id: 'child001', type: 'person', age: 8 },
      { id: 'infant001', type: 'person', age: 0 },
      { id: 'pet00001', type: 'pet', species: 'Hund' },
      { id: 'farm0001', type: 'livestock', species: 'Nötkreatur' },
    ],
    relevanceFiltering: false,
    areaIds: ['brandsakerhet', 'graviditet', 'hemberedskap'],
    documentIds: ['foraldraskap/graviditet/1_nar-varkarna-startar'],
    contentOptions: { waterDays: 3 },
  }
  const fragment = serializeConfiguration(configuration)
  const restored = deserializeConfiguration(fragment, availableAreas, availableMunicipalities)

  expect(fragment.length).toBeLessThan(700)
  expect(restored.valid).toBe(true)
  expect(restored.configuration).toEqual(configuration)

  const enabledFilter = deserializeConfiguration(serializeConfiguration({
    version: 1,
    household: [{ id: 'pet00001', type: 'pet', species: 'Katt' }],
    relevanceFiltering: true,
    areaIds: ['hemberedskap'],
  }))
  expect(enabledFilter.configuration.relevanceFiltering).toBe(true)

  const unspecified = deserializeConfiguration(serializeConfiguration({
    version: 1,
    household: null,
    areaIds: null,
  }))
  const explicitlyEmpty = deserializeConfiguration(serializeConfiguration({
    version: 1,
    household: [],
    areaIds: [],
  }))
  expect(unspecified.configuration.household).toBeNull()
  expect(explicitlyEmpty.configuration.household).toBeNull()
  expect(explicitlyEmpty.configuration.areaIds).toEqual([])
})

test('ogiltiga och okända URL-värden normaliseras utan att tappa giltiga urval', () => {
  const payload = {
    v: 1,
    m: '9999',
    h: [
      ['unknown', 'bad-id'],
      ['p', 'member01', -1, 'x'],
    ],
    r: 'not-a-boolean',
    a: ['hemberedskap', 'finns-inte', '../invalid'],
    ignored: 'unexpected',
  }
  const fragment = `v1=${LZString.compressToEncodedURIComponent(JSON.stringify(payload))}`
  const result = deserializeConfiguration(fragment, availableAreas, availableMunicipalities)

  expect(result.valid).toBe(true)
  expect(result.configuration.municipalityId).toBeUndefined()
  expect(result.configuration.household).toEqual([{ id: 'member01', type: 'person' }])
  expect(result.configuration.relevanceFiltering).toBeUndefined()
  expect(result.configuration.areaIds).toEqual(['hemberedskap'])
  expect(result.issues.length).toBeGreaterThan(0)
  expect(deserializeConfiguration('#not-a-valid-config').valid).toBe(false)
  const unsupportedVersion = `v1=${LZString.compressToEncodedURIComponent(JSON.stringify({ v: 9 }))}`
  expect(deserializeConfiguration(unsupportedVersion).valid).toBe(false)
})

test('hushållsberäkningar skiljer okänd ålder från noll och hanterar djurslag', () => {
  const household: HouseholdMember[] = [
    { id: 'adult001', type: 'person', age: 35 },
    { id: 'child001', type: 'person', age: 8 },
    { id: 'infant01', type: 'person', age: 0 },
    { id: 'unknown1', type: 'person' },
    { id: 'pet00001', type: 'pet', species: 'Hund' },
    { id: 'farm0001', type: 'livestock', species: 'Nötkreatur' },
  ]
  const summary = deriveHouseholdSummary(household)

  expect(summary).toMatchObject({
    specified: true,
    individualCount: 6,
    personCount: 4,
    adultCount: 1,
    childCount: 1,
    infantCount: 1,
    unknownAgePersonCount: 1,
    petCount: 1,
    livestockCount: 1,
    animalCount: 2,
    speciesCounts: { hund: 1, nötkreatur: 1 },
  })
  expect(deriveHouseholdSummary(null).individualCount).toBeNull()
  expect(deriveHouseholdSummary([])).toMatchObject({ specified: false, individualCount: null })
})

test('hushållsrelevans hanterar art, hushållstyp, okända uppgifter och avstängt filter', () => {
  const pages = [
    { id: 'cat', relevance: { species: ['cat'] } },
    { id: 'dog', relevance: { species: ['dog'] } },
    { id: 'cat-or-dog', relevance: { species: ['cat', 'dog'] } },
    { id: 'pet', relevance: { householdTypes: ['pet'] } },
    { id: 'pet-or-livestock', relevance: { householdTypes: ['pet', 'livestock'] } },
    { id: 'cattle', relevance: { species: ['cattle'] } },
    { id: 'general' },
    { id: 'cat-and-person', relevance: { species: ['cat'], householdTypes: ['person'] } },
  ]
  const catHousehold: HouseholdMember[] = [
    { id: 'person01', type: 'person', age: 35 },
    { id: 'pet00001', type: 'pet', species: 'Katt' },
  ]
  const includedIds = (household: HouseholdMember[] | null, enabled = true) =>
    filterManualPagesByRelevance(pages, household, enabled).map(page => page.id)

  expect(includedIds(catHousehold)).toEqual([
    'cat',
    'cat-or-dog',
    'pet',
    'pet-or-livestock',
    'general',
    'cat-and-person',
  ])
  expect(includedIds([
    ...catHousehold,
    { id: 'pet00002', type: 'pet', species: 'Hund' },
    { id: 'farm0001', type: 'livestock', species: 'Nötkreatur' },
  ])).toEqual(pages.map(page => page.id))
  expect(includedIds([{ id: 'pet00001', type: 'pet' }])).toEqual([
    'cat',
    'dog',
    'cat-or-dog',
    'pet',
    'pet-or-livestock',
    'cattle',
    'general',
  ])
  expect(includedIds([{ id: 'farm0001', type: 'livestock', species: 'Nötkreatur' }])).toEqual([
    'pet-or-livestock',
    'cattle',
    'general',
  ])
  expect(includedIds([{ id: 'person01', type: 'person' }])).toEqual(['general'])
  expect(includedIds(catHousehold, false)).toEqual(pages.map(page => page.id))
  expect(includedIds(null)).toEqual(pages.map(page => page.id))

  expect(isHouseholdRelevanceFilteringActive({ household: null })).toBe(false)
  expect(isHouseholdRelevanceFilteringActive({ household: [] })).toBe(false)
  expect(isHouseholdRelevanceFilteringActive({ household: catHousehold })).toBe(true)
  expect(isHouseholdRelevanceFilteringActive({ household: catHousehold, relevanceFiltering: false })).toBe(false)
  expect(isHouseholdRelevanceFilteringActive({ household: catHousehold, relevanceFiltering: true })).toBe(true)
})

test('lokal kontaktgrupp ersätter hela fallbackgruppen och saknade lokala val döljs', () => {
  const metadata = {
    data: {
      forlossning: {
        label: 'Sjukvårdsrådgivning',
        telefon: '1177',
        information: 'Nationell vägledning',
      },
    },
    kommuner: {
      c0580: {
        forlossning: {
          label: 'Förlossningen · US Linköping · 24/7',
          telefon: '010-105 98 94',
          information: 'Ingång 16 A vid akuten.',
        },
        koordinator: {
          label: 'Koordinator · Dagtid',
          telefon: '010-105 95 94',
        },
      },
    },
  }

  expect(resolveDocumentValue('forlossning.telefon', metadata, '0580', null)).toBe('010-105 98 94')
  expect(resolveDocumentValue('forlossning.information', metadata, '0580', null)).toBe('Ingång 16 A vid akuten.')
  expect(resolveDocumentValue('forlossning.telefon', metadata, '0180', null)).toBe('1177')
  expect(resolveDocumentValue('forlossning.telefon', metadata, undefined, null)).toBe('1177')
  expect(resolveDocumentValue('koordinator.telefon', metadata, '0180', null)).toBeUndefined()
  expect(resolveDocumentValue('hushall.personCount', metadata, '0580', [])).toBeUndefined()
  expect(resolveDocumentValue('hushall.personCount', metadata, '0580', null)).toBeUndefined()
})

test('data ärvs längs sökvägen med kommunöverstyrning och utan syskonläckage', () => {
  const globalData = {
    settings: { root: 'global', nested: { root: 'global', override: 'global' }, list: ['global'], removed: 'global' },
    contacts: { clinic: { label: 'Nationell fallback', telephone: '1177', information: 'Generell information' } },
  }
  const sources = [
    {
      stem: '.data',
      meta: {
        data: globalData,
      },
    },
    {
      stem: 'foraldraskap/.data',
      meta: {
        data: { settings: { group: 'parent', nested: { group: 'parent', override: 'group' } } },
        kommuner: {
          c0580: {
            contacts: {
              clinic: { label: 'Annan mottagning', telephone: '111', information: 'Fel vägbeskrivning' },
              coordinator: { label: 'Gruppkontakt', telephone: '222' },
            },
          },
        },
      },
    },
    {
      stem: 'foraldraskap/syskon/.data',
      meta: { data: { contacts: { sibling: { label: 'Inte ärvd' } } } },
    },
    {
      stem: 'foraldraskap/graviditet/.data',
      meta: {
        data: { settings: { category: 'pregnancy', nested: { category: 'pregnancy' }, list: ['category'] } },
        kommuner: {
          c0580: {
            contacts: {
              clinic: { label: 'Lokal mottagning', telephone: '333' },
              coordinator: { label: 'Kategorikontakt', telephone: '444' },
            },
          },
        },
      },
    },
  ]
  const page = {
    path: '/foraldraskap/graviditet/testblad',
    stem: 'foraldraskap/graviditet/testblad.md',
    data: {
      settings: { document: 'document', nested: { document: 'document', override: 'document' }, list: ['document'], removed: null },
    },
    kommuner: {
      c0580: { contacts: { coordinator: { label: 'Dokumentkontakt', telephone: '555' } } },
    },
    relevance: { species: ['cat'] },
  }

  const inherited = inheritDocumentData(page, sources)

  expect(inherited.data).toEqual({
    settings: {
      root: 'global',
      group: 'parent',
      category: 'pregnancy',
      document: 'document',
      nested: { root: 'global', group: 'parent', category: 'pregnancy', document: 'document', override: 'document' },
      list: ['document'],
      removed: null,
    },
    contacts: { clinic: { label: 'Nationell fallback', telephone: '1177', information: 'Generell information' } },
  })
  expect(inherited.relevance).toEqual({ species: ['cat'] })
  expect(inherited.data).not.toHaveProperty('contacts.sibling')
  expect(resolveDocumentValue('contacts.clinic.telephone', inherited, '0580', null)).toBe('333')
  expect(resolveDocumentValue('contacts.clinic.information', inherited, '0580', null)).toBeUndefined()
  expect(resolveDocumentValue('contacts.clinic.information', inherited, '0180', null)).toBe('Generell information')
  expect(resolveDocumentValue('settings.removed', inherited, '0180', null)).toBeUndefined()
  expect(resolveDocumentValue('contacts.coordinator.label', inherited, '0580', null)).toBe('Dokumentkontakt')
  expect(resolveDocumentValue('contacts.sibling.label', inherited, '0580', null)).toBeUndefined()

  const inheritedSettings = (inherited.data as Record<string, Record<string, unknown>>).settings
  inheritedSettings.root = 'changed'
  expect(globalData.settings.root).toBe('global')
})

test('metadatablad och lokal QR-kod återställer inställningar även i en ny flik', async ({ page, browser }) => {
  await page.goto('/')
  const relevanceToggle = page.getByRole('checkbox', { name: /Anpassa innehållet efter hushållet/ })
  await expect(relevanceToggle).toBeDisabled()
  await expect(relevanceToggle).not.toBeChecked()
  await page.locator('#municipality-search').fill('Linköping')
  await page.locator('#municipality-search').press('Tab')
  const addMember = page.getByRole('button', { name: 'Lägg till individ' })
  const members: Array<{ type: string, age?: string, gender?: string, species?: string }> = [
    { type: 'person', age: '42', gender: 'female' },
    { type: 'person', age: '38', gender: 'male' },
    { type: 'person', age: '8' },
    { type: 'person', age: '0' },
    { type: 'person' },
    { type: 'pet', species: 'Hund' },
    { type: 'livestock', species: 'Nötkreatur' },
  ]

  for (const [index, member] of members.entries()) {
    await addMember.click()
    if (index === 0) await expect(relevanceToggle).toBeChecked()
    const card = page.locator('.household-member').nth(index)
    await card.locator('select').first().selectOption(member.type)
    if (member.age !== undefined) await card.locator('input[type="number"]').fill(member.age)
    if (member.gender) await card.locator('select').nth(1).selectOption(member.gender)
    if (member.species) await card.locator('input[type="text"]').fill(member.species)
  }

  await expect(relevanceToggle).toBeChecked()
  await relevanceToggle.uncheck()
  await page.getByRole('checkbox', { name: /Komplett beredskapshandbok/ }).uncheck()
  await page.getByRole('button', { name: 'Visa kategorier i Föräldraskap' }).click()
  await page.getByRole('checkbox', { name: /Graviditet/ }).check()
  await page.getByRole('button', { name: 'Skapa handbok' }).last().click()
  await expect(page).toHaveURL(/\/print#v1=/)

  const metadataSheet = page.locator('.manual-metadata-sheet')
  await expect(metadataSheet).toContainText('Linköping')
  await expect(metadataSheet).toContainText('5 personer')
  await expect(metadataSheet).toContainText('1 husdjur · 1 boskap')
  await expect(metadataSheet.locator('.manual-metadata-summary-item').nth(2)).toContainText('Ofiltrerad')
  await expect(page.locator('.manual-sheet[aria-label="När värkarna startar"]'))
    .toContainText('010-105 98 94')
  await expect(page.locator('.manual-metadata-qr-image svg')).toBeVisible()

  const qrPixels = await page.locator('.manual-metadata-qr-image').evaluate(async (container) => {
    const svg = container.querySelector('svg')!
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([svg.outerHTML], { type: 'image/svg+xml' }))
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = 768
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(image.src)
    return {
      data: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data),
      width: canvas.width,
      height: canvas.height,
    }
  })
  const decodedQr = jsQR(Uint8ClampedArray.from(qrPixels.data), qrPixels.width, qrPixels.height)
  expect(decodedQr?.data).toMatch(/^https:\/\/beredskapshandboken\.se\/print#v1=/)
  const restored = deserializeConfiguration(
    new URL(decodedQr!.data).hash,
    availableAreas,
    availableMunicipalities,
  )
  expect(restored.valid).toBe(true)
  expect(restored.configuration.municipalityId).toBe('0580')
  expect(restored.configuration.household).toHaveLength(7)
  expect(restored.configuration.household?.find(member => member.age === 0)).toBeDefined()
  expect(restored.configuration.areaIds).toEqual(['graviditet'])
  expect(restored.configuration.relevanceFiltering).toBe(false)

  const savedUrl = new URL(page.url())
  savedUrl.pathname = '/'
  const cleanContext = await browser.newContext()
  const newTab = await cleanContext.newPage()
  await newTab.goto(savedUrl.toString())
  await expect(newTab.locator('#municipality-search')).toHaveValue('Linköping')
  await expect(newTab.locator('.household-member')).toHaveCount(7)
  await newTab.getByRole('button', { name: 'Visa kategorier i Föräldraskap' }).click()
  await expect(newTab.getByRole('checkbox', { name: /Graviditet/ })).toBeChecked()
  const restoredFilter = newTab.getByRole('checkbox', { name: /Anpassa innehållet efter hushållet/ })
  await expect(restoredFilter).not.toBeChecked()
  await newTab.locator('.household-member').first().locator('input[type="number"]').fill('43')
  await expect.poll(() => new URL(newTab.url()).hash).not.toBe(new URL(savedUrl).hash)
  const updatedConfiguration = deserializeConfiguration(
    new URL(newTab.url()).hash,
    availableAreas,
    availableMunicipalities,
  ).configuration
  expect(updatedConfiguration.household?.[0].age).toBe(43)
  expect(updatedConfiguration.relevanceFiltering).toBe(false)
  await newTab.getByRole('button', { name: 'Skapa handbok' }).last().click()
  await expect(newTab).toHaveURL(/\/print#v1=/)
  await newTab.getByRole('link', { name: 'Tillbaka och ändra urval' }).click()
  await expect(newTab.locator('#municipality-search')).toHaveValue('Linköping')
  await expect(newTab.locator('.household-member')).toHaveCount(7)
  await newTab.getByRole('button', { name: 'Visa kategorier i Föräldraskap' }).click()
  await restoredFilter.check()
  await newTab.getByRole('button', { name: 'Skapa handbok' }).last().click()
  await expect(newTab.locator('.manual-metadata-summary-item').nth(2)).toContainText('Filtrerad')
  await cleanContext.close()
})

test('direktlänk återställer konfiguration och vanliga fragment ändrar den inte', async ({ browser }) => {
  const initialConfiguration: HandbookConfiguration = {
    version: 1,
    municipalityId: '0580',
    household: [{ id: 'member01', type: 'person', age: 34 }],
    areaIds: ['graviditet'],
  }
  const link = new URL('/print', 'http://127.0.0.1:4175')
  link.hash = serializeConfiguration(initialConfiguration)
  const context = await browser.newContext()
  const page = await context.newPage()

  await page.goto(link.toString())
  await expect(page.locator('.manual-metadata-sheet')).toContainText('Linköping')
  await expect(page.locator('.manual-metadata-sheet')).toContainText('1 person')
  await expect(page.locator('.manual-sheet[aria-label="När värkarna startar"]')).toBeVisible()

  await page.evaluate(() => {
    window.location.hash = 'manual-section-test'
  })
  await expect(page.locator('.manual-metadata-sheet')).toContainText('Linköping')
  await expect(page.locator('.manual-metadata-sheet')).toContainText('1 person')
  await expect.poll(() => new URL(page.url()).hash).toBe(link.hash)

  await context.close()
})

test('den rapporterade delningslänken behåller sin konfiguration efter omladdning', async ({ browser }) => {
  const fragment = '#v1=N4IgbiBcCMA0IAsoDsCuAbd8CGKNZAFsoQAGAVgA5SQBfIA'
  const context = await browser.newContext()
  const page = await context.newPage()

  await page.goto(`/print${fragment}`)
  await expect(page.locator('.manual-metadata-summary-item').nth(0)).toContainText('Linköping')
  await expect(page.locator('.manual-metadata-summary-item').nth(1)).toContainText('Inte angivet')
  await expect(page.locator('.manual-metadata-summary-item').nth(2)).toContainText('48 områden')
  await expect(page.locator('.manual-sheet')).toHaveCount(49)

  await page.reload()
  await expect(page.locator('.manual-metadata-summary-item').nth(0)).toContainText('Linköping')
  await expect(page.locator('.manual-metadata-summary-item').nth(1)).toContainText('Inte angivet')
  await expect(page.locator('.manual-metadata-summary-item').nth(2)).toContainText('48 områden')
  await expect(page.locator('.manual-sheet')).toHaveCount(49)
  expect(new URL(page.url()).hash).toBe(fragment)

  await context.close()
})

test('generated static route restores the shared configuration after trailing-slash normalization', async ({ page }) => {
  const fragment = '#v1=N4IgbiBcCMA0IAsoDsCuAbd8CGKNZAFsoQAGAVgA5SQBfIA'

  const verifyRestoredConfiguration = async () => {
    await expect(page.locator('.manual-metadata-summary-item').nth(0)).toContainText('Linköping')
    await expect(page.locator('.manual-metadata-summary-item').nth(1)).toContainText('Inte angivet')
    await expect(page.locator('.manual-metadata-summary-item').nth(2)).toContainText('48 områden')
    await expect(page.locator('.manual-sheet')).toHaveCount(49)
    expect(new URL(page.url()).hash).toBe(fragment)
  }

  await page.goto(`/print${fragment}`)
  await verifyRestoredConfiguration()

  await page.reload()
  await verifyRestoredConfiguration()
})

test('ingen kommun och kommun utan lokala data får nationell fallback och endast akutnumret', async ({ page }) => {
  for (const municipalityId of [undefined, '0114']) {
    const configuration: HandbookConfiguration = {
      version: 1,
      municipalityId,
      household: null,
      areaIds: ['graviditet'],
    }
    await page.goto(`/print#${serializeConfiguration(configuration)}`)

    const sheet = page.locator('.manual-sheet[aria-label="När värkarna startar"]')
    await expect(page.locator('.manual-metadata-sheet'))
      .toContainText(municipalityId ? 'Upplands Väsby' : 'Inte angiven')
    await expect(page.locator('.manual-metadata-summary-item').nth(2)).toContainText('Ofiltrerad')
    await expect(sheet).toContainText('Sjukvårdsrådgivning')
    await expect(sheet).toContainText('1177')
    await expect(sheet).toContainText('112')
    await expect(sheet).not.toContainText('Linköping')
    await expect(sheet.locator('.manual-contacts tbody tr:visible')).toHaveCount(2)
  }
})