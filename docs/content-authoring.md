# Skriva innehåll

## Kategorier och dokument

Skapa en kategorimapp under `content/` med en kort slug, till exempel `content/hemberedskap/`. Lägg till `.navigation.yml` i mappen med kategorins visningsnamn och en fast färg med god kontrast mot vitt:

```yaml
title: Hemberedskap
color: "#86538B"
```

Färgen är en diskret kategorimarkör i urvalet, innehållsförteckningen och dokumentets kategoriövertitel. Ange en sexsiffrig hex-färg med minst 4,5:1 kontrast mot vitt; saknad eller ogiltig färg använder designsystemets gröna accent.

Flera kategorier kan samlas i en områdesgrupp genom att lägga gruppens `.navigation.yml` i en överordnad mapp och kategoriernas metadata i undermappar. Gruppfilen behöver bara innehålla visningsnamnet:

```text
content/
  foraldraskap/
    .navigation.yml
    graviditet/
      .navigation.yml
      dokument.md
```

```yaml
title: Föräldraskap
```

En gruppmetadatafil är inte en innehållskategori. Kategoriernas identifierare härleds från deras egna mappnamn, oberoende av gruppmappen, så omorganisering av grupper inte ändrar kategoriurvalets ID:n.

Den långsiktiga kategorihierarkin är:

- **Föräldraskap:** Graviditet, Spädbarn, Småbarn, Skolbarn, Tonåringar.
- **Djurhållning:** Husdjur, Boskap, Hästhållning.
- **Natur och friluftsliv:** Jakt, Fiske, Vandring, Camping, Båtliv.
- **Boende och hushåll:** Boende, Flytt, Renovering, Hushållsskötsel, Trädgård och odling.
- **Mat och livsmedel:** Matlagning, Livsmedelsförvaring.
- **Fordon och resor:** Fordonsägande, Resor.
- **Hälsa:** Första hjälpen, Sjukdom och egenvård, Psykisk hälsa, Träning.
- **Krisberedskap och säkerhet:** Hemberedskap, Brandsäkerhet, Krig och civilförsvar, Personlig säkerhet.
- **Digitalt liv:** IT och teknik, Digital säkerhet och integritet.
- **Ekonomi och arbetsliv:** Privatekonomi, Försäkringar, Arbetsliv, Företagande.
- **Livshändelser:** Giftermål, Separation, Åldrande, Anhörigvård, Dödsfall.

Alla grupp- och kategorimappar finns i innehållsträdet, men tomma kategorier och grupper utan dokument visas inte för besökaren. Skapa inga placeholders för att göra en tom kategori synlig.

Skapa ett dokument som en `.md`-fil i kategorimappen. Filnamnet och kategorimappen identifierar dokumentet; första H1-rubriken är dokumentets titel. Ett vanligt textstycke direkt efter den första H1-rubriken är en valfri undertitel. Ett valfritt numeriskt prefix följt av `_` anger sorteringsgrupp, inte dokumentets plats i listan. Dokument utan prefix tillhör grupp 0. En enkel sida kan bestå av vanlig Markdown:

```markdown
# Städa badrummet

## Förberedelser

- [ ] Plocka undan saker.
- [ ] Ta fram rengöringsmedel.

## Städning

- [ ] Rengör handfatet.
- [ ] Rengör toaletten.
- [ ] Torka spegeln.
- [ ] Dammsug och våttorka golvet.
```

Områdesgrupper och fristående kategorier sorteras alfabetiskt efter visningsnamn; kategorier i en grupp sorteras alfabetiskt tillsammans. Dokument sorteras inom respektive kategori först på numerisk grupp och därefter på titel, med svensk sortering. Grupper och kategorier är redaktionell organisation, inte dokumenttyper eller egna utskriftsblad.

## Markdown

Använd vanlig Markdown där det passar: `#`–`####` för rubriker, `- [ ]` och `- [x]` för checklistor, `1.` för ordnade instruktioner, `-` för punktlistor, `**fetstil**`, `*kursiv text*`, tabeller, `---` och länkar. Rubrikankare behåller rubrikens typografi. Utskriftslayouten formger checklistor och ordnade listor som handkryssbara rutor respektive numrerade instruktioner.

Pedagogiska bilder kan läggas in med vanlig Markdown och lokala filer, helst SVG för skarp utskrift. Lägg filerna under `public/illustrations/` och referera till dem med en lokal rotrelativ sökväg, till exempel `![Placering av händer](/illustrations/handplacering.svg)`. Skriv en beskrivande alternativtext; bilder behåller proportionerna och begränsas till dokumentets innehållsbredd.

Varje sida ska vara ett fristående informationsblad för A4-utskrift. Innehåll och synliga skrivfält hör hemma i Markdown; layout och funktion som Markdown inte uttrycker hör hemma i de generella MDC-komponenterna; utseendet och A4-formatet hanteras gemensamt av CSS och sidrenderaren. Upprepning mellan sidor är tillåten.

## Redaktionella bladformer

Handbokens innehåll kan vara telefonnummer och kontaktuppgifter, informationsblad, praktiska instruktioner, handlingsplaner, inventeringsblad samt rutiner och övningar. Det är redaktionella sätt att förmedla kunskap, inte tekniska dokumenttyper: välj den Markdown-struktur och de gemensamma komponenter som bäst hjälper läsaren, och lägg inte till en typmetadata för bladet.

## MDC-komponenter

Komponenterna finns i `app/components/content/` och kan blandas med vanlig Markdown.

| Komponent | Slots | Properties | Användning |
|---|---|---|---|
| `Header` | `default`, `right` (valfri) | Inga | Sidhuvud med innehåll till vänster och valfritt innehåll till höger. En fristående H1 fungerar också. |
| `Columns` | `left`, `right` | `ratio`, standard `50:50` | Två generella kolumner, till exempel `60:40`. |
| `Callout` | `default` | `tone`: `neutral` (standard), `info` eller `alert` | Informationsruta med valfritt Markdown-innehåll och vanlig Markdown-rubrik. |
| `Contacts` | `default` | `columns` (standard `2`), `variant` (`primary`, valfri) | Gör en Markdown-tabell till kontaktkort. Kolumner: `Kontakt`, `Nummer`, valfritt `Information` och `Tone`; `alert` i `Tone` markerar ett akut kort. |
| `WriteIn` | `default` | `label` (obligatorisk) | Märkt skrivfält där slot-innehållet anger formatet, till exempel `____ - ____ - ____`. |
| `Footer` | `default` | Inga | Centrerat innehåll längst ned på dokumentet. |
| `IllustratedChecklist` | `default` | Inga | Tvåkolumnslista med jämnstora illustrerade checklistkort; använd vanliga task-listor, bilder och Markdown-text i slotten. |

Exempel på named slots och kombinationer finns i `content/foraldraskap/graviditet/1_nar-varkarna-startar.md`.

## Konfigurationsberoende dokumentdata

Frontmatter är fortsatt valfri. Använd den endast för konfigurationsberoende eller dokumentunika värden; dokumenttitel och kategori kommer fortfarande från H1 respektive sökväg. Gemensamma värden ska i stället placeras i en `.data.yml` så högt i mapphierarkin som de gäller.

```yaml
---
data:
  dokument:
    anpassatVarde: Ett värde som bara används av det här dokumentet.
---
```

### Hierarkiskt dataarv

Valfria `.data.yml`-filer får finnas i `content/`, områdesgrupper och kategorier. För ett dokument sammanfogas endast filerna längs dess egen sökväg, från content-roten och nedåt, följt av dokumentets frontmatter. Syskonmappar ärver aldrig varandras värden. `.data.yml` är en separat datakälla, inte ett dokument: den syns inte i navigeringen och räknas inte som ett innehållsblad.

```text
content/
  .data.yml                         # globalt
  foraldraskap/
    .navigation.yml                 # områdesgrupp
    .data.yml                       # endast när gruppen har gemensamma data
    graviditet/
      .navigation.yml               # kategori
      .data.yml
      1_nar-varkarna-startar.md     # valfri dokumentfrontmatter
```

Placera uppgifter så högt som de gäller och så långt ned som det behövs. Nationella telefonnummer kan ligga i `content/.data.yml`; fakta gemensamma för en hel grupp i gruppens fil; kategorispecifika fakta i kategorins fil; och uppgifter unika för ett enda blad i dess frontmatter. Skapa inte tomma datafiler eller duplicera gemensamma nummer i enskilda dokument.

En global datafil använder exempelvis denna struktur:

```yaml
data:
  kontakter:
    akut:
      label: Akut nödläge
      telefon: "112"
    sjukvardsrad:
      label: Sjukvårdsrådgivning
      telefon: "1177"
```

`data` är den generella datakällan och `kommuner` innehåller geografiska ersättningar. En kommunkod använder `c` följt av SCB:s stabila fyrsiffriga kod, exempelvis `c0580`; prefixet gör koden till en strängnyckel i YAML. Samma nästlade struktur kan användas i grupp-, kategori- och dokumentdata:

```yaml
kommuner:
  c0580:
    kontakter:
      forlossning:
        label: Förlossningen · US Linköping · 24/7
        telefon: "010-105 98 94"
        information: Ingång 16 A vid akuten. Ring på porttelefonen.
```

Generella `data`-objekt sammanfogas rekursivt i ordningen globalt → grupp → kategori → dokument. Saknade egenskaper ärvs, skalärer ersätts av den mer specifika nivån och arrayer ersätts som helhet. `null` är ett uttryckligt värde som tar bort en ärvd datapunkt. Dataobjekten kopieras vid sammanfogning och delas inte mellan dokument.

Kommundata sammanfogas separat i samma ordning och läggs därefter ovanpå alla generella värden. Därför har en global kommunspecifik ersättning företräde framför ett dokumentunikt generellt fallback-värde. Inom kommundata sammanfogas nästlade objekt; ett objekt som består av skalära fält (till exempel ett kontaktkort med namn, telefon och information) ersätts däremot som en helhet. Lägg alltså en lokal kontakt under en egen kontaktnyckel. Om den lokala kontakten saknar vägbeskrivning ska det saknade fältet inte hämtas från en annan mottagning.

Saknade kommunuppgifter faller tillbaka på sammanfogad generell data. Utelämna en lokal kontakt helt när den inte finns; dynamiska kontaktkort döljer rader med saknade värden. Hitta inte på lokala mottagningar, telefonnummer eller vägbeskrivningar, och behåll tydliga redaktionella markeringar för uppgifter som ännu inte verifierats.

Endast `data` och `kommuner` ärvs. Dokumentets titel, `relevance` och övriga frontmatter-egenskaper är alltid dokumentunika och sprids inte mellan nivåer. Dokument utan data, frontmatter eller `.data.yml` fungerar som vanlig Markdown.

### Hushållsbaserad relevans

Dokument som bara är relevanta för vissa hushåll kan valfritt ange `relevance` i frontmatter. Dokument utan detta fält inkluderas alltid. Stödda villkor är djurslag (`species`, med identifierare som `cat` och `dog`) och individtyper (`householdTypes`: `person`, `pet` eller `livestock`): värden inom samma lista är alternativ, medan olika fält kombineras med OCH.

```yaml
---
relevance:
  species: [cat, dog]
  householdTypes: [pet]
---
```

Med ett specificerat hushåll är relevansfiltrering på som standard och kan stängas av på startsidan. Ett ospecificerat eller tomt hushåll filtrerar aldrig; saknat djurslag behåller djurslagsspecifika blad för att undvika att okända uppgifter utesluter användbar information. Filtreringsvalet sparas i URL-fragmentet, separat från hushållets data. Filtreringen styr bara vilka dokumentblad som tas med: hushållsanpassade dokumentvärden och kommunbaserade data fortsätter att lösas oberoende av inställningen.

Infoga ett värde inline med `:value{name="kontakter.forlossning.telefon"}`. `name` används eftersom `key` är ett reserverat Vue-attribut. Värden slås upp centralt oavsett om de kommer från global data, en grupp, en kategori, dokumentets frontmatter eller en kommuns ersättningsvärde; saknade värden ger tomt innehåll. Hushållsvärden kan refereras med exempelvis `:value{name="hushall.personCount"}` eller `:value{name="hushall.art.hund"}`. De beräknas centralt och visas bara när hushållslistan innehåller minst en individ.

## Handbokskonfiguration och URL

Konfigurationen delas i URL-fragmentet efter `#` i ett versionsmärkt, LZ-baserat kompakt format (`v1=`). Fragmentet skickas inte som en vanlig sökväg eller query-parameter till webbservern, men innehållet är inte krypterat: dela inte länkar eller QR-koder om de angivna kommun- och hushållsuppgifterna bör hållas privata. Ingen serverlagring krävs.

Kommunlistan är lokalt inbäddad och baserad på SCB:s [*Län och kommuner 2026 i kodnummerordning*](https://www.scb.se/contentassets/7a89e48960f741e08918e489ea36354a/kommunlankod-2026.pdf); SCB-koden kopplar också kommunen till dess län. QR-kodens basadress hämtas från Nuxt SEO:s gemensamma `site.url` i `nuxt.config.ts`.