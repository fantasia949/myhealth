import { test, expect } from '@playwright/test'

test('chart toggle button is accessible', async ({ page }) => {
  await page.goto('http://localhost:5173')

  // Wait for the table to populate by waiting for the toggle button to be attached
  // We use first() because there are multiple buttons
  const toggleButton = page.locator('button[title^="Expand chart for"]').first()

  // Wait for it to be visible. This implicitly waits for the element to appear.
  await expect(toggleButton).toBeVisible({ timeout: 10000 })

  const title = await toggleButton.getAttribute('title')
  const biomarkerName = title?.replace('Expand chart for ', '') || ''

  // Verify it has aria-expanded="false"
  await expect(toggleButton).toHaveAttribute('aria-expanded', 'false')
  await expect(toggleButton).toHaveAttribute('aria-label', `Expand chart for ${biomarkerName}`)

  // Click it
  await toggleButton.click()

  // Verify aria-label changes to "Collapse chart for <name>"
  const expandedButton = page.locator(`button[title="Collapse chart for ${biomarkerName}"]`).first()
  await expect(expandedButton).toHaveAttribute('aria-label', `Collapse chart for ${biomarkerName}`)

  // Verify aria-expanded changes to "true"
  await expect(expandedButton).toHaveAttribute('aria-expanded', 'true')
})

test('group header toggle button is accessible', async ({ page }) => {
  await page.goto('http://localhost:5173')

  // Wait for table to load
  await page.waitForSelector('table')

  // Locate the first group header button
  // It's inside a tr with specific classes and td
  const groupButton = page.locator('tr.bg-dark-accent.font-bold button').first()

  await expect(groupButton).toBeVisible()

  // Check initial state (expanded by default)
  await expect(groupButton).toHaveAttribute('aria-expanded', 'true')

  // Click to collapse
  await groupButton.click()

  // Check collapsed state
  await expect(groupButton).toHaveAttribute('aria-expanded', 'false')

  // Click to expand again
  await groupButton.click()
  await expect(groupButton).toHaveAttribute('aria-expanded', 'true')
})

test('p-value dialog close button has aria-label', async ({ page }) => {
  await page.goto('http://localhost:5173/')

  // Wait for table to load
  await page.waitForSelector('table')
  await page.waitForSelector('tbody tr')

  // Select two checkboxes from the table
  const tableCheckboxes = page.locator('tbody tr input[type="checkbox"]')
  const count = await tableCheckboxes.count()

  if (count < 2) {
    throw new Error(`Not enough checkboxes found in table: ${count}`)
  }

  // Click the first two
  await tableCheckboxes.nth(0).click()
  await tableCheckboxes.nth(1).click()

  // Open Analyze menu and click Calculate P-Value
  await page.getByRole('button', { name: 'Analyze' }).click()
  const pValueButton = page.getByRole('button', { name: /Calculate P-Value/ })
  await expect(pValueButton).toBeVisible()
  await expect(pValueButton).toBeEnabled()
  await pValueButton.click()

  // Wait for the modal to appear by waiting for the close button
  const closeButton = page.getByRole('button', { name: 'Close dialog' }).first()
  await expect(closeButton).toBeVisible({ timeout: 10000 })

  // Find the dialog title
  const dialogTitle = page.getByText(/Spearman Rank Correlation|Pearson Correlation/).first()
  await expect(dialogTitle).toBeVisible({ timeout: 10000 })

  const titleText = await dialogTitle.innerText()
  if (
    !titleText.includes('Spearman Rank Correlation') &&
    !titleText.includes('Pearson Correlation')
  ) {
    throw new Error(
      `Expected dialog title to contain "Spearman Rank Correlation" or "Pearson Correlation", but found: "${titleText}"`,
    )
  }

  // Check aria-label
  const ariaLabel = await closeButton.getAttribute('aria-label')

  if (ariaLabel !== 'Close dialog') {
    throw new Error(`FAIL: aria-label is missing or incorrect. Found: "${ariaLabel}"`)
  }
})

test('selected item chips in nav are accessible and removable', async ({ page }) => {
  await page.goto('http://localhost:5173')

  // Wait for table to load
  await page.waitForSelector('table')
  await page.waitForSelector('tbody tr')

  // Select the first checkbox
  const firstCheckbox = page.locator('tbody tr input[type="checkbox"]').first()
  const name = await firstCheckbox.getAttribute('name')
  if (!name) throw new Error('Checkbox does not have a name attribute')

  await firstCheckbox.click()

  // Verify the chip appears in the header
  const chip = page.locator(`header button[aria-label="Remove ${name}"]`)
  await expect(chip).toBeVisible()

  // Verify aria-label
  await expect(chip).toHaveAttribute('aria-label', `Remove ${name}`)

  // Verify it contains the X icon (by class or SVG presence)
  const icon = chip.locator('svg')
  await expect(icon).toBeVisible()

  // Click to remove
  await chip.click()

  // Verify chip is gone
  await expect(chip).toBeHidden()

  // Verify checkbox is unchecked
  await expect(firstCheckbox).not.toBeChecked()
})

test('supplements popover button has accessible label', async ({ page }) => {
  await page.goto('http://localhost:5173')

  // Wait for table to load
  await page.waitForSelector('table')

  // Find the button with visible text "?"
  // We use filter hasText to find the button element containing "?"
  const popoverButton = page
    .locator('button[aria-label^="View "][aria-label$=" supplement"]')
    .or(page.locator('button[aria-label^="View "][aria-label$=" supplements"]'))
    .first()

  // Verify it's visible
  await expect(popoverButton).toBeVisible()

  // Verify it has the expected aria-label
  await expect(popoverButton).toHaveAttribute('aria-label', /^View \d+ supplements?$/)

  // Verify it has the expected title
  await expect(popoverButton).toHaveAttribute('title', /^View \d+ supplements? taken on this date$/)
})

test('table row checkboxes have unique HTML ids across grouped tags', async ({ page }) => {
  await page.goto('http://localhost:5173')
  await page.waitForSelector('tbody tr input[type="checkbox"]')

  const ids = await page
    .locator('tbody tr input[type="checkbox"]')
    .evaluateAll((els) => els.map((el) => el.id).filter(Boolean))

  expect(ids.length).toBeGreaterThan(0)
  expect(new Set(ids).size).toBe(ids.length)
})

test('mobile drawer exposes Calculate P-Value when two biomarkers are selected', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('http://localhost:5173/')
  await page.waitForSelector('tbody tr input[type="checkbox"]')

  const checkboxes = page.locator('tbody tr input[type="checkbox"]')
  await checkboxes.nth(0).click()
  await checkboxes.nth(1).click()

  await page.getByRole('button', { name: 'Open menu' }).click()
  const pValueButton = page.getByRole('dialog').getByRole('button', { name: /Calculate P-Value/ })
  await expect(pValueButton).toBeVisible()
  await expect(pValueButton).toBeEnabled()
  await pValueButton.click()

  await expect(page.getByText(/Spearman Rank Correlation|Pearson Correlation/).first()).toBeVisible(
    { timeout: 10000 },
  )
})

test('canonical aliases like Cortisol merge into a single row and DataCell uses inner button', async ({
  page,
}) => {
  await page.goto('http://localhost:5173/')
  await page.waitForSelector('tbody tr input[type="checkbox"]')

  await page.getByLabel('Record range').selectOption('0')
  await expect(page.locator('tbody tr input[type="checkbox"][name="Cortisol"]')).toHaveCount(1)

  const cellWithButton = page
    .locator('tbody td.cursor-pointer button[title="Copy to clipboard"]')
    .first()
  await expect(cellWithButton).toBeVisible()
  const parentTdRole = await cellWithButton.evaluate((el) => el.closest('td')?.getAttribute('role'))
  expect(parentTdRole).toBeNull()
})

test('Ask AI button keeps accessible name on mobile viewports', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('http://localhost:5173/')
  await page.waitForSelector('header')

  await expect(page.getByRole('button', { name: 'Ask AI' })).toBeVisible()
})

test('mobile drawer exposes accessible search input and Correlate supplement submenu', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('http://localhost:5173/')
  await page.waitForSelector('header')

  await page.getByRole('button', { name: 'Open menu' }).click()
  const drawer = page.getByRole('dialog')

  const mobileSearch = drawer.getByRole('searchbox', { name: 'Search biomarkers' })
  await expect(mobileSearch).toBeVisible()

  const correlateSuppBtn = drawer.getByRole('button', { name: /Correlate supplement/ })
  await expect(correlateSuppBtn).toBeVisible()
  await expect(correlateSuppBtn).toHaveAttribute('aria-expanded', 'false')
  await correlateSuppBtn.click()

  await expect(correlateSuppBtn).toHaveAttribute('aria-expanded', 'true')
  await expect(drawer.getByRole('button', { name: 'creatine' })).toBeVisible()
})

test('desktop controls expose search label, aria-pressed filters, dialog / guard, submenu focus, and latest v-bad styling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('http://localhost:5173/')
  await page.waitForSelector('tbody tr')

  // 1. Desktop search box accessible name
  const desktopSearch = page.getByRole('searchbox', { name: 'Search biomarkers' })
  await expect(desktopSearch).toBeVisible()

  // 2. Category filter buttons expose aria-pressed
  const allBtn = page.locator('header').getByRole('button', { name: 'All' }).last()
  const rbcBtn = page.locator('header').getByRole('button', { name: 'RBC' }).last()
  await expect(allBtn).toHaveAttribute('aria-pressed', 'true')
  await expect(rbcBtn).toHaveAttribute('aria-pressed', 'false')

  // 3. AnalyzeMenu submenu focus moves cleanly between trigger and Back
  await page.getByRole('button', { name: 'Analyze' }).click()
  const corrSuppBtn = page.getByRole('button', { name: /Correlate supplement/ })
  await corrSuppBtn.click()
  const backBtn = page.getByRole('button', { name: 'Back' })
  await expect(backBtn).toBeFocused()
  await backBtn.click()
  await expect(page.getByRole('button', { name: /Correlate supplement/ })).toBeFocused()
  await page.keyboard.press('Escape')

  // 4. '/' shortcut does not steal focus while a dialog is open
  await page.getByRole('button', { name: 'Quick Notes' }).click()
  await expect(page.getByRole('button', { name: 'Close note editor' })).toBeVisible()
  await page.keyboard.press('/')
  await expect(desktopSearch).not.toBeFocused()
  await page.keyboard.press('Escape')

  // 5. Out-of-range cell in latest draw keeps red .v-bad highlight over .is-latest
  const latestBadCell = page.locator('td.is-latest.v-bad').first()
  if ((await latestBadCell.count()) > 0) {
    const bg = await latestBadCell.evaluate((el) => getComputedStyle(el).backgroundColor)
    const rgbaMatch = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
    const srgbMatch = bg.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/)
    const match = rgbaMatch ?? srgbMatch
    expect(match).not.toBeNull()
    expect(Number(match![1])).toBeGreaterThan(Number(match![2]))
  }
})
