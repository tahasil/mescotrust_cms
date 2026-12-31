# MESCO Trust CMS

Next.js 14 CMS with MongoDB, NextAuth, and Ant Design admin.

## Stack

- **Framework:** Next.js 14 (App Router), 14.2.35 or later. Before hosting on a Windows server, move to 15.5.28 or later (see AGENTS.md section 1)
- **Runtime:** Node.js 20 or later
- **Database:** MongoDB (Mongoose)
- **Auth:** NextAuth (Credentials)
- **Admin UI:** Ant Design 5.x

The full guide for developers is [AGENTS.md](AGENTS.md). Staff instructions are in the admin itself, under **Documentation**.

## Setup

1. **Clone and install**

   ```bash
   npm install
   ```

2. **Environment**

   Copy `.env.example` to `.env`, the only environment file, and fill it in. At least:

   - `MONGODB_URI` — MongoDB connection string
   - `NEXTAUTH_SECRET` — long random string (e.g. `openssl rand -base64 32`)
   - `NEXTAUTH_URL` and `NEXT_PUBLIC_SITE_URL` — the site's address. Use `http://localhost:3000` locally and the public HTTPS address on the server. Donors are sent back to it after paying, and `NEXT_PUBLIC_SITE_URL` is read at build time, so build again after changing it.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` — for the initial admin user (used by seed)

3. **Seed initial admin**

   ```bash
   npm run seed
   ```

   Creates one Admin user from `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Run once after DB is available.

4. **Run**

   ```bash
   npm run dev
   ```

   - Public: http://localhost:3000  
   - Admin: http://localhost:3000/admin  
   - Health: http://localhost:3000/api/health  

## Reserved paths

These slugs cannot be used for CMS pages: `admin`, `blog`, `events`, `contact`, `search`, `api`, `preview`, `donation`, `sitemap.xml`, `robots.txt`. Enforced in admin when saving page slug.

## API overview

`/api/public/*` needs no sign-in, `/api/admin/*` needs a session with the right permission, and `/api/health` answers 200 when the database is connected. See [docs/API.md](docs/API.md) and [docs/TECHNICAL_DESIGN.md](docs/TECHNICAL_DESIGN.md).

New block types (components) require implementing the React component and registering it in the component map (code deploy). See [docs/NEW_SITE_COMPONENT_CHECKLIST.md](docs/NEW_SITE_COMPONENT_CHECKLIST.md).

## How to edit, add, or remove components

### Blocks on a page (page builder)

When **editing a page** (Admin → Content → Pages → a page):

- **Add a block:** click **Add Component**, or the small plus between two blocks, and pick one.
- **Edit a block:** click it, then its pencil icon. Change it in the panel and click **Update**.
- **Move, copy or remove:** drag it, use the arrows in **Layers**, or the **Duplicate** and **Delete** icons.
- **Hide without deleting:** the eye icon in **Layers**.
- **Save:** **Save draft**, or **Update live page** when the page is published. **Publish** puts a draft online.

### Component definitions (Components library)

In **Admin → Components** you can manage block *types* (Paragraph, Heading, Image, or custom):

- **Add:** Click **Add component**, fill name, display name, base component (must match a type that exists in code: e.g. `Paragraph`, `Heading`, `Image`), and category. Save.
- **Edit:** Click **Edit** on a row to change display name, category, or active status.
- **Remove:** Click **Delete**. You can only delete a component that is not used on any page; otherwise deactivate it instead.

New block *types* (e.g. a new "Button" component) require adding the React component under `components/cms/blocks/` and registering it in `components/cms/ComponentRenderer.js` (code change), then you can add a component definition in the admin that uses that `baseComponent` name.

## Scripts

- `npm run dev` — development server
- `npm run build` — production build (needs about 1.2 GB of memory)
- `npm run start` — production server
- `npm run seed` — create the first admin user (set ADMIN_EMAIL, ADMIN_PASSWORD)
- `npm run backup-db` — full database backup outside the repository
- `npm run lint` — ESLint

There is no `npm test`. The test scripts, and which of them reach the database, are listed in AGENTS.md section 6.
