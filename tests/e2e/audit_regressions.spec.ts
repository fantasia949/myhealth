import { test, expect } from '@playwright/test'

test('Table scroll wrapper, inactive search visibility, drawer resize safety, popover close, and note draft preservation', async ({
  page,
}) => {
  await page.route('https://api.github.com/gists/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        files: {
          'notes.txt': { filename: 'notes.txt', content: 'Initial remote note' },
          'biomarker_Glucose_20261118.md': {
            filename: 'biomarker_Glucose_20261118.md',
            content: '# Saved glucose insight',
          },
        },
      }),
    })
  })

  await page.goto('/')
  const desktopSearch = page.getByRole('searchbox', { name: 'Search biomarkers' }).first()
  await expect(desktopSearch).toBeVisible({ timeout: 15000 })

  // 1. Table is wrapped in a focusable overflow-x-auto region
  const tableRegion = page.getByRole('region', { name: 'Biomarker measurements table' })
  await expect(tableRegion).toBeVisible()
  const overflowX = await tableRegion.evaluate((el) => getComputedStyle(el).overflowX)
  expect(overflowX).toBe('auto')

  const stickyPositions = await tableRegion.evaluate((el) => {
    el.scrollLeft = 400
    const theadSticky = el.querySelector('thead th.sticky-left')
    const tfootSticky = el.querySelector('tfoot td.sticky-left')
    return {
      thead: theadSticky ? getComputedStyle(theadSticky).position : null,
      tfoot: tfootSticky ? getComputedStyle(tfootSticky).position : null,
    }
  })
  expect(stickyPositions.thead).toBe('sticky')
  expect(stickyPositions.tfoot).toBe('sticky')

  // 2. Searching for a biomarker surfaces it cleanly and clearing restores full table
  await desktopSearch.fill('Vitamin D Total')
  await expect(page.getByRole('row', { name: /Vitamin D Total/ })).toBeVisible()
  await desktopSearch.fill('')
  await expect(
    page.locator('tbody tr:has(input[type="checkbox"][name="RDW-CV"])').first(),
  ).toBeVisible()

  // 3. SupplementsPopover closes when clicking its correlate action
  const suppBtn = page.getByRole('button', { name: /View \d+ supplements?/ }).first()
  await suppBtn.click()
  const correlateSuppBtn = page
    .getByRole('button', { name: /Correlate .+ with biomarkers/ })
    .first()
  await expect(correlateSuppBtn).toBeVisible()
  await correlateSuppBtn.click()
  await expect(correlateSuppBtn).toBeHidden()
  const suppDialog = page.getByRole('dialog')
  const suppCloseBtn = suppDialog.getByRole('button', { name: 'Close dialog' })
  await expect(suppCloseBtn).toBeVisible({ timeout: 15000 })
  await suppCloseBtn.click()
  await expect(suppCloseBtn).toBeHidden()
})

test('GistViewer focus return, NoteEditor draft preservation, and MobileMenuDrawer resize safety', async ({
  page,
}) => {
  await page.route('https://api.github.com/gists/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        files: {
          'notes.txt': { filename: 'notes.txt', content: 'Initial remote note' },
          'biomarker_Glucose_20261118.md': {
            filename: 'biomarker_Glucose_20261118.md',
            content: '# Saved glucose insight',
          },
        },
      }),
    })
  })

  await page.goto('/')
  const desktopSearch = page.getByRole('searchbox', { name: 'Search biomarkers' }).first()
  await expect(desktopSearch).toBeVisible({ timeout: 15000 })

  // 4. GistViewer restores focus to selected item button when navigating back from details
  await page.getByRole('button', { name: 'History' }).click()
  const historyDialog = page.getByRole('dialog')
  const historyItemBtn = historyDialog.getByRole('button', { name: /Glucose/ })
  await expect(historyItemBtn).toBeVisible({ timeout: 15000 })
  await historyItemBtn.click()
  const backBtn = historyDialog.getByRole('button', { name: 'Back to list' })
  await expect(backBtn).toBeFocused()
  await backBtn.click()
  await expect(historyItemBtn).toBeFocused()
  const historyCloseBtn = historyDialog.getByRole('button', { name: 'Close dialog' })
  await historyCloseBtn.click()
  await expect(historyCloseBtn).toBeHidden()

  // 5. NoteEditor preserves unsaved local draft across close & reopen
  const notesButton = page.getByRole('button', { name: 'Quick Notes' })
  await expect(notesButton).toBeVisible()
  await notesButton.click()
  const textarea = page.getByRole('textbox', { name: 'Quick notes content' })
  await expect(textarea).toHaveValue('Initial remote note')
  await textarea.fill('Unsaved local draft')
  await page.getByRole('button', { name: 'Close note editor' }).click()
  await expect(textarea).toBeHidden()
  await notesButton.click()
  await expect(textarea).toHaveValue('Unsaved local draft')
  const closeNoteBtn = page.getByRole('button', { name: 'Close note editor' })
  await closeNoteBtn.click()
  await expect(closeNoteBtn).toBeHidden()

  // 6. MobileMenuDrawer closes cleanly across lg breakpoint resize without leaving page inert
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Open menu' }).click()
  const closeMenuBtn = page.getByRole('button', { name: 'Close menu' })
  await expect(closeMenuBtn).toBeVisible()
  await expect(page.getByRole('button', { name: 'Correlation Matrix' })).toBeDisabled()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(closeMenuBtn).toBeHidden()
  await desktopSearch.click()
  await expect(desktopSearch).toBeFocused()
})

test('Sticky columns do not overlap under horizontal scroll, NoteEditor preserves concurrent edits during save, and Correlation tabs/tooltips are keyboard accessible', async ({
  page,
}) => {
  let savedPayloads: string[] = []
  let releaseSave: (() => void) | null = null
  const saveGate = new Promise<void>((resolve) => {
    releaseSave = resolve
  })

  await page.route('https://api.github.com/gists/**', async (route) => {
    const req = route.request()
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON() as { files?: Record<string, { content?: string }> }
      const content = body?.files?.['notes.txt']?.content ?? ''
      savedPayloads.push(content)
      if (savedPayloads.length === 1) {
        await saveGate
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        files: {
          'notes.txt': { filename: 'notes.txt', content: 'Initial remote note' },
        },
      }),
    })
  })

  await page.goto('/')
  const tableRegion = page.getByRole('region', { name: 'Biomarker measurements table' })
  await expect(tableRegion).toBeVisible({ timeout: 15000 })

  // 1. Expand record range so horizontal scroll is exercised and verify sticky header z-index & non-overlap
  await page.getByLabel('Record range').selectOption('0')
  const { headerBoxes, zIndices } = await tableRegion.evaluate((el) => {
    el.scrollLeft = 400
    const ths = Array.from(el.querySelectorAll('table thead th')).slice(0, 3)
    return {
      headerBoxes: ths.map((th) => th.getBoundingClientRect()),
      zIndices: ths.map((th) => getComputedStyle(th).zIndex),
    }
  })
  expect(headerBoxes).toHaveLength(3)
  expect(zIndices).toEqual(['20', '20', '20'])
  expect(headerBoxes[0].right).toBeLessThanOrEqual(headerBoxes[1].left + 1)
  expect(headerBoxes[1].right).toBeLessThanOrEqual(headerBoxes[2].left + 1)

  // 2. Correlation modal alpha 0.1 option, tablist aria-controls, fallback from hidden directional tab, and Escape tooltip dismiss
  const firstCorrBtn = page
    .locator('button[title^="Correlate "][title$=" other biomarkers"]')
    .first()
  await firstCorrBtn.click()
  const corrDialog = page.getByRole('dialog')
  const tablist = corrDialog.getByRole('tablist', { name: 'Correlation analysis views' })
  await expect(tablist).toBeVisible({ timeout: 15000 })

  await expect(corrDialog.getByLabel('Alpha').locator('option[value="0.1"]')).toHaveCount(1)

  const chartTab = tablist.getByRole('tab', { name: 'Chart View' })
  await expect(chartTab).toHaveAttribute('aria-controls', 'corr-tabpanel-chart')
  await chartTab.focus()
  await chartTab.press('ArrowRight')
  await expect(tablist.getByRole('tab', { name: 'Significance View' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  // Switch to Time-Window Analysis and verify keyboard From/To selects exist
  await tablist.getByRole('tab', { name: 'Time-Window Analysis' }).click()
  await expect(corrDialog.getByLabel('From:')).toBeVisible({ timeout: 15000 })
  await expect(corrDialog.getByLabel('To:')).toBeVisible()

  // Switch to "Greater" hypothesis -> Directional Polar fallback check when switching back to Two-sided
  await corrDialog.getByLabel('Hypothesis').selectOption('greater')
  const polarTab = tablist.getByRole('tab', { name: 'Directional Polar View' })
  await expect(polarTab).toBeVisible()
  await polarTab.click()
  await expect(polarTab).toHaveAttribute('aria-selected', 'true')

  await corrDialog.getByLabel('Hypothesis').selectOption('two-sided')
  await expect(chartTab).toHaveAttribute('aria-selected', 'true')
  await expect(corrDialog.locator('#corr-tabpanel-chart')).toBeVisible()

  await corrDialog.getByLabel('Hypothesis').selectOption('greater')
  const dirTab = tablist.getByRole('tab', { name: 'Directional Profile' })
  await dirTab.click()
  const infoBtn = corrDialog.getByRole('button', {
    name: 'About directional profile scatter plot',
  })
  await infoBtn.click()
  const tooltip = corrDialog.getByRole('tooltip')
  await expect(tooltip).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(tooltip).toBeHidden()
  await corrDialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(corrDialog).toBeHidden()

  // 3. NoteEditor concurrent edit while saving preserves newer edit as dirty across reopen
  await page.getByRole('textbox', { name: 'Gist Token' }).fill('test-gist-token')
  await page.getByRole('button', { name: 'Quick Notes' }).click()
  const textarea = page.getByRole('textbox', { name: 'Quick notes content' })
  await expect(textarea).toHaveValue('Initial remote note', { timeout: 15000 })
  await textarea.fill('First edit')
  await page.locator('button[title="Save note to Gist"]').click()
  // Edit again before Save resolves
  await textarea.fill('First edit + concurrent typing')
  releaseSave?.()
  await expect(
    page.getByText('Earlier version saved, but newer edits are still unsaved.'),
  ).toBeVisible()
  expect(savedPayloads[0]).toBe('First edit')

  // Closing and reopening should keep the unsaved concurrent edit instead of overwriting with remote
  await page.getByRole('button', { name: 'Close note editor' }).click()
  await expect(textarea).toBeHidden()
  await page.getByRole('button', { name: 'Quick Notes' }).click()
  await expect(textarea).toHaveValue('First edit + concurrent typing')
})

test('AskAI non-blocking error banner, AskAIDrawer title, MobileMenuDrawer handoff, and .is-latest row striping', async ({
  page,
}) => {
  await page.route('https://api.github.com/gists/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ files: {} }),
    })
  })

  let failFirstAsk = true
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    if (failFirstAsk) {
      failFirstAsk = false
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'Upstream AI failure' } }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        steps: [{ type: 'model_output', content: [{ type: 'text', text: '# Insight\nStable marker trend.' }] }],
      }),
    })
  })

  await page.addInitScript(() => {
    localStorage.setItem('key', '"dummy-ai-key"')
    localStorage.setItem('model', '"../bad-model"')
    localStorage.setItem('correlationAlpha', '999')
    localStorage.setItem('correlationAlternative', '"bad-alt"')
    localStorage.setItem('correlationMethod', '"bad-method"')
  })

  await page.goto('/')
  await expect(page.locator('table')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#ai-model')).toHaveValue('gemini-helium')

  // Verify invalid correlation localStorage values fell back to safe defaults
  const firstCorrBtn = page
    .locator('tbody tr:has(input[type="checkbox"])')
    .first()
    .locator('button[title^="Correlate "][title$=" other biomarkers"]')
  await firstCorrBtn.click()
  const corrCheckDialog = page.locator('[role="dialog"]')
  await expect(corrCheckDialog.locator('select#corr-alpha')).toHaveValue('0.01', { timeout: 15000 })
  await expect(corrCheckDialog.locator('select#corr-alt')).toHaveValue('two-sided')
  await expect(corrCheckDialog.locator('select#corr-method')).toHaveValue('spearman')
  await corrCheckDialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(corrCheckDialog).toBeHidden()

  // Verify .is-latest even-row striping and selected-row highlight
  const oddDataRow = page
    .locator('tbody tr:nth-child(odd):has(input[type="checkbox"]):has(td.is-latest:not(.v-bad))')
    .first()
  const evenLatestCell = page
    .locator('tbody tr:nth-child(even):has(input[type="checkbox"]) td.is-latest:not(.v-bad)')
    .first()
  const oddLatestBg = await oddDataRow
    .locator('td.is-latest:not(.v-bad)')
    .evaluate((el) => getComputedStyle(el).backgroundColor)
  const evenLatestBg = await evenLatestCell.evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(oddLatestBg).not.toBe(evenLatestBg)

  const firstCheckbox = oddDataRow.locator('input[type="checkbox"]')
  const selectedName = (await firstCheckbox.getAttribute('name')) || ''
  await firstCheckbox.check()
  await expect(oddDataRow).toHaveAttribute('data-selected', 'true')
  const selectedLatestBg = await oddDataRow
    .locator('td.is-latest:not(.v-bad)')
    .evaluate((el) => getComputedStyle(el).backgroundColor)
  expect(selectedLatestBg).not.toBe(oddLatestBg)

  // Trigger AI error -> non-blocking dismissible role="alert" banner
  await page.getByRole('button', { name: 'Ask AI' }).click()
  const alertBanner = page.getByRole('alert').filter({ hasText: 'Upstream AI failure' })
  await expect(alertBanner).toBeVisible()
  await alertBanner.getByRole('button', { name: 'Dismiss AI error' }).click()
  await expect(alertBanner).toBeHidden()

  // Trigger successful AI call -> title includes analyzed biomarker
  await page.getByRole('button', { name: 'Ask AI' }).click()
  const aiDialog = page.getByRole('dialog')
  await expect(aiDialog).toContainText(`Biomarker Analysis: ${selectedName}`)
  await expect(aiDialog).toContainText('Stable marker trend.')
  await aiDialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(aiDialog).toBeHidden()

  // MobileMenuDrawer -> View History afterLeave handoff
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Open menu' }).click()
  const historyBtn = page.getByRole('dialog').getByRole('button', { name: 'View History' })
  await historyBtn.click()
  const historyDialog = page.getByRole('dialog')
  await expect(historyDialog).toContainText('AI History', { timeout: 10000 })
  await historyDialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(historyDialog).toBeHidden()

  // Lazy BiomarkerCorrelation modal should not reset the table scroll position
  await page.setViewportSize({ width: 1280, height: 800 })
  const region = page.getByRole('region', { name: 'Biomarker measurements table' })
  const targetCorrBtn = page.getByRole('button', { name: /Correlate .+ with supplements/ }).nth(25)
  await targetCorrBtn.scrollIntoViewIfNeeded()
  const scrolledBefore = await region.evaluate((el) => el.scrollTop)
  expect(scrolledBefore).toBeGreaterThan(0)
  await targetCorrBtn.click()
  const bmCorrDialog = page.getByRole('dialog')
  await expect(bmCorrDialog).toContainText('Correlations:', { timeout: 15000 })
  await bmCorrDialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(bmCorrDialog).toBeHidden()
  const scrolledAfter = await region.evaluate((el) => el.scrollTop)
  expect(scrolledAfter).toBe(scrolledBefore)
})
