// playwright.config.js
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',

  timeout: 30 * 1000, // 30 segundos por test

  retries: 2, // 2 reintentos en caso de fallo

  use: {
    baseURL: 'https://demoqa.com',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'on-first-retry'
  },

  reporter: [
    ['html', { outputFolder: 'reportes', open: 'never' }]
  ]
});
