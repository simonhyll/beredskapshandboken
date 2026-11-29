# Beredskapshandboken

Ett ideellt och kostnadsfritt verktyg för att skapa en individuellt anpassad, utskriftsvänlig beredskapshandbok. Innehållet hanteras med Nuxt Content.

## Kom igång

```bash
npm install
npm run dev
```

Öppna adressen som Nuxt visar, välj kommun, hushåll och beredskapsområden och skapa handboken. Metadatabladet skrivs först och varje informationssida på en egen A4-sida.

För serverlös, statisk publicering kör du `npm run generate`. QR-koden skapas i webbläsaren efter att sidan laddats; den statiskt genererade sidan behöver ingen runtime-server för att skapa den.

## Struktur

- `app/pages/index.vue` innehåller urvalet av beredskapsområden.
- `app/pages/print.vue` hämtar och sorterar dokument för valda områden.
- `content.config.ts` skiljer schemafria `.md`-sidor från kategoriernas `.navigation.yml`-data.
- `content/` innehåller Markdown-dokument sorterade i kategorimappar; mapparnas filnamn är slugs, valfria numeriska filnamnsprefix styr sorteringsgrupp och `.navigation.yml` anger områdesnamnet.
- Urvalsstilar finns i `app/assets/css/main.css`; A4-rendering, komponenter och utskriftsstilar finns i `app/assets/css/manual.css` och `app/components/content/`.

## Författardokumentation

Se [`docs/content-authoring.md`](docs/content-authoring.md) för hur nya kategorier och dokument skapas, stödd Markdown och de generella MDC-komponenterna.

## Utskriftskontroll

Kör `npm run build` för ett produktionsbygge eller `npm run generate` för statiska filer. `npm run test:print` kontrollerar kategorinavigering och A4-layout med Playwright och skapar `artifacts/print/nar-varkarna-startar.pdf` samt en PNG renderad från PDF-filen. Installera Playwrights Chromium med `npx playwright install chromium`; testet använder `pdfinfo` och `pdftoppm` från Poppler.