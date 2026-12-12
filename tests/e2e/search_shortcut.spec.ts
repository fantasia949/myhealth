import { test, expect } from '@playwright/test'

test('Search shortcut / works and hint is visible', async ({ page }) => {
  // Navigate to the app (assuming default vite port)
  await page.goto('http://localhost:5173')

  const searchInput = page.getByRole('searchbox', { name: 'Search biomarkers' })
  const hint = page.locator('kbd', { hasText: '/' })

  // Wait for the page to be ready
  await expect(page.locator('header')).toBeVisible()
  await expect(hint).toBeVisible()

  // Click somewhere else to lose focus (e.g. body)
  await page.locator('body').click({ position: { x: 0, y: 0 } })
  await expect(searchInput).not.toBeFocused()

  // Press '/' to focus search input
  await page.keyboard.press('/')
  await expect(searchInput).toBeFocused()

  // Type something and clear
  await searchInput.fill('test')
  await expect(searchInput).toHaveValue('test')
  await searchInput.fill('')
  await expect(searchInput).toHaveValue('')
})
