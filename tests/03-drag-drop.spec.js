const { test, expect } = require('@playwright/test');

test('Drag and Drop - Droppable', async ({ page }) => {
  await page.goto('/droppable');

  const container = page.locator('#droppableExample-tabpane-simple');
  const draggable = container.locator('#draggable');
  const dropArea = container.locator('#droppable');
  const dropText = dropArea.locator('p');

  // Estado inicial
  await expect(dropText).toHaveText('Drop Here');

  // Drag real (mouse)
  const sourceBox = await draggable.boundingBox();
  const targetBox = await dropArea.boundingBox();

  await page.mouse.move(
    sourceBox.x + sourceBox.width / 2,
    sourceBox.y + sourceBox.height / 2
  );
  await page.mouse.down();

  await page.mouse.move(
    targetBox.x + targetBox.width / 2,
    targetBox.y + targetBox.height / 2,
    { steps: 10 }
  );

  await page.mouse.up();

  // Validación
  await expect(dropText).toHaveText('Dropped!');
  await expect(dropArea).toHaveClass(/ui-state-highlight/);
});