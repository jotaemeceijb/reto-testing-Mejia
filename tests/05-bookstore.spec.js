const { test, expect } = require('@playwright/test');

test('Book Store - búsqueda filtra resultados', async ({ page }) => {
  await page.goto('/books');

  // Quitar overlays si aparecen
  await page.evaluate(() => {
    document.querySelector('#fixedban')?.remove();
    document.querySelector('footer')?.remove();
  });

  const query = 'JavaScript';

  // Escribir en el search box
  await page.fill('#searchBox', query);
  await page.keyboard.press('Enter');

  // Debe quedar al menos 1 resultado visible
  const rows = page.locator('tbody tr');
  await expect(rows.first()).toBeVisible();

  // Validar que todas las filas visibles contienen el texto buscado en el contenido
  const visibleRowsCount = await rows.count();
  for (let i = 0; i < visibleRowsCount; i++) {
    const rowText = await rows.nth(i).textContent();
    if (rowText.trim() !== '') {
      await expect(rows.nth(i)).toContainText(new RegExp(query, 'i'));
    }
  }

  // Screenshot evidencia
  await page.screenshot({ path: 'screenshots/bookstore-search.png', fullPage: true });
});
