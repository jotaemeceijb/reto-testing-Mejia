const { test, expect } = require('@playwright/test');

test('Practice Form - llenar y validar modal', async ({ page }) => {
  await page.goto('/automation-practice-form');

  const data = {
    firstName: 'Jonathan',
    lastName: 'Mejia',
    email: 'jonathanmejiacaro@gmail.com',
    gender: 'Male',
    mobile: '8092360104',
    month: 'December',
    year: '1990',
    day: '27',
    subject: 'Maths',
    hobby: 'Sports',
    address: 'Santo Domingo / Santo Domingo Este, República Dominicana'
  };

  // Quitar overlays que a veces bloquean clicks
  await page.evaluate(() => {
    document.querySelector('#fixedban')?.remove();
    document.querySelector('footer')?.remove();
  });

  // Campos básicos
  await page.fill('#firstName', data.firstName);
  await page.fill('#lastName', data.lastName);
  await page.fill('#userEmail', data.email);

  // Género (label clickable)
  await page.locator('label[for="gender-radio-1"]').click(); // Male
  await expect(page.locator('#gender-radio-1')).toBeChecked();

  // Mobile (10 dígitos)
  await page.fill('#userNumber', data.mobile);

  // Date picker (estable)
  await page.click('#dateOfBirthInput');
  await page.selectOption('.react-datepicker__month-select', { label: data.month });
  await page.selectOption('.react-datepicker__year-select', { label: data.year });

  // Día (10) - selector robusto
  await page.locator('.react-datepicker__day').filter({ hasText: data.day }).first().click();

  // Subjects (autocomplete)
  await page.click('#subjectsInput');
  await page.fill('#subjectsInput', data.subject);
  await page.locator('.subjects-auto-complete__option').filter({ hasText: data.subject }).click();

  // Hobbies: Sports
  await page.locator('label[for="hobbies-checkbox-1"]').click();
  await expect(page.locator('#hobbies-checkbox-1')).toBeChecked();

  // Address
  await page.fill('#currentAddress', data.address);

  // Submit
  await page.click('#submit');

  // Wait for modal to appear
  await page.waitForSelector('.modal-content');

  // Modal visible
  await expect(page.locator('#example-modal-sizes-title-lg')).toBeVisible();

  const modal = page.locator('.modal-content');

  // Validaciones en modal
  await expect(modal).toContainText(`${data.firstName} ${data.lastName}`);
  await expect(modal).toContainText(data.email);
  await expect(modal).toContainText(data.gender);
  await expect(modal).toContainText(data.mobile);
  await expect(modal).toContainText(data.subject);
  await expect(modal).toContainText(data.hobby);
  await expect(modal).toContainText(data.address);

  // Screenshot del modal
  await modal.screenshot({ path: 'screenshots/practice-form-modal.png' });

  // Cerrar modal
  await page.click('#closeLargeModal');
  await expect(page.locator('.modal-dialog modal-lg')).toBeHidden();
});
