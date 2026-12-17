---
name: gst-ma-portfolio-card
description: Extract project metadata from a technical diligence report and insert a new record directly into src/data/ma-portfolio/projects.json.
---

Extract project metadata from the report at $ARGUMENTS and insert a new record into `src/data/ma-portfolio/projects.json`.

## Step 1 — Read the schema

Read `src/data/ma-portfolio/projects.json`. Extract all unique values currently used for:

- `theme`
- `growthStage`
- `engagementType`
- `engagementCategory`

You MUST use only existing values for these enumerated fields. Do not invent new ones. Also note the exact field structure of an existing record — this is your schema contract.

## Step 2 — Read the report

Read the PDF at `$ARGUMENTS`. Extract the following:

| Field                       | Extraction guidance                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `id`                        | kebab-case slug from the code name (e.g. `"project-eagle"`)                                                   |
| `codeName`                  | Project code name from the report cover (e.g. `"Project Eagle"`)                                              |
| `industry`                  | Derive from business description if not explicit                                                              |
| `theme`                     | Map to closest existing theme value from Step 1 (a new value needs Step 4's label step)                       |
| `summary`                   | ~30 words describing the technology/product. Do NOT use the real company or product name.                     |
| `arr`                       | Report figure with its currency symbol (e.g. `"$74M"`, `"C$85M"`); see Money below. `"N/A"` as last resort  |
| `arrNumeric`                | Same figure as a number in the record's `currency`, not converted (e.g. `74000000`); `0` if N/A              |
| `currency`                  | The report's currency, one of `SUPPORTED_CURRENCIES` (USD EUR GBP JPY AUD CAD); see Money below               |
| `growthStage`               | Map to closest existing value from Step 1 based on company maturity signals                                   |
| `year`                      | Year of the engagement / report publication                                                                   |
| `technologies`              | Core platform technologies and key integrations — concise string array                                        |
| `engagementType`            | Use existing value from Step 1                                                                                |
| `challenge`                 | 1–2 sentences: the core technology assessment challenge                                                       |
| `solution`                  | 1–2 sentences: key findings and conclusions                                                                   |
| `engagementCategory`        | Required. `Buy-Side` (investor's diligence on a target) or `Sell-Side` (target's own readiness report)        |

Money — symbols are `$` `€` `£` `¥` `A$` `C$`. If the report gives no figure, search the web for an estimate. Keep the amount in the report's currency; the page converts to USD for its combined-ARR headline (`src/utils/portfolio-arr.ts`). A new currency code needs a value in `SUPPORTED_CURRENCIES` (`src/schemas/portfolio.ts`), a rate in `USD_PER_UNIT` and a symbol in `tests/unit/data-validation.test.ts`.

Anonymity — the repo and the page are public. Leave out details that, together, could identify the target: exact revenue to the decimal (round it), exact record or customer counts, named regions or clients, and specific unfixed security findings (credential or vulnerability counts, breach or intrusion history, pen-test grades). Describe findings by kind and direction instead.

Company name — use the real name only if it appears on the report cover or is explicitly marked non-confidential. Otherwise omit from JSON (no `companyName` field in schema) and use `"N/A"` in the summary table only.

## Step 3 — Confirm before writing

Output the following and wait for explicit user confirmation before editing any file:

1. Markdown summary table:

   | Code Name | Company Name | Industry | Technology Summary | Year | Key Technologies | Theme | ARR | Growth Stage | Engagement Category |

2. The complete JSON record you intend to insert. Build it by filling in this template rather than writing it from memory. Every key is required, `engagementCategory` included:

   ```json
   {
     "id": "",
     "codeName": "",
     "industry": "",
     "theme": "",
     "summary": "",
     "arr": "",
     "arrNumeric": 0,
     "currency": "",
     "growthStage": "",
     "year": 0,
     "technologies": [],
     "engagementType": "",
     "challenge": "",
     "solution": "",
     "engagementCategory": ""
   }
   ```

   Before asking, check the JSON block itself (not just the table) has all 15 keys, and that `engagementCategory` matches the table's Engagement Category column.

Ask: **"Shall I insert this record into projects.json?"**

## Step 4 — Insert the record

A new `theme` or `growthStage` also needs its label in `src/i18n/{en,es,pt-BR}/ma-portfolio.json`, with the English value equal to the data value, then `npm run i18n:stamp`. `tests/unit/portfolio-labels.test.ts` fails until it has one. A record using existing values needs nothing here.

On confirmation, read `src/data/ma-portfolio/projects.json` and **prepend** the new object to the array (insert it as the first element, immediately after the opening `[`). The portfolio UI renders entries in file order with no sort applied, so newest entries must appear at the top of the array to appear at the top of the page. Preserve all existing records exactly. Use 2-space indentation. Do not reformat or sort any existing entries.
