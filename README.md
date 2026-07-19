# VIIT Smart Timetable & Notification System

A web portal and Telegram bot for managing timetables, class notes, announcements, and schedules for the VIIT AI&DS branch.

## Telegram Bot Webhook Integration

The Telegram bot has been converted from long polling to Webhooks. Updates from Telegram are received directly through the Express web server, eliminating the need for a separate background worker service.

### Environment Variables

Ensure the following variables are configured:

- `TELEGRAM_BOT_TOKEN`: The API token obtained from @BotFather.
- `APP_URL`: The base URL of your backend server (e.g., `http://localhost:5000` or the public staging URL).
- `RENDER_EXTERNAL_URL`: Automatically provided by Render for Web Services (e.g., `https://smart-timetable.onrender.com`). Used as the webhook base URL in production.

### Automatic Webhook Registration

Upon server startup, the application automatically registers the webhook with Telegram. It builds the secure webhook URL structure:

```
<BASE_URL>/api/webhook/telegram/<TELEGRAM_BOT_TOKEN>
```

By appending the secret bot token to the path, we ensure that only authorized requests originating from Telegram can trigger bot logic.

---

## Deployment on Render

To deploy the application to Render:

1. **Web Service Only**: Since the background worker is removed, you only need to run a single Web Service.
2. **Configuration (`render.yaml`)**:
   - The repository contains a `render.yaml` template configured to deploy the Web Service.
   - Simply connect your repository to Render, and Render will automatically detect the blueprint from `render.yaml`.
3. **Environment Variables on Render Dashboard**:
   - Navigate to your Web Service -> **Environment**.
   - Add `TELEGRAM_BOT_TOKEN` with your bot's token.
   - Render automatically provides `RENDER_EXTERNAL_URL` inside the service environment, which will be used automatically on startup.

---

## Local Development

### Backend Setup
1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Copy `.env.example` to `.env` and fill in the values:
   ```bash
   cp .env.example .env
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Start the server:
   ```bash
   npm start
   ```

### Frontend Setup
1. Navigate to the frontend directory:
   ```bash
   cd frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
