# Beredskapshandboken

En liten Nuxt-app för att välja beredskapsområden och skapa en utskriftsvänlig beredskapsmanual. Innehållet hanteras med Nuxt Content.

## Kom igång

```bash
npm install
npm run dev
```

Öppna adressen som Nuxt visar, välj en komplett manual eller de beredskapsområden du vill ha med och fortsätt till utskriftsvyn. Varje informationssida skrivs ut på en egen A4-sida.

## Struktur

- `app/pages/index.vue` innehåller urvalet av beredskapsområden.
- `app/pages/print.vue` hämtar dokument för valda områden utifrån deras sökvägar.
- `content.config.ts` skiljer schemafria `.md`-sidor från kategoriernas `.navigation.yml`-data.
- `content/` innehåller Markdown-dokument sorterade i kategorimappar; mapparnas filnamn är slugs och `.navigation.yml` anger visningsnamnet.
- Urvalsstilar finns i `app/assets/css/main.css`; A4-rendering, komponenter och utskriftsstilar finns i `app/assets/css/manual.css` och `app/components/content/`.

## Författardokumentation

Se [`docs/content-authoring.md`](docs/content-authoring.md) för hur nya kategorier och dokument skapas, stödd Markdown och de sex generella MDC-komponenterna.

## Utskriftskontroll

Kör `npm run build` för ett produktionsbygge. `npm run test:print` kontrollerar kategorinavigering och A4-layout med Playwright och skapar `artifacts/print/nar-varkarna-startar.pdf` samt en PNG renderad från PDF-filen. Installera Playwrights Chromium med `npx playwright install chromium`; testet använder `pdfinfo` och `pdftoppm` från Poppler.