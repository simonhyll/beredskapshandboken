import { defineCollection, defineContentConfig } from '@nuxt/content'

export default defineContentConfig({
  collections: {
    manualPages: defineCollection({
      type: 'page',
      source: '**/*.md',
    }),
    categories: defineCollection({
      type: 'data',
      source: '**/.navigation.yml',
    }),
  },
})