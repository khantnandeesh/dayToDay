# DayToDay

A private workspace: an encrypted vault, file storage, a Python editor, and an MCP server that lets AI apps use them with your permission.

## Run it

Needs Node.js 20.19 or newer.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. With no settings it uses a temporary database, and prints sign-in codes in the terminal. Sign in with `admin@example.com` / `local-dev-password`. That account exists only in this mode.

For real use, copy `.env.example` to `backend/.env` and fill it in.

## Layout

| Path | What it is |
| --- | --- |
| `frontend/` | React, Vite, Tailwind and [shadcn/ui](https://ui.shadcn.com). Hosted on Vercel, which forwards `/api`, `/mcp`, `/oauth` and `/.well-known` to the backend. |
| `backend/` | Express and MongoDB. Hosted on Heroku. |
| `backend/mcp/` | MCP server and its OAuth sign-in |
| `backend/scripts/account.js` | Account recovery from the server's terminal |

## Connect an AI app

Add `https://<your site>/mcp` as a custom connector or remote MCP server. The app sends you to DayToDay to sign in and choose what it may do. Disconnect it at any time under Settings.

Vault tools also need you to open the vault for AI apps, for 15 minutes to 2 hours.

## Security

- **Vault:** encrypted in the browser with AES-256-GCM. The key comes from the master password through PBKDF2-SHA-256 (600,000 rounds) and cannot be reset or recovered.
- **AI access to the vault:** the one case where the server gets the vault key. It is sealed for the trip with ML-KEM-768, kept in memory only, and dropped when the time is up.
- **Sign-in:** bcrypt passwords and a second step by email or authenticator app, with recovery codes. Admins always need the second step.
- **Sessions and app tokens:** random values, stored only as SHA-256 hashes, and revocable at once.
- **Drive:** files are encrypted by the storage provider, not end to end. Put secrets in the vault.
- **Python:** in production, scripts run on outside services. Do not put secrets in them.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start both parts |
| `npm run lint` | Check the frontend code |
| `npm run build` | Build the frontend |
| `npm run test:mcp` | Test the backend and every MCP tool against a temporary server |
| `npm run account` | List accounts. Add an email to get a one-time password reset link, plus `--admin`, `--email <new>` or `--reset-2fa`. On Heroku: `heroku run npm run account -- <email>` |
