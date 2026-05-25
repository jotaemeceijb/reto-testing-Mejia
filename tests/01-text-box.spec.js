const { test, expect } = require('@playwright/test');

test('Validar formulario Text Box', async ({ page }) => {
  // Navegar a la página Text Box
  await page.goto('/text-box');

  // Datos de prueba
  const fullName = 'Jonathan Mejia';
  const email = 'jonathanmejiacaro@gmail.com';
  const currentAddress = 'Santo Domingo, República Dominicana';
  const permanentAddress = 'Santo Domingo Este, República Dominicana';

  // Rellenar formulario
  await page.fill('#userName', fullName);
  await page.fill('#userEmail', email);
  await page.fill('#currentAddress', currentAddress);
  await page.fill('#permanentAddress', permanentAddress);

  // Click en Submit
  await page.click('#submit');

  // Verificar panel de resultados
  const output = page.locator('#output');
  await expect(output).toBeVisible();

  await expect(output).toContainText(fullName);
  await expect(output).toContainText(email);
  await expect(output).toContainText(currentAddress);
  await expect(output).toContainText(permanentAddress);

  // Screenshot del resultado
  await page.screenshot({
    path: 'screenshots/text-box-result.png',
    fullPage: true
  });
});
