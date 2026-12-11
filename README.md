# askany

An anonymous question box: owners sign in, create a box, choose a public-link theme, and share it. Visitors can send questions without creating an account; only the owner can read the inbox.

## Run locally

```sh
npm install
npm run dev
```

Without Supabase credentials the app uses a browser-local demo inbox. Demo data is stored in local storage on that device and is not shared with other devices.

## Connect Supabase

1. Create a Supabase project. For a new database, run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor. For a database created from the previous askany schema, run [`supabase/theme_migration.sql`](supabase/theme_migration.sql) instead.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project API settings.
3. In Supabase Authentication, enable email sign-in and configure the site URL plus redirect URLs for your local and deployed app.
4. Restart the dev server. Owners sign in through an emailed one-time link; public question submitters need no account.

The public database functions return only the box's display fields and accept question text. Anonymous visitors have no direct table access; row-level security lets authenticated owners read only their own boxes and questions. Do not put a Supabase service-role key in this frontend.

For deployment, configure your static host to serve `index.html` for `/box/*` routes so shared links load the client-side app.