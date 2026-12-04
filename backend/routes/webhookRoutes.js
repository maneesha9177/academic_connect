/**
 * AI Chat Webhook for Activepieces → Telegram Integration
 * 
 * This endpoint receives a message from Activepieces (triggered by Telegram),
 * forwards it to Gemini AI with Smart Timetable context, and returns the AI reply.
 * 
 * Flow:
 *   Telegram Message → Activepieces → POST /api/webhook/ai-chat → Gemini AI → JSON Response → Activepieces → Telegram Send Message
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');

// ─── API KEY AUTHENTICATION MIDDLEWARE ────────────────────────────────────────

/**
 * Validates the X-API-Key header against WEBHOOK_API_KEY env variable.
 * Generate your key by running:  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 */
function requireApiKey(req, res, next) {
  const apiKey = req.headers['x-api-key'];
  const expectedKey = process.env.WEBHOOK_API_KEY;

  if (!expectedKey) {
    // If no key set in env, allow in development but warn
    console.warn('[AI Webhook] WARNING: WEBHOOK_API_KEY is not set. Running in OPEN mode.');
    return next();
  }

  if (!apiKey || apiKey !== expectedKey) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized: Missing or invalid X-API-Key header.',
      hint: 'Set WEBHOOK_API_KEY in your .env and provide it as header: X-API-Key: <your-key>'
    });
  }

  next();
}

// ─── GEMINI AI HELPER ─────────────────────────────────────────────────────────

async function callGeminiAI(userMessage) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    // Fallback smart reply when Gemini key not available
    return generateSmartFallback(userMessage);
  }

  const systemPrompt = `You are a helpful AI assistant for the Smart College Timetable & Notification System for the AI&DS branch.
You help students with:
- Checking today's timetable and class schedules
- Reading announcements and notices from faculty
- Finding uploaded study notes and materials
- General college-related queries

Keep your replies concise, friendly, and helpful. 
For timetable questions, direct students to /timetable. For notices, use /announcements. For uploaded materials, use /notes.
Do not claim to provide assignment, exam, or attendance data because those bot commands are not implemented.
If it's a general question, answer it helpfully.
Always respond in English.`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: systemPrompt }]
          },
          contents: [
            {
              role: 'user',
              parts: [{ text: userMessage }]
            }
          ],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 512
          }
        })
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error: ${errText}`);
    }

    const data = await response.json();
    const aiReply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!aiReply) {
      throw new Error('Empty response from Gemini API');
    }

    return aiReply;
  } catch (err) {
    console.error('[AI Webhook] Gemini call failed:', err.message);
    return generateSmartFallback(userMessage);
  }
}

/**
 * Smart fallback replies when Gemini API key is not available.
 */
function generateSmartFallback(message) {
  const lower = message.toLowerCase();

  if (lower.includes('hello') || lower.includes('hi') || lower.includes('hey')) {
    return "👋 Hello! I'm your Smart Timetable AI assistant. Use /help to see all available commands.";
  }
  if (lower.includes('timetable') || lower.includes('class') || lower.includes('today')) {
    return "📅 Use /timetable to see today's class schedule.";
  }
  if (lower.includes('assignment')) {
    return "📚 Assignment lookup is not available in the bot yet. Check the website for assignment details.";
  }
  if (lower.includes('exam')) {
    return "📝 Exam lookup is not available in the bot yet. Check the website for exam details.";
  }
  if (lower.includes('attendance')) {
    return "📊 Attendance lookup is not available in the bot yet. Check the website for your attendance details.";
  }
  if (lower.includes('announcement') || lower.includes('notice')) {
    return "📢 Use /announcements to read the latest notices.";
  }
  if (lower.includes('next') || lower.includes('upcoming')) {
    return "⏰ Use /timetable to see today's class schedule.";
  }
  if (lower.includes('help') || lower.includes('command')) {
    return `ℹ️ Available commands:\n/register - Subscribe with your roll number\n/timetable - Today's timetable\n/notes - Recent study materials\n/announcements - Latest notices\n/myprofile - Your subscription details\n/logout - Unsubscribe\n/help - This menu`;
  }

  return "🤖 I'm your Smart Timetable assistant! Use /help to see all available commands, or ask me anything about your classes.";
}

// ─── ROUTE DEFINITIONS ────────────────────────────────────────────────────────

/**
 * POST /api/webhook/ai-chat
 * 
 * Called by Activepieces to process a Telegram message and return an AI reply.
 * 
 * Headers:
 *   Content-Type:  application/json
 *   X-API-Key:     <your WEBHOOK_API_KEY>
 * 
 * Body:
 *   {
 *     "message":   "What is today's timetable?",   // Required: the user's message text
 *     "chat_id":   "123456789",                    // Optional: Telegram chat ID (for logging)
 *     "username":  "john_doe",                     // Optional: Telegram username
 *     "context":   "student"                       // Optional: context hint
 *   }
 * 
 * Response:
 *   {
 *     "success": true,
 *     "reply":   "📅 Here are today's classes...",  // ← Map THIS field to Telegram Send Message
 *     "model":   "gemini-1.5-flash",
 *     "timestamp": "2026-07-12T10:30:00.000Z"
 *   }
 */
router.post('/ai-chat', requireApiKey, async (req, res) => {
  const { message, chat_id, username, context } = req.body;

  // Validate required field
  if (!message || typeof message !== 'string' || message.trim() === '') {
    return res.status(400).json({
      success: false,
      error: 'Missing required field: "message" must be a non-empty string.',
      example: { message: "What is today's timetable?", chat_id: "123456789" }
    });
  }

  const trimmedMessage = message.trim().slice(0, 2000); // Max 2000 chars

  console.log(`[AI Webhook] Incoming message from ${username || 'unknown'} (${chat_id || 'no-chat-id'}): "${trimmedMessage.slice(0, 80)}..."`);

  try {
    const reply = await callGeminiAI(trimmedMessage);

    const responsePayload = {
      success: true,
      reply,                              // ← Activepieces maps this to Telegram "Send Text Message"
      message: reply,                     // ← Alias for convenience
      model: process.env.GEMINI_API_KEY ? 'gemini-1.5-flash' : 'fallback',
      chat_id: chat_id || null,
      username: username || null,
      timestamp: new Date().toISOString()
    };

    console.log(`[AI Webhook] Reply generated for ${username || 'unknown'}: "${reply.slice(0, 60)}..."`);
    return res.status(200).json(responsePayload);
  } catch (err) {
    console.error('[AI Webhook] Error generating reply:', err.message);
    return res.status(500).json({
      success: false,
      error: 'AI service temporarily unavailable. Please try again.',
      reply: '⚠️ Sorry, I\'m having trouble right now. Please try again in a moment!',
      message: '⚠️ Sorry, I\'m having trouble right now. Please try again in a moment!',
      timestamp: new Date().toISOString()
    });
  }
});

/**
 * GET /api/webhook/test
 * 
 * Health-check endpoint to verify your webhook is reachable from Activepieces.
 * No authentication required.
 */
router.get('/test', (req, res) => {
  res.json({
    success: true,
    message: 'Smart Timetable AI Webhook is online and ready.',
    endpoints: {
      ai_chat: 'POST /api/webhook/ai-chat',
      test: 'GET  /api/webhook/test'
    },
    authentication: 'X-API-Key header required for ai-chat endpoint',
    timestamp: new Date().toISOString()
  });
});

/**
 * POST /api/webhook/generate-key
 * 
 * Utility: Generates a new secure API key and prints it.
 * Call this ONCE to generate your WEBHOOK_API_KEY.
 * Only accessible when no key is currently set (setup mode).
 */
router.post('/generate-key', (req, res) => {
  if (process.env.WEBHOOK_API_KEY) {
    return res.status(403).json({
      success: false,
      error: 'A WEBHOOK_API_KEY is already configured. Remove it from .env first to generate a new one.',
    });
  }

  const newKey = crypto.randomBytes(32).toString('hex');
  res.json({
    success: true,
    message: 'API Key generated! Add this to your .env file as WEBHOOK_API_KEY, then restart the server.',
    api_key: newKey,
    instruction: `In backend/.env, add:\nWEBHOOK_API_KEY=${newKey}`
  });
});

/**
 * POST /api/webhook/telegram/:token
 * 
 * Secure Telegram Webhook endpoint. Incoming updates from Telegram are validated
 * against the bot token and processed by the bot instance.
 */
router.post('/telegram/:token', (req, res) => {
  const { token } = req.params;
  const expectedToken = process.env.TELEGRAM_BOT_TOKEN;

  if (!expectedToken || token !== expectedToken) {
    console.warn('[Telegram Webhook] Unauthorized request received.');
    return res.sendStatus(401);
  }

  try {
    const telegramService = require('../services/telegramService');
    const bot = telegramService.getBotInstance();
    if (!bot) {
      console.error('[Telegram Webhook] Bot is unavailable; asking Telegram to retry the update.');
      return res.sendStatus(503);
    }
    bot.processUpdate(req.body);
  } catch (err) {
    console.error('[Telegram Webhook] Error processing update:', err.message);
    return res.sendStatus(500);
  }

  return res.sendStatus(200);
});

router.callGeminiAI = callGeminiAI;
module.exports = router;
