const TelegramBot = require('node-telegram-bot-api');
const { getDbConnection } = require('../db');
const fs = require('fs');
const path = require('path');

let botInstance = null;
const userStates = {}; // chatId -> state string

const defaultKeyboard = {
  reply_markup: {
    keyboard: [
      [{ text: '📝 Register' }, { text: '📅 Timetable' }],
      [{ text: '📚 Notes' }, { text: '📢 Announcements' }],
      [{ text: '👤 Profile' }, { text: '🚪 Logout' }],
      [{ text: '❓ Help' }]
    ],
    resize_keyboard: true,
    one_time_keyboard: false
  }
};

function getBotInstance() {
  if (!botInstance) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) {
      console.warn('WARNING: TELEGRAM_BOT_TOKEN environment variable is not defined. Telegram Bot is disabled.');
      return null;
    }
    try {
      // Webhook mode: do not enable polling
      botInstance = new TelegramBot(token, { polling: false });
      console.log('Telegram Service Bot initialized in Webhook mode (polling disabled).');

      // Register Webhook automatically using Render URL or APP_URL
      const webhookBase = process.env.RENDER_EXTERNAL_URL || process.env.APP_URL;
      if (webhookBase) {
        let webhookUrl;
        try {
          webhookUrl = new URL(
            `${webhookBase.replace(/\/$/, '')}/api/webhook/telegram/${token}`
          );
        } catch {
          console.error('[Telegram Service] Invalid webhook URL. Set APP_URL to a public HTTPS URL.');
        }

        if (webhookUrl && webhookUrl.protocol !== 'https:') {
          console.error('[Telegram Service] Webhooks require a public HTTPS URL. Local HTTP URLs cannot receive Telegram updates.');
        } else if (webhookUrl) {
          botInstance.setWebHook(webhookUrl.toString())
            .then(() => console.log('[Telegram Service] Webhook registered successfully.'))
            .catch(err => console.error('[Telegram Service] Failed to register webhook:', err.message));
        }
      } else {
        console.error('[Telegram Service] Telegram updates are disabled until APP_URL is set to a public HTTPS URL.');
      }

      // Set command suggestions in the Telegram app menu
      botInstance.setMyCommands([
        { command: 'start', description: 'Start VIIT Smart Timetable Bot' },
        { command: 'register', description: 'Register using your Roll Number' },
        { command: 'myprofile', description: 'View your profile details' },
        { command: 'timetable', description: 'View today\'s class timetable' },
        { command: 'notes', description: 'View uploaded study notes/materials' },
        { command: 'announcements', description: 'View recent announcements' },
        { command: 'help', description: 'Show help message and commands' }
      ]).catch(err => console.warn('Failed to set bot commands:', err.message));

      // 1. /start command
      botInstance.onText(/\/start/, async (msg) => {
        const chatId = msg.chat.id;
        delete userStates[chatId];
        try {
          const sub = await findSubscriberByChatId(chatId);
          if (sub) {
            botInstance.sendMessage(
              chatId,
              `👋 <b>Welcome back ${sub.student_name}</b>\n\nYou are already subscribed to notifications.`,
              { parse_mode: 'HTML', ...defaultKeyboard }
            );
          } else {
            botInstance.sendMessage(
              chatId,
              `👋 <b>Welcome to VIIT Smart Timetable Bot</b>\n\nPlease register using your Roll Number.`,
              { parse_mode: 'HTML', ...defaultKeyboard }
            );
          }
        } catch (err) {
          console.error('[Bot /start error]:', err.message);
        }
      });

      // 2. /register command
      botInstance.onText(/\/register/, async (msg) => {
        const chatId = msg.chat.id;
        await initiateRegistration(chatId);
      });

      // 3. /myprofile command
      botInstance.onText(/\/myprofile/, async (msg) => {
        const chatId = msg.chat.id;
        delete userStates[chatId];
        await showUserProfile(chatId);
      });

      // 4. /timetable command
      botInstance.onText(/\/timetable/, async (msg) => {
        const chatId = msg.chat.id;
        delete userStates[chatId];
        await showClassTimetable(chatId);
      });

      // 5. /notes command
      botInstance.onText(/\/notes/, async (msg) => {
        const chatId = msg.chat.id;
        delete userStates[chatId];
        await showClassNotes(chatId);
      });

      // 6. /announcements command
      botInstance.onText(/\/announcements/, async (msg) => {
        const chatId = msg.chat.id;
        delete userStates[chatId];
        await showClassAnnouncements(chatId);
      });

      // 7. /logout command
      botInstance.onText(/\/logout/, async (msg) => {
        const chatId = msg.chat.id;
        delete userStates[chatId];
        await handleLogout(chatId);
      });

      // 8. /help command
      botInstance.onText(/\/help/, (msg) => {
        const chatId = msg.chat.id;
        delete userStates[chatId];
        sendHelpMessage(chatId);
      });

      // Message listener for Keyboard Buttons and state inputs
      botInstance.on('message', async (msg) => {
        const chatId = msg.chat.id;
        const text = msg.text ? msg.text.trim() : '';

        // Skip command processing as onText handles slash commands
        if (text.startsWith('/')) {
          return;
        }

        // Check if user is in middle of registration state
        if (userStates[chatId] === 'AWAITING_ROLL_NUMBER') {
          await processRollNumberInput(chatId, text);
          return;
        }

        // Map Keyboard buttons
        switch (text) {
          case '📝 Register':
            await initiateRegistration(chatId);
            break;
          case '📅 Timetable':
            await showClassTimetable(chatId);
            break;
          case '📚 Notes':
            await showClassNotes(chatId);
            break;
          case '📢 Announcements':
            await showClassAnnouncements(chatId);
            break;
          case '👤 Profile':
            await showUserProfile(chatId);
            break;
          case '🚪 Logout':
            await handleLogout(chatId);
            break;
          case '❓ Help':
            sendHelpMessage(chatId);
            break;
          default:
            try {
              // Send typing status indicator
              botInstance.sendChatAction(chatId, 'typing').catch(() => {});
              
              // Get reply from Gemini AI with Smart Timetable context
              const { callGeminiAI } = require('../routes/webhookRoutes');
              const reply = await callGeminiAI(text);
              
              botInstance.sendMessage(chatId, reply, defaultKeyboard);
            } catch (err) {
              console.error('[Bot AI fallback error]:', err.message);
            }
            break;
        }
      });

    } catch (err) {
      console.error('Failed to initialize Telegram Bot Client:', err.message);
    }
  }
  return botInstance;
}

function setBotInstance(bot) {
  botInstance = bot;
}

// ─── REGISTRATION LOGIC HELPERS ─────────────────────────────────────────────

async function initiateRegistration(chatId) {
  try {
    const existing = await findSubscriberByChatId(chatId);
    if (existing) {
      return botInstance.sendMessage(chatId, "⚠️ <b>Your account is already registered.</b>", { parse_mode: 'HTML', ...defaultKeyboard });
    }
    userStates[chatId] = 'AWAITING_ROLL_NUMBER';
    botInstance.sendMessage(chatId, "Please enter your Roll Number", { parse_mode: 'HTML' });
  } catch (err) {
    console.error('Registration init error:', err.message);
  }
}

async function processRollNumberInput(chatId, rollNumberInput) {
  const cleanRoll = rollNumberInput.trim();
  const rollRegex = /^[A-Za-z0-9_\/-]+$/;

  if (!rollRegex.test(cleanRoll)) {
    return botInstance.sendMessage(
      chatId, 
      "❌ <b>Invalid roll number format.</b> Acceptable characters: A-Z, a-z, 0-9, -, /, _\n\nPlease enter your Roll Number again:", 
      { parse_mode: 'HTML' }
    );
  }

  // Clear state now that we have a valid format input
  delete userStates[chatId];

  try {
    const subscriber = await registerTelegramUserByRollNumber({
      roll_number: cleanRoll,
      telegram_chat_id: chatId
    });

    botInstance.sendMessage(
      chatId,
      `✅ <b>Registration Successful!</b>\n\n` +
      `<b>Name:</b> ${subscriber.student_name}\n` +
      `<b>Roll Number:</b> ${subscriber.roll_number}\n` +
      `<b>Class Scope:</b> ${subscriber.branch} - Yr ${subscriber.year} - Sec ${subscriber.section}\n\n` +
      `You will now receive:\n📚 Notes updates\n📄 PDF updates\n📅 Timetable updates\n📢 Announcements`,
      { parse_mode: 'HTML', ...defaultKeyboard }
    );
  } catch (err) {
    botInstance.sendMessage(chatId, `❌ <b>Registration Failed:</b> ${err.message}`, { parse_mode: 'HTML', ...defaultKeyboard });
  }
}

// ─── BOT ACTION HELPERS ──────────────────────────────────────────────────────

async function showUserProfile(chatId) {
  try {
    const sub = await findSubscriberByChatId(chatId);
    if (!sub) {
      return botInstance.sendMessage(chatId, "⚠️ You are not registered. Please press <b>📝 Register</b> first.", { parse_mode: 'HTML', ...defaultKeyboard });
    }
    const text = `👤 <b>Your Subscribed Profile:</b>\n\n<b>Name:</b> ${sub.student_name}\n<b>Roll Number:</b> ${sub.roll_number}\n<b>Class:</b> ${sub.branch} - Yr ${sub.year} - Sec ${sub.section}`;
    botInstance.sendMessage(chatId, text, { parse_mode: 'HTML', ...defaultKeyboard });
  } catch (err) {
    console.error('Show profile error:', err.message);
  }
}

async function showClassTimetable(chatId) {
  try {
    const sub = await findSubscriberByChatId(chatId);
    if (!sub) {
      return botInstance.sendMessage(chatId, "⚠️ You are not registered. Please press <b>📝 Register</b> first.", { parse_mode: 'HTML', ...defaultKeyboard });
    }
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const todayName = days[new Date().getDay()];
    
    if (todayName === 'Sunday') {
      return botInstance.sendMessage(chatId, '🏖️ <b>Sunday:</b> No classes scheduled today! Enjoy your weekend.', { parse_mode: 'HTML', ...defaultKeyboard });
    }

    const db = await getDbConnection();
    const slots = await db.all(
      `SELECT * FROM timetable 
       WHERE branch = ? AND year = ? AND section = ? AND day = ?
       ORDER BY start_time ASC`,
      [sub.branch, sub.year, sub.section, todayName]
    );
    await db.close();

    if (slots.length === 0) {
      return botInstance.sendMessage(
        chatId,
        `📅 <b>Timetable for ${todayName}:</b>\nNo slots found for your class scope (${sub.branch} - Yr ${sub.year} - Sec ${sub.section}).`,
        { parse_mode: 'HTML', ...defaultKeyboard }
      );
    }

    let text = `📅 <b>Today's Timetable (${todayName}):</b>\n\n`;
    slots.forEach(s => {
      text += `⏰ <b>${s.start_time} - ${s.end_time}</b>\n📚 <b>${s.subject}</b>\n👤 Faculty: ${s.faculty}\n\n`;
    });
    botInstance.sendMessage(chatId, text, { parse_mode: 'HTML', ...defaultKeyboard });
  } catch (err) {
    console.error('Show timetable error:', err.message);
  }
}

async function showClassNotes(chatId) {
  try {
    const sub = await findSubscriberByChatId(chatId);
    if (!sub) {
      return botInstance.sendMessage(chatId, "⚠️ You are not registered. Please press <b>📝 Register</b> first.", { parse_mode: 'HTML', ...defaultKeyboard });
    }
    const db = await getDbConnection();
    const list = await db.all(
      `SELECT * FROM materials 
       WHERE branch = ? AND year = ? AND section = ?
       ORDER BY id DESC LIMIT 5`,
      [sub.branch, sub.year, sub.section]
    );
    await db.close();

    if (list.length === 0) {
      return botInstance.sendMessage(chatId, '📚 No study materials/notes found for your class.', { parse_mode: 'HTML', ...defaultKeyboard });
    }
    let text = `📚 <b>Recent Notes & Study Materials:</b>\n\n`;
    list.forEach((m, idx) => {
      text += `${idx + 1}. <b>${m.title}</b> (Subject: ${m.subject})\n📁 file: <code>${m.file_name}</code>\n\n`;
    });
    botInstance.sendMessage(chatId, text, { parse_mode: 'HTML', ...defaultKeyboard });
  } catch (err) {
    console.error('Show notes error:', err.message);
  }
}

async function showClassAnnouncements(chatId) {
  try {
    const sub = await findSubscriberByChatId(chatId);
    if (!sub) {
      return botInstance.sendMessage(chatId, "⚠️ You are not registered. Please press <b>📝 Register</b> first.", { parse_mode: 'HTML', ...defaultKeyboard });
    }
    const list = await getNotificationsForClass(sub);
    if (list.length === 0) {
      return botInstance.sendMessage(chatId, '📢 No recent announcements found for your class.', { parse_mode: 'HTML', ...defaultKeyboard });
    }
    let text = `📢 <b>Recent Announcements:</b>\n\n`;
    list.forEach((n, idx) => {
      const dateStr = new Date(n.created_at).toLocaleDateString();
      text += `${idx + 1}. <b>${n.title}</b>\n${n.message}\n<i>(${dateStr})</i>\n\n`;
    });
    botInstance.sendMessage(chatId, text, { parse_mode: 'HTML', ...defaultKeyboard });
  } catch (err) {
    console.error('Show announcements error:', err.message);
  }
}

async function handleLogout(chatId) {
  try {
    const existing = await findSubscriberByChatId(chatId);
    if (!existing) {
      return botInstance.sendMessage(chatId, 'ℹ️ You are not currently subscribed to the bot.', { parse_mode: 'HTML', ...defaultKeyboard });
    }

    const removed = await unlinkTelegramUser(chatId);
    if (!removed) {
      return botInstance.sendMessage(chatId, '⚠️ Could not remove your Telegram subscription right now.', { parse_mode: 'HTML', ...defaultKeyboard });
    }

    delete userStates[chatId];
    return botInstance.sendMessage(chatId, '✅ <b>You have been logged out from the Telegram bot.</b>\n\nYou will no longer receive class alerts or announcements.', { parse_mode: 'HTML', ...defaultKeyboard });
  } catch (err) {
    console.error('Logout error:', err.message);
    return botInstance.sendMessage(chatId, '⚠️ Logout failed. Please try again.', { parse_mode: 'HTML', ...defaultKeyboard });
  }
}

function sendHelpMessage(chatId) {
  const text = `ℹ️ <b>VIIT Smart Timetable Bot commands:</b>\n\n📝 <b>Register</b> / /register - Subscribes you using Roll Number\n📅 <b>Timetable</b> / /timetable - View today's schedule\n📚 <b>Notes</b> / /notes - Fetch recent study files\n📢 <b>Announcements</b> / /announcements - List notices\n👤 <b>Profile</b> / /myprofile - Show subscription details\n🚪 <b>Logout</b> / /logout - Stop receiving bot alerts`;
  botInstance.sendMessage(chatId, text, { parse_mode: 'HTML', ...defaultKeyboard });
}

// ─── RETRY MECHANISM HELPER ──────────────────────────────────────────────────
async function executeWithRetry(apiCall, maxRetries = 3) {
  let attempt = 1;
  while (attempt <= maxRetries) {
    try {
      const res = await apiCall();
      return res;
    } catch (err) {
      console.error(`[Telegram API Attempt ${attempt} Failed]:`, err.message);
      if (attempt === maxRetries) {
        throw err;
      }
      // Linear backoff: 1s, 2s, 3s...
      await new Promise(resolve => setTimeout(resolve, attempt * 1000));
      attempt++;
    }
  }
}

// ─── BACKEND TELEGRAM SERVICES ───────────────────────────────────────────────

async function findSubscriberByChatId(chatId) {
  const db = await getDbConnection();
  try {
    return await db.get("SELECT * FROM telegram_subscribers WHERE telegram_chat_id = ?", [String(chatId)]);
  } finally {
    await db.close();
  }
}

async function unlinkTelegramUser(chatId) {
  const db = await getDbConnection();
  try {
    const res = await db.run("DELETE FROM telegram_subscribers WHERE telegram_chat_id = ?", [String(chatId)]);
    return res.changes > 0;
  } finally {
    await db.close();
  }
}

async function getNotificationsForClass({ branch, year, section }) {
  const db = await getDbConnection();
  try {
    const list = await db.all(
      `SELECT * FROM notifications 
       WHERE (branch = ? AND year = ? AND section = ?) 
          OR (branch = 'ALL' OR branch IS NULL)
       ORDER BY id DESC LIMIT 5`,
      [branch, year, section]
    );
    return list;
  } finally {
    await db.close();
  }
}

async function registerTelegramUserByRollNumber({ roll_number, telegram_chat_id }) {
  const db = await getDbConnection();
  try {
    const student = await db.get(
      'SELECT name, email, branch, year, section FROM students WHERE roll_number = ?',
      [roll_number.trim()]
    );
    if (!student) {
      throw new Error(`Roll Number '${roll_number}' is not registered on the web portal. Please register on the website first.`);
    }

    await db.run(
      `INSERT OR REPLACE INTO telegram_subscribers (telegram_chat_id, roll_number, student_name, branch, year, section)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        String(telegram_chat_id),
        roll_number.trim(),
        student.name,
        student.branch,
        student.year,
        student.section
      ]
    );

    const subscriber = {
      roll_number: roll_number.trim(),
      student_name: student.name,
      telegram_chat_id,
      branch: student.branch,
      year: student.year,
      section: student.section
    };

    console.log(`[Telegram Register] Successfully registered subscriber:`, subscriber);
    return subscriber;
  } finally {
    await db.close();
  }
}

async function sendTelegramNotification(chatId, text, options = {}) {
  const bot = getBotInstance();
  if (!bot) return null;

  try {
    const response = await executeWithRetry(() =>
      bot.sendMessage(chatId, text, { parse_mode: 'HTML', ...options })
    );
    return response;
  } catch (err) {
    console.error(`[Telegram Service] sendTelegramNotification failed for Chat ID ${chatId}:`, err.message);
    return { error: err.message };
  }
}

async function sendTelegramDocument(chatId, filePath, caption = '', options = {}) {
  const bot = getBotInstance();
  if (!bot) return null;

  let fullPath = filePath;
  if (!path.isAbsolute(filePath)) {
    fullPath = path.join(__dirname, '..', filePath);
  }

  if (!fs.existsSync(fullPath)) {
    console.error(`[Telegram Service] sendTelegramDocument failed: File not found at ${fullPath}`);
    return { error: 'File not found' };
  }

  const isImage = /\.(png|jpe?g|gif|webp)$/i.test(fullPath);

  try {
    const response = await executeWithRetry(() => {
      const fileStream = fs.createReadStream(fullPath);
      if (isImage) {
        return bot.sendPhoto(chatId, fileStream, { caption, ...options });
      } else {
        return bot.sendDocument(chatId, fileStream, { caption, ...options });
      }
    });
    return response;
  } catch (err) {
    console.error(`[Telegram Service] sendTelegramDocument failed for Chat ID ${chatId}:`, err.message);
    return { error: err.message };
  }
}

async function getSubscribedStudents({ branch, year, section }) {
  const db = await getDbConnection();
  try {
    let query = "SELECT * FROM telegram_subscribers WHERE 1=1";
    const params = [];
    if (branch && branch !== 'ALL') {
      query += " AND branch = ?";
      params.push(branch);
    }
    if (year && year !== 'ALL') {
      query += " AND year = ?";
      params.push(year);
    }
    if (section && section !== 'ALL') {
      query += " AND section = ?";
      params.push(section);
    }
    const list = await db.all(query, params);
    return list;
  } finally {
    await db.close();
  }
}

module.exports = {
  getBotInstance,
  setBotInstance,
  registerTelegramUserByRollNumber,
  sendTelegramNotification,
  sendTelegramDocument,
  getSubscribedStudents,
  unlinkTelegramUser
};
