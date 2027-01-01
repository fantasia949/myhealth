# Vermeulen Free Testosterone (cFT) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add calculated Free Testosterone (`Free Testosterone - cFT`) using the Vermeulen (1999) mass-action formula from `Testosterone`, `SHBG`, and `Albumin` into the enrichment pipeline.

**Architecture:** Add a pure helper module `src/processors/enrich/vermeulen.ts` mirroring `phenoAge.ts`, wire a new recipe into `src/processors/enrich/inferData.ts` with unit-aware conversion to molar concentrations (`mol/L`), and add `5-Hormone` tagging, description, and reference range metadata in `src/processors/post/`.

**Tech Stack:** TypeScript, Playwright unit test runner (`pnpm test:unit`).

## Global Constraints

- `inferData.ts` runs after `convertUnit.ts`, so `Testosterone` arrives in `ng/dL` (`nmol/L * 28.85`), `Albumin` arrives in `g/dL` (`g/L / 10`), and `SHBG` remains in `nmol/L`.
- Output name: `'Free Testosterone - cFT'`, unit: `'pmol/L'`, formatted to 1 decimal place.
- Tag: `'5-Hormone'`.
- Reference range: `[170, 690]` (`pmol/L`).
- Vermeulen (1999) constants: $K_t = 1 \times 10^9\text{ L/mol}$, $K_a = 3.6 \times 10^4\text{ L/mol}$, $M_{\text{Alb}} = 69{,}000\text{ g/mol}$.
- Return `NaN` for invalid/non-finite/negative inputs or zero/negative testosterone/albumin.

## Review Focus

- Unit mismatch when `Testosterone` is `ng/dL` vs `nmol/L` and `Albumin` is `g/dL` vs `g/L`: verify unit-aware conversion handles both.
- Missing `SHBG` periods (e.g. older draws without SHBG): must emit `null` rather than `NaN`.
- Boundary inputs (`T = 0`, negative values, `SHBG = 0`): `SHBG = 0` is mathematically valid (all T bound to albumin/free), negative values and `NaN` must return `NaN`.
- `inferData.ts` integration produces unit `'pmol/L'` and tag `'5-Hormone'` with description and range `[170, 690]`.

---

### Task 1: Add `vermeulen.ts` and unit tests

**Files:**

- Create: `src/processors/enrich/vermeulen.ts`
- Create: `tests/unit/vermeulen.spec.ts`

**Interfaces:**

- Produces:

  ```ts
  export function getFreeTestosteroneVermeulen(
    testosterone: number | string,
    shbg: number | string,
    albumin: number | string,
    units?: {
      testosteroneUnit?: string
      albuminUnit?: string
      shbgUnit?: string
    },
  ): number
  ```

  Returns cFT in `pmol/L`, or `NaN` for invalid inputs.

- [ ] **Step 1: Write failing unit tests in `tests/unit/vermeulen.spec.ts`**
      Cover molar inputs (`nmol/L`, `nmol/L`, `g/L`), post-`convertUnit` inputs (`ng/dL`, `nmol/L`, `g/dL`), `SHBG = 0`, and invalid/negative/`NaN` inputs.
- [ ] **Step 2: Run `pnpm test:unit tests/unit/vermeulen.spec.ts` to verify failure**
- [ ] **Step 3: Implement `src/processors/enrich/vermeulen.ts`**
- [ ] **Step 4: Run `pnpm test:unit tests/unit/vermeulen.spec.ts` to verify pass**

### Task 2: Integrate into `inferData.ts` and post-processors

**Files:**

- Modify: `src/processors/enrich/inferData.ts`
- Modify: `src/processors/post/tag.ts`
- Modify: `src/processors/post/description.ts`
- Modify: `src/processors/post/range.ts`
- Modify: `tests/unit/vermeulen.spec.ts`

- [ ] **Step 1: Add integration test to `tests/unit/vermeulen.spec.ts`**
      Verify `inferData` outputs `'Free Testosterone - cFT'` with unit `'pmol/L'`, `null` when `SHBG` is missing, and proper value when all 3 markers are present; verify `tag`, `description`, and `range` post-processors attach `'5-Hormone'`, description, and `'170 - 690'`.
- [ ] **Step 2: Run test to verify failure**
- [ ] **Step 3: Update `inferData.ts`, `tag.ts`, `description.ts`, and `range.ts`**
- [ ] **Step 4: Run `pnpm test:unit` and `pnpm typecheck` to verify all checks pass**
