# Silly Goose

Paste a YouTube link, get a structured breakdown: tools and models mentioned,
jargon explained, arguments and tips pulled out. Lives at sillygoose.tv.

## Stack

- TypeScript on Node 24, Hono for HTTP with server-rendered JSX
- Postgres via Drizzle ORM; pg-boss for the job queue (also in Postgres)
- Vite bundles the small amount of browser code and CSS into `public/assets`
- Two Heroku processes: `web` and `worker` (see `Procfile`)

## Local development

```bash
cp .env.example .env
npm install
createdb sillygoose_dev
npm run db:migrate
npm run dev
```

Then open http://localhost:3000.

## Layout

```
src/
  config.ts        validated environment settings
  db/              Drizzle schema, client, pg-boss queue
  web/             Hono server, routes, JSX pages
  worker/          background job handlers
  client/          browser code and CSS (bundled by Vite)
drizzle/           generated SQL migrations
```
