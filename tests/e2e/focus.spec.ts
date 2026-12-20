import { test, expect } from '@playwright/test'

test('interactive elements should have visible focus styles', async ({ page }) => {
  await page.goto('/')

  // Wait for async biomarker table to render so row controls are included
  await expect(page.locator('tbody tr input[type="checkbox"]').first()).toBeVisible({
    timeout: 15000,
  })

  const failures = await page.evaluate(() => {
    const controls = Array.from(document.querySelectorAll('button, a[href], input, select'))
    const visibleControls = controls.filter((el) => {
      const htmlEl = el as HTMLElement
      return (
        htmlEl.offsetWidth > 0 &&
        htmlEl.offsetHeight > 0 &&
        window.getComputedStyle(htmlEl).visibility !== 'hidden'
      )
    })

    const failed: string[] = []
    for (const el of visibleControls) {
      const className =
        (typeof el.className === 'string' ? el.className : el.getAttribute('class')) || ''
      const label = el.getAttribute('aria-label') || el.textContent?.trim() || el.tagName

      if (className.includes('focus:outline-none')) {
        const hasRing =
          className.includes('focus:ring') ||
          className.includes('focus-visible:ring') ||
          className.includes('focus:border')
        if (!hasRing) {
          failed.push(label)
        }
      }
    }
    return failed
  })

  expect(
    failures,
    `Interactive controls with focus:outline-none but no replacement: ${failures.join(', ')}`,
  ).toHaveLength(0)
})
