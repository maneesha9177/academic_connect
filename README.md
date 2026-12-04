# VIIT Smart Timetable & Notification System

A web portal and Telegram bot for managing timetables, class notes, announcements, and schedules for the VIIT AI&DS branch.

## Telegram Bot Webhook Integration

The Telegram bot has been converted from long polling to Webhooks. Updates from Telegram are received directly through the Express web server, eliminating the need for a separate background worker service.

### Environment Variables

Ensure the following variables are configured:

- `TELEGRAM_BOT_TOKEN`: The API token obtained from @BotFather.
- `APP_URL`: The publicly reachable HTTPS base URL of your backend server. Telegram cannot deliver webhooks to `http://localhost`.
- `RENDER_EXTERNAL_URL`: Automatically provided by Render for Web Services (e.g., `https://smart-timetable.onrender.com`). Used as the webhook base URL in production.

For local development, Telegram cannot send webhook updates directly to your computer. Use a publicly reachable HTTPS tunnel for `APP_URL`, or test the bot on its deployed HTTPS service. The application does not switch to polling automatically, so local startup will not take over a production bot.

## Database Persistence

SQLite is the default for local development and stores data in `backend/timetable.db`.
To keep SQLite data across deployments, mount persistent storage and set
`SQLITE_DB_PATH` to a file inside that mount. Without a persistent disk, an
ephemeral deployment can lose its SQLite database when the service restarts or
is redeployed. Alternatively, configure `DATABASE_TYPE=mysql` and the `DB_*`
variables to use a persistent MySQL database.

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
