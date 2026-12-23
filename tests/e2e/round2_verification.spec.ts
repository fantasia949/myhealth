import { test, expect } from '@playwright/test'
import { AI_RESULTS_GIST_ID } from '../../src/config/gist'

test('DarkVeil stops scheduling rAF loops under prefers-reduced-motion: reduce', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const win = window as unknown as { __rafCount?: number }
    win.__rafCount = 0
    const orig = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb) => {
      win.__rafCount = (win.__rafCount ?? 0) + 1
      return orig(cb)
    }
  })

  await page.goto('/')
  await expect(page.locator('table').first()).toBeVisible()
  // Reset counter after initial mount/render settle, then verify no ongoing loop
  await page.evaluate(() => {
    ;(window as unknown as { __rafCount: number }).__rafCount = 0
  })
  await page.waitForTimeout(300)
  const afterSettle = await page.evaluate(
    () => (window as unknown as { __rafCount: number }).__rafCount,
  )
  expect(afterSettle).toBeLessThanOrEqual(1)
})

test('MobileMenuDrawer search clear restores focus and Escape clears query without closing drawer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.locator('table').first()).toBeVisible()

  await page.getByRole('button', { name: 'Open menu' }).click()
  const drawer = page.locator('#mobile-menu-drawer')
  await expect(drawer).toBeVisible()

  const searchInput = drawer.getByRole('searchbox', { name: 'Search biomarkers' })
  await searchInput.fill('Glucose')
  await expect(searchInput).toHaveValue('Glucose')

  // Escape should clear search without closing the drawer
  await searchInput.press('Escape')
  await expect(searchInput).toHaveValue('')
  await expect(drawer).toBeVisible()

  // Clear button should clear search and restore focus to search input
  await searchInput.fill('HDL')
  const clearBtn = drawer.getByRole('button', { name: 'Clear search' })
  await expect(clearBtn).toBeVisible()
  await clearBtn.click()
  await expect(searchInput).toHaveValue('')
  await expect(searchInput).toBeFocused()
  await expect(drawer).toBeVisible()
})

test('GistViewer displays Analysis title, Copy Preview label, and GitHub anchor link for truncated files', async ({
  page,
}) => {
  const filename = 'biomarker_Glucose_HDL_20251201.md'
  await page.route(`https://api.github.com/gists/${AI_RESULTS_GIST_ID}*`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: AI_RESULTS_GIST_ID,
        html_url: `https://gist.github.com/fantasia949/${AI_RESULTS_GIST_ID}`,
        files: {
          [filename]: {
            filename,
            content: 'Preview content for truncated file.',
            truncated: true,
            raw_url: `https://gist.githubusercontent.com/raw/${filename}`,
          },
        },
      }),
    })
  })

  await page.goto('/')
  await expect(page.locator('table').first()).toBeVisible()

  await page.getByRole('button', { name: 'History' }).click()
  const dialog = page.getByRole('dialog').first()

  const fileButton = dialog.getByRole('button', { name: /Glucose, HDL/i })
  await expect(fileButton).toBeVisible({ timeout: 15000 })
  await fileButton.click()

  await expect(dialog.getByText('Analysis: Glucose, HDL')).toBeVisible()
  await expect(dialog.getByRole('button', { name: /Copy Preview/i })).toBeVisible()

  const githubLink = dialog.getByRole('link', { name: /Open the Gist on GitHub/i })
  await expect(githubLink).toBeVisible()
  const href = await githubLink.getAttribute('href')
  expect(href).toBe(
    `https://gist.github.com/${AI_RESULTS_GIST_ID}#file-biomarker-glucose-hdl-20251201-md`,
  )
})

test('Correlation modal renders Prioritization scatter and Time-Window controls with focus restoration', async ({
  page,
}) => {
  await page.goto('/')
  const rowLocator = page.locator('tbody tr:has(input[type="checkbox"])').first()
  await expect(rowLocator).toBeVisible({ timeout: 15000 })

  const corrBtn = rowLocator.locator('button[title^="Correlate "][title$=" with other biomarkers"]')
  await corrBtn.click()

  const dialog = page.getByRole('dialog').first()

  // Switch to Prioritization View and verify KeystoneCentralityScatter controls
  const prioritizationTab = dialog.getByRole('tab', { name: /Prioritization View/i })
  await expect(prioritizationTab).toBeVisible({ timeout: 15000 })
  await prioritizationTab.click()
  const showOptimalCheckbox = dialog.locator('#showOptimal')
  await expect(showOptimalCheckbox).toBeVisible({ timeout: 15000 })
  await showOptimalCheckbox.check()
  await expect(showOptimalCheckbox).toBeChecked()

  // Switch to Time-Window Analysis and verify supplement marker toggle + Clear Brush focus restore
  await dialog.getByRole('tab', { name: /Time-Window Analysis/i }).click()
  const suppToggle = dialog.getByLabel('Supplement changes')
  await expect(suppToggle).toBeVisible({ timeout: 15000 })
  await suppToggle.check()
  await expect(suppToggle).toBeChecked()
  await suppToggle.uncheck()
  await expect(suppToggle).not.toBeChecked()

  const startSelect = dialog.locator('#window-start-select')
  await expect(startSelect).toBeVisible()
  await startSelect.selectOption({ index: 1 })
  const clearBrush = dialog.getByRole('button', { name: 'Clear Brush Selection' })
  await expect(clearBrush).toBeVisible()
  await clearBrush.click()
  await expect(startSelect).toBeFocused()
})
