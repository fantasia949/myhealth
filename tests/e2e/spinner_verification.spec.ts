import { test, expect } from '@playwright/test'

test('Ask AI button shows spinner when clicked', async ({ page }) => {
  // Mock the API call to delay it so we can see the spinner
  await page.route('https://generativelanguage.googleapis.com/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000)) // 2s delay
    // Mock a successful response
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Analysis result' }] }] }),
    })
  })

  await page.goto('/')

  // Wait for table to load
  await page.waitForSelector('table')

  // Set AI Key
  const keyInput = page.locator('#gemini-key')
  await keyInput.fill('dummy-key')

  // Find a checkbox in the first data row (tbody tr)
  const firstCheckbox = page.locator('tbody tr input[type="checkbox"]').first()
  await expect(firstCheckbox).toBeVisible()
  await firstCheckbox.click()

  // Find the "Ask AI" button
  const askButton = page.getByRole('button', { name: 'Ask AI' })
  await expect(askButton).toBeVisible()
  await expect(askButton).toBeEnabled()

  // Click the button
  await askButton.click()

  // Verify the button switches to cancel mode, shows the spinner SVG, and stays enabled to cancel
  const cancelButton = page.getByRole('button', {
    name: 'Analyzing biomarkers — click to cancel',
  })
  await expect(cancelButton).toBeVisible()
  await expect(cancelButton).toBeEnabled()
  const spinner = cancelButton.locator('svg[class*="animate-spin"]')
  await expect(spinner).toBeVisible()

  // Clicking cancel aborts the in-flight request and restores "Ask AI"
  await cancelButton.click()
  await expect(page.getByRole('button', { name: 'Ask AI' })).toBeVisible()
})
