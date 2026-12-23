# Charts Documentation

This document provides an overview of all implemented charts in the application. It details the name, UI and code locations, purpose, and technical specifications for each chart component.

## Table of Contents

1. [Chart Palette (Base Definitions)](#chart-palette-base-definitions)
2. [BiomarkerCorrelationBumpChart](#biomarkercorrelationbumpchart)
3. [BiomarkerCorrelationGraph](#biomarkercorrelationgraph)
4. [BoxplotChart](#boxplotchart)
5. [CorrelationChordDiagram](#correlationchorddiagram)
6. [FocusedCorrelationChart](#focusedcorrelationchart)
7. [HistogramChart](#histogramchart)
8. [LineChart](#linechart)
9. [RadarChart](#radarchart)
10. [ScatterChart](#scatterchart)
11. [SupplementCorrelationGraph](#supplementcorrelationgraph)
12. [SystemClustering](#systemclustering)
13. [CorrelationHeatmap](#correlationheatmap)
14. [KeystoneCentralityScatter](#keystonecentralityscatter)
15. [DirectionalCorrelationScatter](#directionalcorrelationscatter)
16. [CorrelationPolarScatter](#correlationpolarscatter)
17. [CorrelationVolcanoPlot](#correlationvolcanoplot)
18. [LongitudinalRankParallel (Evolution Matrix)](#longitudinalrankparallel-evolution-matrix)
19. [LocalCorrelationBrushLine (Longitudinal Statistical Significance Brush)](#localcorrelationbrushline-longitudinal-statistical-significance-brush)
20. [RankScatterMatrix](#rankscattermatrix)

---

## Chart Palette (Base Definitions)

**Locations in UI:** N/A (Helper)
**Locations in code file:** `src/config/chartPalette.ts`
**Purpose:** Not a standalone chart component, but a foundational file exporting shared chart configurations, specifically the `CHART_PALETTE` array used across multiple visualizations to ensure consistent dark-mode theming.
**Technical info:**

- **Chart Type:** N/A
- **Data/Atom:** Exports `CHART_PALETTE`.

---

## BiomarkerCorrelationBumpChart

**Locations in UI:** Biomarker Correlation Modal (`BiomarkerCorrelation.tsx`)
**Locations in code file:** `src/features/correlation/biomarker-supplements/BiomarkerCorrelationBumpChart.tsx`
**Purpose:** A specialized bump chart displaying the correlation ranking between a target biomarker and various supplements/factors over time. It visually tracks how the correlation rank changes across different time windows.
**Technical info:**

- **Chart Type:** `line` (styled as a bump chart with rankings)
- **Data/Atom:** Props: `targetBiomarker: string`, `correlations: CorrelationResult[]`, `noteValues: NoteRecord[]`.

---

## BiomarkerCorrelationGraph

**Locations in UI:** Biomarker Correlation Modal (`BiomarkerCorrelation.tsx`)
**Locations in code file:** `src/features/correlation/biomarker-supplements/BiomarkerCorrelationGraph.tsx`
**Purpose:** A force-directed network graph showing the correlation strength between a specific target biomarker and other related factors. Node size and edge thickness represent the absolute correlation magnitude (rho), while colors represent positive (emerald) vs negative (red) correlations.
**Technical info:**

- **Chart Type:** `graph` (force layout)
- **Data/Atom:** Props: `biomarkerId: string`, `correlations: CorrelationResult[]`.

---

## BoxplotChart

**Locations in UI:** Table Row Expansion (Data Grid)
**Locations in code file:** `src/components/charts/BoxplotChart.tsx`
**Purpose:** A standard boxplot visualization for a single continuous variable. Analyzes the distribution, central tendency, and outliers of a specific biomarker's values across all recorded timepoints.
**Technical info:**

- **Chart Type:** `boxplot` (custom `prepareBoxplotData` implementation)
- **Data/Atom:** Props: `name: string`, `values: (number | string | null | undefined)[]`. Consumes `dataMapAtom`.

---

## CorrelationChordDiagram

**Locations in UI:** Main View (Dashboard)
**Locations in code file:** `src/features/correlation/views/CorrelationChordDiagram.tsx`
**Purpose:** A circular layout graph (chord-style diagram) displaying global correlations across all tracked biomarkers simultaneously. Allows users to see the entire network of relationships, with edge thickness denoting correlation strength.
**Technical info:**

- **Chart Type:** `graph` (circular layout)
- **Data/Atom:** Directly consumes Jotai atoms: `visibleDataAtom`, `correlationAlphaAtom`, `correlationAlternativeAtom`, `correlationMethodAtom`, `correlationAdjustmentAtom` (FDR/BH correction applied before the alpha filter).

---

## FocusedCorrelationChart

**Locations in UI:** Correlation Modal (`Correlation.tsx`)
**Locations in code file:** `src/features/correlation/biomarker-to-biomarker/FocusedCorrelationChart.tsx`
**Purpose:** A horizontal bar chart displaying the strongest positive and negative correlations for a given context. It dynamically scales the opacity of bars based on statistical significance (p-value compared to an alpha threshold).
**Technical info:**

- **Chart Type:** `bar` (horizontal layout)
- **Data/Atom:** Props: `correlations: Array<[string, number, number, number]>`, `alpha: number`.

---

## HistogramChart

**Locations in UI:** Table Row Expansion (Data Grid)
**Locations in code file:** `src/components/charts/HistogramChart.tsx`
**Purpose:** A histogram visualization that buckets continuous biomarker data into frequency bins using Sturges' rule (clamped to 2–12 bins). Helps understand the frequency distribution and density of a biomarker's values.
**Technical info:**

- **Chart Type:** `bar` (custom `computeHistogramBins` bucketing)
- **Data/Atom:** Props: `name: string`, `values: (number | string | null | undefined)[]`. Consumes `dataMapAtom`.

---

## LineChart

**Locations in UI:** Table Row Expansion (Data Grid)
**Locations in code file:** `src/components/charts/LineChart.tsx`
**Purpose:** A single-series line chart with optional background mark areas to highlight specific target ranges or safe zones. Shows the trend of a single biomarker over time, overlaying a visual "optimal range" band.
**Technical info:**

- **Chart Type:** `line` (with `markArea` and optional supplement-change `markLine`)
- **Data/Atom:** Props: `name: string`, `values: (number | string | null | undefined)[]`, `rangeStr?: string`. Consumes `dataMapAtom`, `suppChangeDatesAtom`.

---

## RadarChart

**Locations in UI:** Main View (Dashboard)
**Locations in code file:** `src/components/charts/RadarChart.tsx`
**Purpose:** A radar (spider) chart displaying multiple variables on a radial grid. Used for comparing a snapshot of multiple related biomarkers or system health scores against each other at a specific point in time.
**Technical info:**

- **Chart Type:** `radar`
- **Data/Atom:** Props: `data: BioMarker[]`, `tag: string`.

---

## ScatterChart

**Locations in UI:** Main View (Dashboard)
**Locations in code file:** `src/components/charts/ScatterChart.tsx`
**Purpose:** A multi-series scatter plot that plots distinct data points over time. Useful for visualizing sparse data, specific measurement events, or comparing exact measurement timing without interpolating lines between points.
**Technical info:**

- **Chart Type:** `scatter` (with optional supplement-change `markLine`)
- **Data/Atom:** Prop: `keys: string[]` (Array of biomarker names to plot). Consumes `dataMapAtom`, `suppChangeDatesAtom`.

---

## SupplementCorrelationGraph

**Locations in UI:** Supplement Correlation Modal (`SupplementCorrelation.tsx`)
**Locations in code file:** `src/features/correlation/supplement-biomarkers/SupplementCorrelationGraph.tsx`
**Purpose:** A force-directed network graph visualizing the strongest correlations between a specific supplement and various biomarkers. Node size and line width scale with correlation strength, highlighting key relationships.
**Technical info:**

- **Chart Type:** `graph` (force layout)
- **Data/Atom:** Props: `supplementName: string`, `correlations: CorrelationResult[]`, `method?: 'spearman' | 'pearson'`.

---

## SystemClustering

**Locations in UI:** Modal Overlay (Triggered from Analyze menu)
**Locations in code file:** `src/features/analysis/SystemClustering.tsx`
**Purpose:** A deterministic k-means scatter plot that clusters historical blood draws into distinct physiological phases by comparing the Optimality Index (percentage of markers within optimal range) of two selectable biological systems.
**Technical info:**

- **Chart Type:** `scatter` (with piecewise `visualMap` phase coloring and `deterministicKMeans`)
- **Data/Atom:** Props: `isOpen: boolean`, `onClose: () => void`. Directly consumes Jotai atoms: `notesAtom`, `nonInferredDataAtom`.

---

## CorrelationHeatmap

**Locations in UI:** Main View (Dashboard) via "Correlation Matrix" toggle when a tag filter is active
**Locations in code file:** `src/features/correlation/views/CorrelationHeatmap.tsx`
**Purpose:** A pairwise correlation matrix heatmap for all currently visible biomarkers, supporting toggling between correlation strength (`rho`) and statistical significance (`p-value`).
**Technical info:**

- **Chart Type:** `heatmap`
- **Data/Atom:** Directly consumes Jotai atoms: `visibleDataAtom`, `correlationAlphaAtom`, `correlationAlternativeAtom`, `correlationMethodAtom`, `correlationAdjustmentAtom` (FDR/BH correction applied before the alpha filter).

---

## KeystoneCentralityScatter

**Locations in UI:** Correlation Modal (`Correlation.tsx`) via "Prioritization View" toggle
**Locations in code file:** `src/features/correlation/biomarker-to-biomarker/KeystoneCentralityScatter.tsx`
**Purpose:** A scatter plot designed to identify "keystone" vulnerabilities—biomarkers that are both highly volatile/abnormal and strongly coupled to the rest of the systemic network. The X-axis represents the biomarker's average absolute correlation (centrality) with all other biomarkers, and the Y-axis is its historical out-of-range frequency. Prioritizing interventions on biomarkers in the top-right quadrant could yield cascading health benefits.
**Technical info:**

- **Chart Type:** `scatter`
- **Data/Atom:** Prop: `target: string`. Directly consumes Jotai atoms: `keystoneCentralityAtom`, `correlationMethodAtom`.

---

## DirectionalCorrelationScatter

**ECharts Type:** `scatter` (Profile Scatter Matrix Subset)
**File:** `src/features/correlation/biomarker-to-biomarker/DirectionalCorrelationScatter.tsx`
**Purpose:** Visualizes asymmetric, directional limits and boundary-conditional relationships between a target biomarker and its correlates. It plots raw values of the Target Biomarker (X-axis) against a Selected Correlated Biomarker (Y-axis), allowing users to uncover physiological feedback loops (e.g., "Biomarker A only drags Biomarker B down when it crosses a certain threshold").
**Key Features:**

- Target and Selected average `markLine` reference lines to divide data into quadrants.
- Tooltip describing individual observations.
- Dropdown selector to switch between different top-correlated biomarkers for the given directional alternative hypothesis ('less' or 'greater').

**Dependencies:** Relies on `dataMapAtom` and correlation scores to determine the active directionality and identify the top correlations.

---

## CorrelationPolarScatter

**ECharts Type:** `scatter` (Polar Coordinate System)
**File:** `src/features/correlation/biomarker-to-biomarker/CorrelationPolarScatter.tsx`
**Purpose:** Visualizes correlation directionality and significance by mapping pairwise correlations in a polar space. Separates biomarkers that move together from those that move inversely, providing a comprehensive clustering overview of physiological interactions.
**Key Features:**

- **Magnitude Mapping:** Radius corresponds to the absolute correlation coefficient.
- **Directionality/Significance Mapping:** Angle represents the sign of correlation (0-90° for positive, 180-270° for negative) and relative significance (p-value).
- Custom rich tooltip displaying Coefficient, P-Value, Radius, and Angle.

**Data/Atom:** Props: `correlations: [string, number, number][]`, `target: string`, `alpha: number`.

---

## CorrelationVolcanoPlot

**Locations in UI:** Correlation Modal (`Correlation.tsx`) via "Significance View" tab
**Locations in code file:** `src/features/correlation/biomarker-to-biomarker/CorrelationVolcanoPlot.tsx`
**Purpose:** A volcano plot comparing correlation coefficient (X-axis) against $-\log_{10}(p\text{-value})$ (Y-axis) with an alpha significance threshold line to quickly separate strong, statistically robust couplings from noise.
**Technical info:**

- **Chart Type:** `scatter`
- **Data/Atom:** Props: `correlations: Array<[string, number, number, number]>`, `alpha: number`.

---

## LongitudinalRankParallel (Evolution Matrix)

**Locations in UI:** Main View (Dashboard) via "Evolution Matrix" toggle in Analyze menu
**Locations in code file:** `src/components/charts/LongitudinalRankParallel.tsx`
**Purpose:** An ECharts Parallel Coordinates visualization tracking the longitudinal evolution of Spearman rank percentiles over time for the top 10 most volatile biomarkers (ranked by Coefficient of Variation, CV = SD / Mean). It reveals rank inversions and shifting physiological dynamics across historical measurement dates.
**Key Features:**

- **Parallel Axis Layout:** Each vertical axis represents a measurement date in chronological order.
- **Spearman Rank Percentiles:** Converts non-inferred historical ranks into 0–100% percentiles (0% / Low at the bottom, 100% / High at the top).
- **Interactive Tooltip:** Shows biomarker name, percentile rank, and raw numerical value for each date.

**Data/Atom:** Directly consumes Jotai atoms: `nonInferredDataAtom`, `rankedDataMapAtom`.

---

## LocalCorrelationBrushLine (Longitudinal Statistical Significance Brush)

**Locations in UI:** Correlation Modal (`Correlation.tsx`) via "Time-Window Analysis" tab
**Locations in code file:** `src/features/correlation/biomarker-to-biomarker/LocalCorrelationBrushLine.tsx`
**Purpose:** A dual time-series line chart equipped with an ECharts interactive brush tool (`lineX`) allowing users to drag and isolate arbitrary historical time windows. Unlike all-time static correlation averages, it computes local Spearman/Pearson correlation strictly over the brushed window, highlighting statistically significant windows ($p \le \alpha$) with an ECharts `markArea` highlight and displaying a live summary badge (local $\rho$, $p$-value, sample size $N$, and significance status).
**Key Features:**

- **Interactive Time-Window Brush:** Allows horizontal brush selection across timeline dates.
- **Dynamic Secondary Biomarker Selector:** Lets the user pick any candidate biomarker to compare against the primary target, defaulting to the top correlate.
- **Spearman Rank Trajectories:** Plots dual rank trajectories over time (`formattedLabels`).
- **Live Local Statistical Calculation:** Dynamically evaluates local correlation ($r$ or $\rho$) and $p$-value over the selected window vs full timeline.

**Data/Atom:** Props: `target: string`. Directly consumes Jotai atoms: `rankedDataMapAtom`, `dataMapAtom`, `nonInferredDataAtom`, `correlationAlphaAtom`, `correlationMethodAtom`, `correlationAlternativeAtom`.

---

## RankScatterMatrix

**Locations in UI:** Main View (Dashboard) when 2–5 biomarkers are selected and visualized
**Locations in code file:** `src/components/charts/RankScatterMatrix.tsx`
**Purpose:** A multi-variable scatter plot matrix comparing Spearman ranks across 2 to 5 selected biomarkers simultaneously.
**Technical info:**

- **Chart Type:** `scatter` (multi-grid SPLOM)
- **Data/Atom:** Prop: `keys: string[]`. Directly consumes `rankedDataMapAtom`.
