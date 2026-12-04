# Online Drive

A self-hosted, Google-Drive-style file manager.

- **Drag & drop uploads**: files _and whole folders_ (structure is preserved), dropped anywhere on the page. Uploads stream to disk, so large files are fine.
- **Folders**: create, rename, move, copy, delete, breadcrumbs, filter and sort.
- **Drag & drop inside the drive**: drag items onto a folder to move them (hold Shift to copy), or onto the floating trash to delete them. Right-click menus, keyboard shortcuts, and **Ctrl/⌘+K search** across the whole drive.
- **In-browser preview**: images, video and audio (with seeking), PDF, and text/code files.
- **One-time download links**: every download goes through a single-use link that **only works for a signed-in user** (see below).
- **Plain storage**: files are stored unencrypted with their real names and folders. The storage directory _is_ the drive, so anything you copy into it shows up in the web UI immediately.
- Shared drive with accounts: the first visit creates the admin, and the admin adds users. There is no public sign-up.

Stack: TanStack Start (React 19, rsbuild) · Mantine 9 · PostgreSQL via Drizzle ORM + postgres.js.

## Symbolic links

Symlinks inside the storage directory are followed wherever they point. You can link in other disks or shares without copying anything, for example `ln -s /mnt/media storage/Media`.

- A linked folder behaves like any other folder: browse, preview, download, upload, rename, move and delete all work inside it, and **changes are made in the target location**. Anything you link is readable and writable by every user of the drive.
- Users can't create symlinks through the app. Only you (the host operator) decide what gets exposed.
- Linked entries are marked with a link icon. Deleting a link entry removes only the link, never what it points to.
- Uploads into a linked folder on another disk work. They're copied across instead of hard-linked.
- Moving a link whose target is a _relative_ path (`ln -s ../x`) to a different depth breaks it. Prefer absolute targets.
- A link the server can't follow is still listed, marked **"Link target unavailable"**. Hover it to see why; admins also see the target path. It can only be renamed or deleted. The server also logs each one once, including a scan at startup: `[storage] broken symlink "Media" -> /mnt/media (target not found inside this server) …`.

### Symlinks in Docker

A symlink is resolved by the **container's** filesystem, not the host's. The container only sees what you mount, normally just `./storage → /data`. So on the host `storage/Media -> /mnt/media` works, but inside the container `/mnt/media` doesn't exist and the link shows as unavailable. A relative link that leaves the storage folder (`-> ../media`) breaks the same way. Links that stay inside the storage folder work everywhere.

Pick one fix in `docker-compose.yml` under `volumes:`, then run `docker compose up -d`:

1. **Mount the folder directly. No symlink needed** (simplest):

   ```yaml
   - /mnt/media:/data/Media
   ```

   Remove the `storage/Media` symlink first: a mount point can't be a symlink.

2. **Keep the symlink**, and mount its target at the _same absolute path_. This only works for absolute links (`ln -s /mnt/media …`, not `../media`):

   ```yaml
   - /mnt/media:/mnt/media
   ```

Either way the container runs as uid 1000 (`node`), which needs read access (and write access, to change files) on the target. Otherwise the link shows as unavailable with "permission denied". Fix the ownership or permissions, or set `user:` in the compose file.

## Drag & drop, menus and shortcuts

- **Drag** a file or folder (or the whole selection) onto a folder to **move** it. Drop targets are folder rows and cards, the sidebar tree (collapsed folders open if you hover for a moment) and the parent folders in the breadcrumb. Hold **Shift** while dropping to **copy** instead (Ctrl or Alt also work).
- While you drag, a **trash** target appears at the bottom of the page. Dropping onto it asks for confirmation, because deleting is permanent.
- **Copying** never overwrites anything: a name clash gives `report (1).pdf`, so copying into the same folder makes a duplicate. Copying a symbolic link copies what it points to. Links nested inside a copied folder stay links.
- **Right-click** an item to open its menu, or a selection for bulk actions. Right-click empty space for New folder, Upload and Paste.
- Native drag & drop is a desktop-browser feature. On touch devices, use the menus (long-press opens the context menu) and the Move button.

| Keys                  | Action                                             |
| --------------------- | -------------------------------------------------- |
| Ctrl/⌘+K              | Search every folder by name                        |
| ?                     | List all shortcuts                                 |
| Ctrl/⌘+A, Esc         | Select all / clear the selection (or cancel a cut) |
| Enter, F2             | Open / rename the selected item                    |
| Delete (⌘+⌫ on a Mac) | Delete the selection (asks first)                  |
| Ctrl/⌘+X, C, V        | Cut / copy the selection, paste into this folder   |
| Alt+↑                 | Go to the parent folder                            |
| Shift+N, Shift+U      | New folder / upload files                          |

Search walks the drive on the server, following symlinked folders but never visiting the same real folder twice. To keep a huge mounted tree from stalling it, it stops after 2.5 s, 50,000 entries or depth 32, and says so when that happens.

## How the download links work

- Clicking **Download** creates a link and opens it right away. **Get one-time link** creates one you can send to another user.
- A link works **once**, only for a **signed-in** user, and expires after `DOWNLOAD_LINK_TTL_HOURS` (default 24h).
- If someone who isn't signed in opens a link, they are sent to the login page first. The link is not used up, so chat-app link previews can't burn it.
- The file is opened before the link is marked as used, so a missing file never wastes a link. The "mark as used" step is a single atomic `UPDATE … WHERE used_at IS NULL`, so if two people open the link at the same moment, only one of them gets the file.
- Links are 256-bit random tokens, and only their SHA-256 hash is stored in the database. `HEAD` requests never use up a link.
- Trade-offs: an interrupted download still uses up the link (there is no resume). Renaming or moving a file invalidates its open links. Previews stream the file to signed-in users, which is needed for video seeking and PDFs.

## Configuration (`.env`)

| Variable                                   | Default                         |                                                 |
| ------------------------------------------ | ------------------------------- | ----------------------------------------------- |
| `DB_HOST`, `DB_USER`, `DB_PASS`, `DB_NAME` | required                        | PostgreSQL connection                           |
| `DB_PORT`                                  | `5432`                          |                                                 |
| `STORAGE_ROOT`                             | `./storage` (`/data` in Docker) | Where the drive's files live                    |
| `DOWNLOAD_LINK_TTL_HOURS`                  | `24`                            | How long an unused link stays valid             |
| `SESSION_TTL_DAYS`                         | `30`                            | Login session lifetime                          |
| `COOKIE_SECURE`                            | `false`                         | Set `true` when served over HTTPS               |
| `DB_AUTO_CREATE`                           | `true`                          | Create `DB_NAME` on startup if it doesn't exist |
| `DB_AUTO_MIGRATE`                          | `true`                          | Apply pending migrations on startup             |
| `DB_MAINTENANCE_DB`                        | `postgres`                      | Database used to run `CREATE DATABASE`          |

See `.env.example`.

## Development

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck
npm run lint
```

## Database & migrations

Migrations are versioned SQL files in `drizzle/`, generated from the schema in `src/server/db/schema.ts`. By default the app bootstraps itself on startup, like Sequelize with auto-sync:

1. If `DB_NAME` doesn't exist, it is created. This needs the `CREATEDB` privilege; set `DB_AUTO_CREATE=false` to skip it.
2. Pending migrations are applied. This is guarded by a Postgres advisory lock, so several instances can start at once safely; set `DB_AUTO_MIGRATE=false` to skip it.

The same steps are also available as commands, mirroring sequelize-cli:

| Command                                         | sequelize-cli equivalent     | What it does                                        |
| ----------------------------------------------- | ---------------------------- | --------------------------------------------------- |
| `npm run db:create`                             | `db:create`                  | Create `DB_NAME` if it doesn't exist                |
| `npm run db:migrate`                            | `db:migrate`                 | Apply pending migrations                            |
| `npm run db:status`                             | `db:migrate:status`          | List migrations as `up` / `down`                    |
| `npm run db:setup`                              | —                            | `db:create` + `db:migrate`                          |
| `npm run db:generate -- --name <name>`          | `migration:generate`         | Diff the schema into a new SQL migration            |
| `npm run db:generate -- --custom --name <name>` | `migration:generate` (empty) | Empty migration for hand-written SQL / data changes |

To change the schema:

```bash
# 1. edit src/server/db/schema.ts
npm run db:generate -- --name add_something   # 2. writes drizzle/000N_add_something.sql
npm run db:status                             # 3. shows it as "down"
npm run db:migrate                            # 4. or just restart the app
```

Commit the generated files in `drizzle/`, including `drizzle/meta/`. The applied migrations are recorded in `drizzle.__drizzle_migrations`.

Drizzle has no down migrations, so there's no `db:migrate:undo`. To revert a change, generate a new migration that undoes it.

## Docker

The image is multi-stage. The runtime image contains only the self-contained server bundle, the SQL migrations and `srvx` (which has no dependencies), plus `tini`. It runs as the unprivileged `node` user (uid 1000).

```bash
docker compose up -d --build
```

`docker-compose.yml` mounts `./storage` to `/data`, reads DB credentials from `.env`, and reaches Postgres on the host through `host.docker.internal`. Make sure the host's Postgres accepts connections from the Docker network: `listen_addresses` in `postgresql.conf` plus a matching line in `pg_hba.conf`. On Linux you can instead use `network_mode: host` and keep `DB_HOST=127.0.0.1`.

The host storage directory must be writable by uid 1000, or set `user:` in the compose file.

### Building & pushing the image

`build-image.sh` builds the image with `docker-compose.build.yml` and pushes it to a registry, the same way as FMS-Backend:

```bash
./build-image.sh                                # → localhost:5080/online-drive:latest (build + push)
./build-image.sh -u registry.example.com -t 1.2.0
./build-image.sh -n                             # build only, don't push
COMPOSE="podman compose" ./build-image.sh       # use Podman instead of Docker
```

`docker-compose.yml` references the same `${URL}/online-drive:${TAG}` image, so on a server you can run `URL=… TAG=… docker compose pull && docker compose up -d` instead of building there.

Without compose:

```bash
docker build -t online-drive .
docker run -d -p 3000:3000 --env-file .env \
  -e DB_HOST=host.docker.internal --add-host host.docker.internal:host-gateway \
  -v /path/to/your/files:/data online-drive
```

## Project layout

```
src/server/           server-only code (*.server.ts are import-protected from the client)
  env.server.ts       env parsing
  db.server.ts        postgres.js + drizzle; bootstraps the DB on first use
  migrate.server.ts   create-database / migrate / status (shared with the CLI)
  db/schema.ts        users, sessions, download_tokens
  auth.server.ts      scrypt passwords, sessions, login rate limiting
  storage.server.ts   filesystem access (path-traversal safe; follows symlinks)
  fns/                server functions (auth, users, drive)
src/routes/
  _authed/drive.$.tsx the drive UI (folder path = URL splat; ?preview=<name> opens a file)
src/components/drive/ listing views, menus, search palette (DriveSearch), trash drop target
src/lib/              client helpers: dnd.ts (drag state + drop targets), clipboard.ts,
                      drive-ops.ts (move/copy + refresh), shortcuts.ts (key list + guards)
  api/upload.ts       streaming PUT upload
  api/preview.$.ts    inline preview with Range support
  d.$token.ts         the one-time download endpoint
  api/health.ts       health check (DB + storage)
drizzle/              generated SQL migrations (commit these)
scripts/db.ts         `npm run db:*` CLI
```
