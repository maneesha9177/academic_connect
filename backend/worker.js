require('dotenv').config();
// Worker to run Telegram bot polling separately from the web server.
// This file intentionally only initializes the Telegram service and keeps the process alive.
const telegramService = require('./services/telegramService');

(async () => {
  try {
    console.log('[worker] Starting Telegram worker...');
    const bot = telegramService.getBotInstance();
    if (!bot) {
      console.warn('[worker] TELEGRAM_BOT_TOKEN not set or bot disabled. Exiting worker.');
      process.exit(0);
    }

    // Keep process alive
    process.stdin.resume();

    process.on('SIGINT', () => {
      console.log('[worker] SIGINT received — exiting.');
      process.exit(0);
    });
    process.on('SIGTERM', () => {
      console.log('[worker] SIGTERM received — exiting.');
      process.exit(0);
    });
  } catch (err) {
    console.error('[worker] Failed to start Telegram worker:', err);
    process.exit(1);
  }
})();
