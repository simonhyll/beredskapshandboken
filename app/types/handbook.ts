export type HouseholdMemberType = 'person' | 'pet' | 'livestock'
export type HouseholdGender = 'female' | 'male' | 'other'

export interface HouseholdMember {
  id: string
  type: HouseholdMemberType
  age?: number
  gender?: HouseholdGender
  species?: string
}

export interface HandbookConfiguration {
  version: 1
  municipalityId?: string
  household: HouseholdMember[] | null
  relevanceFiltering?: boolean
  areaIds: string[] | null
  documentIds?: string[]
  contentOptions?: Record<string, string | number | boolean>
}

export interface ManualPageRelevance {
  species?: string[]
  householdTypes?: HouseholdMemberType[]
}

export interface Municipality {
  id: string
  name: string
  regionId: string
  regionName: string
}

export interface HouseholdSummary {
  specified: boolean
  individualCount: number | null
  personCount: number | null
  adultCount: number | null
  childCount: number | null
  infantCount: number | null
  unknownAgePersonCount: number | null
  petCount: number | null
  livestockCount: number | null
  animalCount: number | null
  speciesCounts: Record<string, number> | null
}