import type { HouseholdMember, HouseholdSummary } from '~/types/handbook'

export function deriveHouseholdSummary(household: HouseholdMember[] | null): HouseholdSummary {
  if (!household?.length) {
    return {
      specified: false,
      individualCount: null,
      personCount: null,
      adultCount: null,
      childCount: null,
      infantCount: null,
      unknownAgePersonCount: null,
      petCount: null,
      livestockCount: null,
      animalCount: null,
      speciesCounts: null,
    }
  }

  const people = household.filter(member => member.type === 'person')
  const pets = household.filter(member => member.type === 'pet')
  const livestock = household.filter(member => member.type === 'livestock')
  const speciesCounts = Object.create(null) as Record<string, number>

  for (const member of [...pets, ...livestock]) {
    const species = member.species?.trim().toLocaleLowerCase('sv-SE')
    if (species) speciesCounts[species] = (speciesCounts[species] ?? 0) + 1
  }

  return {
    specified: true,
    individualCount: household.length,
    personCount: people.length,
    adultCount: people.filter(member => member.age !== undefined && member.age >= 18).length,
    childCount: people.filter(member => member.age !== undefined && member.age > 0 && member.age < 18).length,
    infantCount: people.filter(member => member.age === 0).length,
    unknownAgePersonCount: people.filter(member => member.age === undefined).length,
    petCount: pets.length,
    livestockCount: livestock.length,
    animalCount: pets.length + livestock.length,
    speciesCounts,
  }
}

export function getHouseholdValue(
  household: HouseholdMember[] | null,
  key: string,
): string | number | undefined {
  const summary = deriveHouseholdSummary(household)
  const parts = key.split('.')
  if (parts[0] !== 'hushall' || !summary.specified) return undefined

  if (parts[1] === 'art' && parts[2]) return summary.speciesCounts?.[parts[2].toLocaleLowerCase('sv-SE')]
  const value = summary[parts[1] as keyof HouseholdSummary]
  return typeof value === 'string' || typeof value === 'number' ? value : undefined
}