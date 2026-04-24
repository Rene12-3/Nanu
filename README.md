# Learning Bridge Chatbot

A simple web chatbot for three user roles:

- Child
- Parent
- Lecturer

It is designed to stay short, supportive, bilingual, and accessibility-aware.

## Features

- Role-aware prompting
- English and simple Swahili support
- Child-safe and gentle tone
- "Simplify this" and "Repeat" helper actions
- OpenAI-powered API route using the Responses API
- SQLite-backed local database
- Caregiver sign-in with learner access mapping

## Run locally

1. Install dependencies:

```bash
npm install
```

2. Create an environment file:

```bash
copy .env.example .env.local
```

3. Add your OpenAI API key to `.env.local`

Optional environment values:

```bash
APP_URL=http://localhost:3000
STORAGE_MODE=sqlite
DATABASE_PATH=
SESSION_COOKIE_NAME=learning_bridge_session
```

If `STORAGE_MODE=sqlite` and `DATABASE_PATH` is empty, the app uses `data/learning-bridge.db`.
If `STORAGE_MODE=memory`, the app keeps profiles, sessions, and progress in memory only.

4. Start the app:

```bash
npm run dev
```

5. Open [http://localhost:3000](http://localhost:3000)

## Main files

- `app/page.tsx` - chat interface
- `app/api/chat/route.ts` - model request handler
- `app/api/auth/route.ts` - caregiver sign-in and session handling
- `app/api/progress/route.ts` - learner progress and profile state
- `app/api/health/route.ts` - health and readiness check
- `lib/database.ts` - SQLite connection and schema initialization
- `lib/system-prompt.ts` - role and language prompt rules

## Deploy

The app is now production-aware:

- session cookies become `secure` automatically in `NODE_ENV=production`
- the SQLite file path can be overridden with `DATABASE_PATH`
- session cookie name can be overridden with `SESSION_COOKIE_NAME`
- caregiver passwords use salted `scrypt` hashing
- expired sessions are removed automatically during reads
- a health endpoint is available at `/api/health`
- health returns `503` when required server env is missing
- Next.js builds in `standalone` mode for container deployment

Build and run with Docker:

```bash
docker build -t learning-bridge .
docker run -p 3000:3000 --env-file .env.local learning-bridge
```

Or with Compose and a persistent volume:

```bash
docker compose up --build
```

For production environment setup:

1. Copy `.env.production.example` to your real production secret store.
2. Set `APP_URL` to your real HTTPS domain.
3. Set `OPENAI_API_KEY`.
4. Choose a storage mode:
   - `STORAGE_MODE=memory` for a simple Vercel demo deploy
   - `STORAGE_MODE=sqlite` only for hosts with persistent filesystem storage
5. If using SQLite, keep `DATABASE_PATH` on persistent storage.
5. Check `/api/health` after deploy.

For a hosted rollout, the next recommended step is replacing local SQLite with a managed database and replacing local caregiver auth with a hosted identity provider.

## Deploy to Vercel

Vercel does not support persistent local SQLite storage in serverless functions, so use memory mode for a shareable demo.

Official references:

- [Next.js on Vercel](https://vercel.com/docs/frameworks/nextjs)
- [Is SQLite supported in Vercel?](https://vercel.com/guides/is-sqlite-supported-in-vercel)
- [Postgres on Vercel](https://vercel.com/docs/postgres)

Recommended Vercel environment variables:

```bash
OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gpt-4.1-mini
APP_URL=https://your-project-name.vercel.app
STORAGE_MODE=memory
DATABASE_PATH=
SESSION_COOKIE_NAME=learning_bridge_session
```

Steps:

1. Push this project to GitHub.
2. Import the GitHub repo into Vercel.
3. Add the environment variables above in the Vercel project settings.
4. Deploy.
5. Share the generated `https://...vercel.app` URL with friends.

Important note:

- `STORAGE_MODE=memory` is good for demos, but learner profiles, caregiver sessions, and progress can reset between deployments or server instances.
- For a real persistent public app, switch from SQLite to a managed Postgres provider such as Neon through Vercel Marketplace integration.
