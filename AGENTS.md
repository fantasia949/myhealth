# AGENTS.md

This file provides guidance for AI agents working on the **MyHealth** repository.

---

## Project Overview

MyHealth is a **client-side personal health tracking and biomarker analysis dashboard** built with React and TypeScript. It visualises time-series biological markers (glucose, cholesterol, hormones, etc.), computes statistical correlations, calculates biological age (PhenoAge), tracks supplements, and optionally integrates with an AI backend (Gemini API) and GitHub Gist for data export. All computation runs in the browser — there is no server-side component.

---

## Tech Stack

| Layer            | Technology                                       |
| ---------------- | ------------------------------------------------ |
| UI framework     | React 19 + TypeScript 7                          |
| Bundler          | Vite 8                                           |
| Styling          | Tailwind CSS 4                                   |
| State management | Jotai 3 (atomic, async atoms)                    |
| Data tables      | TanStack React Table 9                           |
| Charts           | ECharts 6 + echarts-for-react, OGL (3D WebGL)    |
| Statistics       | Custom Pearson/Spearman (`stats.ts`)             |
| UI components    | @headlessui/react, @heroicons/react              |
| Utilities        | classnames, react-markdown                       |
| Testing          | Playwright 1 (E2E + benchmarks)                  |
| Package manager  | **pnpm** (use pnpm for all install/run commands) |

---

## Repository Layout

```
src/
  App.tsx                  # Root component and routing
  index.tsx                # React DOM entry point
  index.css                # Tailwind directives + CSS custom properties
  vite-env.d.ts            # Vite environment type declarations
  atom/                    # Jotai atoms (global state)
    dataAtom.ts            # Core biomarker data atoms and derived atoms
    correlationAtom.ts     # Correlation computation atoms
  config/                  # Shared configuration and constants
    chartPalette.ts        # Shared ECharts color palette
    correlations.ts        # Correlation config constants
    gist.ts                # GitHub Gist IDs and note filename constants
  layout/                  # Top-level page chrome
    Nav.tsx
    AnalyzeMenu.tsx        # Analyze popover and supplement correlation menu
    MobileMenuDrawer.tsx   # Mobile navigation slide-over drawer
    Table.tsx              # Filterable biomarker table
    table/                 # Table types, columns, and row/cell components
  components/              # Reusable UI and chart components
    ui/                    # CopyButton, DarkVeil, Drawer, ErrorBoundary, InfoTooltip,
                           # PasswordInput, Spinner, SupplementsPopover, markdownComponents
    charts/                # EChart, LineChart, ScatterChart, BoxplotChart, HistogramChart,
                           # RadarChart, RankScatterMatrix, LongitudinalRankParallel
  hooks/                   # Reusable React hooks (useCopyToClipboard)
  utils/                   # Shared pure helpers (error, escapeHtml, escapeTsv, fetchTimeout,
                           # format, gistFilename, validatedStorage)
  features/                # Domain-specific feature views and modals
    ai/                    # AskAIDrawer and biomarker AI context builder
    correlation/
      types.ts             # Shared correlation modal and result types
      CorrelationSettings.tsx  # Shared method/alpha/hypothesis controls
      views/               # CorrelationHeatmap, CorrelationChordDiagram
      biomarker-to-biomarker/   # Correlation modal and sub-charts (volcano, polar, keystone, brush, etc.)
      biomarker-supplements/    # BiomarkerCorrelation modal, graph, bump chart
      supplement-biomarkers/    # SupplementCorrelation modal and graph
    analysis/              # PValue, SystemClustering, kMeans
    notes/                 # NoteEditor, GistViewer
  data/                    # Raw health data snapshots
    aggregated.ts          # Merged historical data
    index.ts               # Data loader entry point (re-exports loadData, labels)
    loader.ts              # Static loader for time-stamped data files
    20251015.ts, ...       # Time-stamped data files (one per blood draw)
  processors/              # Data transformation pipeline (pre → enrich → post)
    index.ts               # Exports processBiomarkers and processTime entry points
    correlationHelpers.ts  # Shared eligible-series and paired-value extraction helpers
    pre/                   # convertUnit, convertName, excludes
    enrich/                # inferData, sampling, phenoAge, suppStack
    post/                  # tag, range, description
    llmsTxt.ts             # Static llms.txt / llms-full.txt generator
    stats.ts               # Statistical utilities (correlation, ranking)
    merge.ts               # Data merging helpers
  service/
    askAI.ts               # Gemini API integration
    gist.ts                # GitHub Gist export
    gist.types.ts          # Shared Gist file types
  types/
    biomarker.ts           # RawEntry, Entry, and BioMarker tuple types
    notes.ts               # Notes / supplement / annotation types
docs/                      # Architecture, design, and chart documentation
scripts/                   # Vite plugins and build helpers
tests/
  e2e/                     # Playwright E2E UI specs
  unit/                    # Playwright unit specs
  benchmarks/              # Performance micro-benchmark specs
public/                    # Static assets, PWA icons, splash screens
```

---

## Core Data Structure

The central type is the **`BioMarker` tuple** defined in `src/types/biomarker.ts`:

```typescript
export type BioMarker = [
  string, // Display name, e.g. "Glucose"
  (number | string | null | undefined)[], // Time-series values (index-aligned with date list in dataAtom)
  string, // Unit, e.g. "mg/dL"
  {
    // Metadata object
    tag: string[]
    inferred?: boolean
    inferredIndices?: boolean[]
    units?: string[]
    originValues?: (string | number | null)[]
    hasOrigin?: boolean
    range?: string
    description?: string
    isNotOptimal: (value: string | number | undefined) => boolean
    getSamples: (
      num: number,
      count?: number,
      sourceValues?: (string | number | null | undefined)[],
    ) => string[]
    originUnit?: string
    normalizedTitle?: string
    sortTag?: string
    processedTags?: Array<{ tag: string; displayTag: string; sortKey: string }>
    optimality: boolean[]
  },
]
```

---

## Data Processing Pipeline

Raw data goes through three sequential phases before being stored in Jotai atoms:

1. **Pre-processing** (`src/processors/pre/`) — unit conversion, name normalisation, exclusion filtering
2. **Enrichment** (`src/processors/enrich/`) — missing-value inference, PhenoAge calculation, supplement stacking, data sampling
3. **Post-processing** (`src/processors/post/`) — categorical tagging, range computation, trend detection, description generation

---

## State Management

Global state is managed with **Jotai** atoms in `src/atom/`:

- `dataAtom` — all processed `BioMarker[]` (synchronous view over the async `getBioMarkersAtom`)
- `dataMapAtom` — `Map<string, BioMarker>` keyed by display name for O(1) lookups in chart components
- `notesAtom` — processed notes/annotations keyed by date label
- `noteValuesAtom` — `Object.values(notes)` extracted into a derived atom to avoid per-render allocations
- `suppChangeDatesAtom` — derived `{ xAxis, name }[]` supplement change markers shared by charts
- `uniqueSupplementsAtom` — sorted unique supplement list derived from notes
- `exportTsvHandlerAtom` — active table TSV export handler consumed by `Nav` and `MobileMenuDrawer`
- `visibleDataAtom` — biomarkers filtered by current search term and active tag
- `filterTextAtom` — current free-text search string
- `tagAtom` — currently selected tag filter (`string | null`)
- `rankedDataMapAtom` — Spearman rank cache (used by correlation engine)
- `nonInferredDataAtom` — subset of `dataAtom` excluding inferred biomarkers
- `keystoneCentralityAtom` — precomputed biomarker centrality and out-of-range frequency for prioritization scatter
- `averageCountAtom` — selected moving-average window count
- `correlationAlphaAtom` / `correlationAlternativeAtom` / `correlationMethodAtom` / `correlationAdjustmentAtom` — persisted correlation settings (`localStorage`); the adjustment (`'fdr'` default, or `'none'`) applies Benjamini–Hochberg correction (`adjustPValuesBH` in `stats.ts`) across each correlation family before the alpha filter
- `aiKeyAtom` / `aiModelAtom` — Gemini API key and model name (stored in `localStorage`)
- `gistTokenAtom` — GitHub personal access token (stored in `localStorage`)

---

## Common Commands

```bash
# Install dependencies
pnpm install

# Start development server (http://localhost:5173)
pnpm dev

# Type-check without emitting
pnpm typecheck

# Production build (output: dist/)
pnpm build

# Preview production build locally
pnpm preview

# Format files
pnpm fmt

# Verify formatting without writing files.
pnpm fmt:check

# lint files
pnpm lint

# Quick fix lint issues.
pnpm lint:fix

# Run E2E + unit tests (headless)
npx playwright test

# Run only unit tests (without dev server)
pnpm test:unit

# Run performance micro-benchmarks (without dev server)
pnpm test:bench

# Run a single test file
npx playwright test tests/e2e/table_verification.spec.ts

# Run tests with interactive UI
npx playwright test --ui
```

---

## Testing

All tests live in `tests/` and use **Playwright** (`e2e/`, `unit/`, and `benchmarks/`). There are no separate test runners (e.g. Vitest, Jest) in this project.

When adding or modifying features:

- Add or update the relevant `tests/e2e/*.spec.ts` or `tests/unit/*.spec.ts` file.
- Keep tests self-contained and deterministic — avoid relying on network calls.
- Run `npx playwright test` before submitting changes to ensure no regressions.

---

## Code Conventions

- **Language:** TypeScript everywhere (`.ts` / `.tsx`). Avoid plain `.js` files.
- **Imports:** Use relative imports within `src/`. No path aliases are configured.
- **Styling:** Tailwind CSS utility classes only — no custom CSS files except `src/index.css` for global resets and CSS custom properties.
- **State:** All shared state must be expressed as Jotai atoms. Avoid React context or prop-drilling for global data.
- **Performance:** Hot paths (correlation calculation, ranking) use `Float64Array` / `Int8Array` and instruction-level parallelism patterns. Document any performance-sensitive code with inline comments.
- **Accessibility:** Follow the patterns documented in `.jules/palette.md` — semantic HTML elements, ARIA labels, keyboard navigation, sufficient colour contrast.
- **No server-side code:** This is a pure client-side application. Do not introduce Node.js server code, API routes, or server-side rendering.

---

## Key Files for Common Tasks

| Task                             | Files to read / modify                                                           |
| -------------------------------- | -------------------------------------------------------------------------------- |
| Add a new chart                  | `src/components/charts/`, `src/features/correlation/`, `src/atom/dataAtom.ts`    |
| Add a new data processor         | `src/processors/{pre,enrich,post}/`                                              |
| Add a new biomarker field        | `src/data/`, `src/processors/`, `src/types/biomarker.ts`                         |
| Change state / derived data      | `src/atom/`                                                                      |
| Integrate a new external service | `src/service/`                                                                   |
| Update the data table            | `src/layout/Table.tsx`                                                           |
| Adjust correlation logic         | `src/processors/stats.ts`, `src/atom/correlationAtom.ts`                         |
| Update PhenoAge algorithm        | `src/processors/enrich/phenoAge.ts`                                              |
| Add a new data snapshot          | `src/data/` (new `YYYYMMDD.ts`), `src/data/loader.ts`                            |
| Update supplement tracking       | `src/processors/enrich/suppStack.ts`, `src/components/ui/SupplementsPopover.tsx` |
| Work with notes / annotations    | `src/types/notes.ts`, `src/features/notes/`, `src/atom/dataAtom.ts`              |
| Add or adjust UI components      | `src/components/ui/`, `src/layout/`                                              |

---

## Performance Notes

Correlation computation across many biomarkers is the main hot path. Key patterns in use:

- Pre-compute Spearman ranks once and cache in `rankedDataMapAtom`.
- Use `Float64Array` for numerical arrays and `Int8Array` for boolean/flag arrays.
- Unroll inner loops to exploit instruction-level parallelism where the benchmark shows a gain.
- Avoid creating closures or intermediate arrays inside tight loops.

---

## Accessibility Guidelines

Documented patterns are in `.jules/palette.md`. Summary:

- Use `<button>` (not `<div>` or `<span>`) for interactive elements.
- Every interactive element must have an accessible name (`aria-label` or visible text).
- Dark mode: ensure a minimum contrast ratio of 4.5:1 for normal text, 3:1 for large text.
- Keyboard focus must be visible and follow a logical tab order.

---

## Out of Scope

- Server-side rendering or API routes — the app is fully static.
- Native mobile apps — the PWA manifest provides mobile support.
- Authentication / user accounts — credentials are stored locally in `localStorage`.
