# askany

An anonymous question box: owners sign in, create a box, choose a public-link theme, set a public username, add an account-wide logo, and share it. Visitors can send questions without creating an account; only the owner can read the inbox.

## Run locally

```sh
npm install
npm run dev
```

Without Supabase credentials the app uses a browser-local demo inbox. Demo data is stored in local storage on that device and is not shared with other devices.

## Connect Supabase

1. Create a Supabase project. For a new database, run [`supabase/schema.sql`](supabase/schema.sql) in the SQL Editor. For an existing askany database, run [`supabase/profile_logo_migration.sql`](supabase/profile_logo_migration.sql), [`supabase/premium_themes_migration.sql`](supabase/premium_themes_migration.sql), [`supabase/randomize_existing_box_slugs.sql`](supabase/randomize_existing_box_slugs.sql), [`supabase/delete_box_migration.sql`](supabase/delete_box_migration.sql), [`supabase/rate_limit_migration.sql`](supabase/rate_limit_migration.sql), and [`supabase/username_migration.sql`](supabase/username_migration.sql); if it predates public themes, run [`supabase/theme_migration.sql`](supabase/theme_migration.sql) first. Randomizing existing slugs changes each box's share URL, so share the new links afterward.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project API settings.
3. In Supabase Authentication, enable email sign-in and configure the site URL plus redirect URLs for your local and deployed app.
4. Restart the dev server. Owners create accounts and sign in with email and password; public question submitters need no account.

The public database functions return only the box's display fields and accept question text. The optional per-box username and account-wide PNG, JPG, or WebP logo (up to 1 MB) appear on public pages; question senders remain anonymous. Anonymous submissions are limited to 10 per source IP every five minutes; only an HMAC of the IP is stored in a private schema. Anonymous visitors have no direct table access; row-level security lets authenticated owners read only their own boxes and questions. Do not put a Supabase service-role key in this frontend.

For deployment, configure your static host to serve `index.html` for `/box/*` routes so shared links load the client-side app.