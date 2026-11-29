# Skriva innehåll

## Kategorier och dokument

Skapa en kategorimapp under `content/` med en kort slug, till exempel `content/hemberedskap/`. Lägg till `.navigation.yml` i mappen med endast kategorins visningsnamn:

```yaml
title: Hemberedskap
```

Skapa ett dokument som en `.md`-fil i kategorimappen. Filnamnet blir dokumentets slug och kategorimappen blir dess kategori; inga ID:n, sorteringsnummer eller frontmatter behövs. Första H1-rubriken är dokumentets titel. En enkel sida kan bestå av vanlig Markdown:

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

Kategorier och dokument sorteras alfabetiskt efter visningsnamn/titel med svensk sortering. En mapp med enbart `.navigation.yml` visas också i urvalet.

## Markdown

Använd vanlig Markdown där det passar: `#`–`####` för rubriker, `- [ ]` och `- [x]` för checklistor, `1.` för ordnade instruktioner, `-` för punktlistor, `**fetstil**`, `*kursiv text*`, tabeller, `---` och länkar. Rubrikankare behåller rubrikens typografi. Utskriftslayouten formger checklistor och ordnade listor som handkryssbara rutor respektive numrerade instruktioner.

Varje sida ska vara ett fristående informationsblad för A4-utskrift. Innehåll och synliga skrivfält hör hemma i Markdown; layout och funktion som Markdown inte uttrycker hör hemma i de generella MDC-komponenterna; utseendet och A4-formatet hanteras gemensamt av CSS och sidrenderaren. Upprepning mellan sidor är tillåten.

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

Exempel på named slots och kombinationer finns i `content/graviditet-och-forlossning/nar-varkarna-startar.md`.