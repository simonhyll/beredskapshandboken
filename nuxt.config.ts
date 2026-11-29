export default defineNuxtConfig({
  modules: ['@nuxt/content', '@nuxtjs/seo'],
  site: {
    url: 'https://beredskapshandboken.se',
    name: 'Beredskapshandboken',
    description: 'Kunskap, förberedelser och handlingsplaner för vardag och kris.',
    defaultLocale: 'sv-SE',
  },
  runtimeConfig: {
    public: {
      projectInitiator: 'Ditt namn',
    },
  },
  ogImage: {
    enabled: false,
  },
  css: ['~/assets/css/main.css', '~/assets/css/manual.css'],
})