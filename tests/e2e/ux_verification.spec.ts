import { test, expect } from '@playwright/test'

test('table has accessible chart toggle buttons', async ({ page }) => {
  await page.goto('/')

  // Look for ANY chart toggle button using title which is stable
  const toggleButton = page.locator('button[title^="Expand chart for"]').first()

  // Wait for it to be visible
  await expect(toggleButton).toBeVisible({ timeout: 10000 })

  // Check ARIA attributes (initial state)
  // It should be expanded false initially
  const title = await toggleButton.getAttribute('title')
  const biomarkerName = title?.replace('Expand chart for ', '')
  await expect(toggleButton).toHaveAttribute('aria-expanded', 'false')
  await expect(toggleButton).toHaveAttribute('aria-label', `Expand chart for ${biomarkerName}`)

  // Test interaction
  await toggleButton.click()

  const expandedButton = page.locator(`button[title="Collapse chart for ${biomarkerName}"]`).first()

  // After click, it should be expanded true and label should change
  await expect(expandedButton).toBeVisible()
  await expect(expandedButton).toHaveAttribute('aria-expanded', 'true')
  await expect(expandedButton).toHaveAttribute('aria-label', `Collapse chart for ${biomarkerName}`)
  await expect(expandedButton).toHaveAttribute('title', `Collapse chart for ${biomarkerName}`)
})

test('data cells show copied feedback on click', async ({ context, page }) => {
  // Grant clipboard permissions
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])

  await page.goto('/')

  // Find a data cell.
  const dataCell = page.locator('td.cursor-pointer').first()
  await expect(dataCell).toBeVisible({ timeout: 10000 })

  // Click it
  await dataCell.click()

  // Expect "Copied!" span to appear
  // We use .locator to find inside the cell, or page.locator with text
  // The span is absolute positioned inside the td
  const feedback = dataCell.locator('text=Copied!')
  await expect(feedback).toBeVisible()

  // Expect it to disappear after 1.5s
  await expect(feedback).not.toBeVisible({ timeout: 5000 })
})

test('search input has search icon', async ({ page }) => {
  await page.goto('/')

  // Verify search input is present
  const searchInput = page.getByRole('searchbox', { name: 'Search biomarkers' })
  await expect(searchInput).toBeVisible()

  // Verify it has padding-left (class pl-9)
  await expect(searchInput).toHaveClass(/pl-9/)

  // Verify the icon is present (by looking for the svg with correct classes)
  const searchContainer = page.locator('div.relative:has(input[type="search"])')
  const icon = searchContainer.locator('svg.h-4.w-4').first()
  await expect(icon).toBeVisible()
})
