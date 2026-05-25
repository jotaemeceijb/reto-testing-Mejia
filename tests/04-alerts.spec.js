const { test, expect } = require('@playwright/test');

test('Alerts - simple, delay y prompt', async ({ page }) => {
  await page.goto('/alerts');

  const promptText = 'Jonathan Mejia';
  const seen = {
    simple: false,
    delay: false,
    prompt: false
  };

  // Un solo listener robusto para todos los dialogs
  page.on('dialog', async (dialog) => {
    const type = dialog.type();
    const msg = dialog.message();

    if (type === 'alert' && msg === 'You clicked a button') {
      seen.simple = true;
      await dialog.accept();
      return;
    }

    if (type === 'alert' && msg === 'This alert appeared after 5 seconds') {
      seen.delay = true;
      await dialog.accept();
      return;
    }

    if (type === 'prompt' && msg === 'Please enter your name') {
      seen.prompt = true;
      await dialog.accept(promptText);
      return;
    }

    // Cualquier diálogo inesperado: aceptar para no colgar el test
    await dialog.accept();
  });

  // 1) Alerta simple
  await page.click('#alertButton');

  // 2) Alerta con delay
  await page.click('#timerAlertButton');

  // Esperar a que realmente haya ocurrido la alerta delayed
  await expect.poll(() => seen.delay, { timeout: 10_000 }).toBe(true);

  // 3) Prompt
  await page.click('#promtButton');

  // Validar resultado del prompt
  await expect(page.locator('#promptResult')).toContainText(promptText);

  // Verificar que pasaron los 3 casos
  expect(seen.simple).toBe(true);
  expect(seen.delay).toBe(true);
  expect(seen.prompt).toBe(true);

  // Screenshot evidencia
  await page.screenshot({ path: 'screenshots/alerts-result.png', fullPage: true });
});
