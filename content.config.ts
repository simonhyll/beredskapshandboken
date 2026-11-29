import { defineCollection, defineContentConfig } from '@nuxt/content'
import { z } from 'zod'

export default defineContentConfig({
  collections: {
    manualPages: defineCollection({
      type: 'page',
      source: '**/*.md',
      schema: z.object({
        data: z.record(z.string(), z.unknown()).optional(),
        kommuner: z.record(z.string(), z.unknown()).optional(),
        relevance: z.object({
          species: z.array(z.string().trim().min(1)).optional(),
          householdTypes: z.array(z.enum(['person', 'pet', 'livestock'])).optional(),
        }).optional(),
      }),
    }),
    sharedData: defineCollection({
      type: 'data',
      source: '**/.data.yml',
      schema: z.object({
        data: z.record(z.string(), z.unknown()).optional(),
        kommuner: z.record(z.string(), z.unknown()).optional(),
      }),
    }),
    categories: defineCollection({
      type: 'data',
      source: '**/.navigation.yml',
    }),
  },
})