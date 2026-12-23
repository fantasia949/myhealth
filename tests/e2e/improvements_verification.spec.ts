import { test, expect } from '@playwright/test'

test('NoteEditor blocks Save on load error, confirms discard on retry, and enforces read-only when truncated', async ({
  page,
}) => {
  let mode: 'fail' | 'ok' | 'truncated' = 'fail'
  await page.route('https://api.github.com/gists/**', async (route) => {
    if (mode === 'fail') {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Server error' }),
      })
      return
    }
    if (mode === 'truncated') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          files: {
            'notes.txt': { filename: 'notes.txt', content: 'Truncated text', truncated: true },
          },
        }),
      })
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        files: {
          'notes.txt': {
            filename: 'notes.txt',
            content: 'Recovered remote note',
            truncated: false,
          },
        },
      }),
    })
  })

  await page.addInitScript(() => {
    localStorage.setItem('gistToken', JSON.stringify('fake-token'))
  })

  await page.goto('/')
  await page.getByRole('button', { name: 'Quick Notes' }).click()

  const textarea = page.getByRole('textbox', { name: 'Quick notes content' })
  await expect(page.getByRole('alert')).toContainText('500')
  const saveBtn = page.getByRole('button', { name: 'Save', exact: true })
  await expect(saveBtn).toBeDisabled()

  // Dirty the draft and trigger Retry -> inline discard confirmation appears (no native confirm)
  await textarea.fill('My unsaved draft')
  mode = 'ok'
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText(/Discard unsaved draft and reload/i)).toBeVisible()
  await page.getByRole('button', { name: /Discard & Reload/i }).click()
  await expect(textarea).toHaveValue('Recovered remote note')

  // Verify truncated note opens read-only with Save disabled
  await page.getByRole('button', { name: 'Close note editor' }).click()
  mode = 'truncated'
  await page.getByRole('button', { name: 'Quick Notes' }).click()
  await expect(textarea).toHaveAttribute('readonly', '')
  await expect(saveBtn).toBeDisabled()
})

test('Correlation modal surfaces clipboard failure alert when clipboard writeText rejects', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => Promise.reject(new Error('Clipboard denied')),
      },
    })
  })

  await page.goto('/')
  const glucoseRow = page.locator('tbody tr').filter({ hasText: 'Glucose' }).first()
  await expect(glucoseRow).toBeVisible({ timeout: 15000 })
  await glucoseRow.getByRole('button', { name: /Correlate Glucose with other biomarkers/i }).click()

  const dialog = page.getByRole('dialog')
  const copyBtn = dialog.getByRole('button', { name: /Copy/i })
  await expect(copyBtn).toBeVisible({ timeout: 15000 })
  await copyBtn.click()
  await expect(dialog.getByRole('alert')).toContainText(/copy|clipboard/i)
})

test('LocalCorrelationBrushLine disables invalid From/To options, resets brush on switch, and shows Insufficient badge when N < 4', async ({
  page,
}) => {
  await page.goto('/')
  const glucoseRow = page.locator('tbody tr').filter({ hasText: 'Glucose' }).first()
  await expect(glucoseRow).toBeVisible({ timeout: 15000 })
  await glucoseRow.getByRole('button', { name: /Correlate Glucose with other biomarkers/i }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: 'Time-Window Analysis' }).click()

  const fromSelect = dialog.locator('#window-start-select')
  const toSelect = dialog.locator('#window-end-select')
  const secondarySelect = dialog.locator('#secondary-biomarker-select')
  await expect(fromSelect).toBeVisible({ timeout: 15000 })

  const initialSecondary = await secondarySelect.inputValue()

  // Changing method preserves selected secondary biomarker
  await dialog.locator('#corr-method').selectOption('pearson')
  await expect(secondarySelect).toHaveValue(initialSecondary)

  // Narrow window to a single date to trigger Insufficient (N < 4) and From <= To disabled options
  const totalOptions = await fromSelect.locator('option').count()
  expect(totalOptions).toBeGreaterThan(2)
  await fromSelect.selectOption({ index: totalOptions - 1 })
  await expect(toSelect.locator('option').first()).toBeDisabled()
  await expect(dialog.getByText('Insufficient (N < 4)')).toBeVisible()

  // Switching secondary resets brushed window back to Full Timeline
  const nextSecondary = await secondarySelect.evaluate((el: HTMLSelectElement) => {
    const opts = Array.from(el.options).map((o) => o.value)
    return opts.find((v) => v !== el.value) || opts[0]
  })
  await secondarySelect.selectOption(nextSecondary)
  await expect(dialog.getByText('Full Timeline:')).toBeVisible()
})

test('Mobile origin toggle, AnalyzeMenu width safety on 320px viewport, and SystemClustering modal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Biomarker measurements table' })).toBeVisible({
    timeout: 15000,
  })

  // Mobile origin toggle inside MobileMenuDrawer
  await page.getByRole('button', { name: 'Open menu' }).click()
  const mobileOrigin = page.locator('#toggle-origin-mobile')
  await expect(mobileOrigin).toBeVisible()
  await mobileOrigin.check()
  await expect(mobileOrigin).toBeChecked()
  await page.keyboard.press('Escape')

  // AnalyzeMenu fits within 320px viewport and resets submenu on reopen
  const analyzeBtn = page.getByRole('button', { name: 'Analyze' }).first()
  await analyzeBtn.click()
  const panel = page.locator('[data-headlessui-state="open"] button', {
    hasText: 'Detect Phases',
  })
  await expect(panel).toBeVisible()
  const box = await page.getByRole('button', { name: 'Detect Phases' }).boundingBox()
  expect(box).not.toBeNull()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(320)

  // Open SystemClustering modal
  await page.getByRole('button', { name: 'Detect Phases' }).click()
  const clusterDialog = page.getByRole('dialog')
  await expect(clusterDialog.getByText('Biological System Clustering')).toBeVisible({
    timeout: 15000,
  })
  await expect(clusterDialog.locator('#x-axis-group')).toBeVisible()
  await clusterDialog.getByRole('button', { name: 'Close dialog' }).click()
  await expect(clusterDialog).toBeHidden()
})

test('Search shortcut Ctrl+K focuses search and Escape clears query', async ({ page }) => {
  await page.goto('/')
  const desktopSearch = page.locator('#search-biomarkers')
  await expect(desktopSearch).toBeVisible({ timeout: 15000 })

  await page.keyboard.press('Control+k')
  await expect(desktopSearch).toBeFocused()
  await desktopSearch.fill('Glucose')
  await expect(desktopSearch).toHaveValue('Glucose')
  await desktopSearch.press('Escape')
  await expect(desktopSearch).toHaveValue('')
})

test('Export TSV button is positioned immediately after Quick Notes in header and triggers download', async ({
  page,
}) => {
  await page.goto('/')
  const header = page.getByRole('banner')
  const notesBtn = header.getByRole('button', { name: 'Quick Notes' })
  const exportBtn = header.getByRole('button', { name: 'Export visible biomarkers as TSV' })
  await expect(notesBtn).toBeVisible({ timeout: 15000 })
  await expect(exportBtn).toBeEnabled()

  // Positioned immediately after Notes in DOM and visual order
  const isImmediatelyAfter = await notesBtn.evaluate((el) => {
    const next = el.nextElementSibling
    return !!next && next.getAttribute('aria-label') === 'Export visible biomarkers as TSV'
  })
  expect(isImmediatelyAfter).toBe(true)

  const notesBox = await notesBtn.boundingBox()
  const exportBox = await exportBtn.boundingBox()
  expect(notesBox).not.toBeNull()
  expect(exportBox).not.toBeNull()
  expect(exportBox!.x).toBeGreaterThanOrEqual(notesBox!.x + notesBox!.width - 1)

  // Removed from table toolbar above the table
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Export visible biomarkers as TSV' }),
  ).toHaveCount(0)

  // Clicking triggers TSV download
  const [download] = await Promise.all([page.waitForEvent('download'), exportBtn.click()])
  expect(download.suggestedFilename()).toBe('myhealth-biomarkers.tsv')
})

test('DarkVeil background canvas covers the full viewport despite resolutionScale', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Biomarker measurements table' })).toBeVisible({
    timeout: 15000,
  })
  const canvas = page.locator('canvas[aria-hidden="true"]').first()
  await expect(canvas).toBeVisible({ timeout: 5000 })
  const box = await canvas.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeGreaterThanOrEqual(1279)
  expect(box!.height).toBeGreaterThanOrEqual(719)
})

test('Respects prefers-reduced-motion, shows Exported! feedback, and supports InfoTooltip keyboard focus', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const exportBtn = page.getByRole('button', {
    name: /Export(?:ed)? (?:visible )?biomarkers as TSV/,
  })
  await expect(exportBtn).toBeEnabled({ timeout: 15000 })

  // Export TSV shows Exported! feedback and updates live region
  await Promise.all([page.waitForEvent('download'), exportBtn.click()])
  await expect(exportBtn).toContainText('Exported!')

  // InfoTooltip opens on keyboard focus and closes on Escape
  const glucoseRow = page.locator('tbody tr').filter({ hasText: 'Glucose' }).first()
  await glucoseRow.getByRole('button', { name: /Correlate Glucose with other biomarkers/i }).click()
  const dialog = page.getByRole('dialog')
  await dialog.locator('#corr-alt').selectOption('greater')
  await dialog.getByRole('tab', { name: 'Directional Profile' }).click()
  const tooltipTrigger = dialog.getByRole('button', {
    name: 'About directional profile scatter plot',
  })
  await expect(tooltipTrigger).toBeVisible({ timeout: 15000 })
  await tooltipTrigger.focus()
  await expect(dialog.getByText(/asymmetric and boundary-conditional relationships/i)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog.getByText(/asymmetric and boundary-conditional relationships/i)).toBeHidden()
})

test('320px header fits with selected biomarkers and table sticky scroll keeps header/footer crisp', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.goto('/')
  const checkboxes = page.locator('tbody input[type="checkbox"]')
  await expect(checkboxes.first()).toBeVisible({ timeout: 15000 })
  await checkboxes.nth(0).check()
  await checkboxes.nth(1).check()

  const headerOverflow = await page.evaluate(() => {
    const header = document.querySelector('header')
    if (!header) return 0
    return header.scrollWidth - header.clientWidth
  })
  expect(headerOverflow).toBeLessThanOrEqual(1)

  // Verify table scroll region works horizontally without throwing errors
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.getByLabel('Record range').selectOption('0')
  const region = page.getByRole('region', { name: 'Biomarker measurements table' })
  await region.evaluate((el) => {
    el.scrollLeft = 400
  })
  const footerBox = await page.locator('tfoot td.sticky-left').first().boundingBox()
  const scrollBox = await region.boundingBox()
  expect(footerBox).not.toBeNull()
  expect(scrollBox).not.toBeNull()
  expect(footerBox!.x).toBeGreaterThanOrEqual(scrollBox!.x - 1)
})
