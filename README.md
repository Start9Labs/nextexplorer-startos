<p align="center">
  <img src="icon.svg" alt="NextExplorer Logo" width="21%">
</p>

# NextExplorer on StartOS

> Everything not listed in this document should behave the same as upstream
> NextExplorer. If a feature, setting, or behavior is not mentioned here, the
> upstream documentation is accurate and fully applicable — see the
> Documentation section of `instructions.md` for links.

[NextExplorer](https://github.com/nxzai/NextExplorer) is a web file manager: browse, upload, preview and share files, with local accounts and per-user home folders. On StartOS its files, its database and its regenerable caches live on three separate volumes, the admin credential is owned by StartOS rather than by the application, non-admin accounts reach only the folders an admin assigns them, and the built-in terminal is disabled. Locations can be added, renamed and removed with actions, StartOS shared volumes granted to the service appear beside them, and files kept in File Browser or FileBrowser Quantum can be imported into a location of their own.

- **Upstream repo:** <https://github.com/nxzai/NextExplorer>
- **Wrapper repo:** <https://github.com/Start9Labs/nextexplorer-startos>

---

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Shared Volumes](#shared-volumes)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

---

## Image and Container Runtime

The upstream image is used with its own entrypoint, and one subcontainer runs the service. The root `Dockerfile` replaces its `node` binary with `node:24.22.1-alpine3.24`'s, a temporary layer that comes out once upstream ships an image on Node 24.22.1 or later. It also patches the backend’s copy engine selection for [CIFS shared volumes](#shared-volumes). A Node/Express backend serves the API and the prebuilt Vue SPA from a single port.

| Property      | Value                                                                 |
| ------------- | --------------------------------------------------------------------- |
| Image         | `nxzai/explorer` + root `Dockerfile`                                  |
| Architectures | x86_64, aarch64                                                       |
| Entrypoint    | Upstream default                                                      |
| Runs as       | root, dropping to uid 1000                                            |
| Subcontainer  | `nextexplorer-sub` — the `primary` daemon, and the one to `attach` to |

The image declares no `USER`. The package launches its entrypoint as root so it can align the application user with `PUID`/`PGID`, chown `/config` and `/cache`, and then `gosu` down to uid 1000. Upstream also supports a non-root launch, but that skips mount ownership preparation.

The same subcontainer runs the `volume-paths` oneshot, and a second subcontainer, `storage-sub`, runs the `prepare-storage` oneshot; both run ahead of the daemon on every start — see [Installation and First-Run Flow](#installation-and-first-run-flow).

Only Docker Hub is a valid source for this image. A GHCR mirror exists but was never made public, and returns 401 rather than 404 — which is easy to misread as the artifact being missing.

### StartOS-managed environment variables

Each variable is applied on every start rather than only at install.

| Variable              | Why                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AUTH_ADMIN_EMAIL`    | Identifies the bootstrapped admin account — `admin@nextexplorer.local`                                                                            |
| `AUTH_ADMIN_PASSWORD` | The credential from the package store; upstream re-asserts it on every start, which is what makes it StartOS-owned                                |
| `SESSION_SECRET`      | Generated once at install and persisted in the package store; overrides upstream's own persisted session secret                                   |
| `TRUST_PROXY`         | `1`, because every request arrives through the OS reverse proxy — see [Network Access and Interfaces](#network-access-and-interfaces)             |
| `VOLUME_ROOT`         | `/mnt/volumes` — see [Volume and Data Layout](#volume-and-data-layout)                                                                            |
| `TERMINAL_ENABLED`    | Forced off — see [Limitations and Differences](#limitations-and-differences)                                                                      |
| `USER_VOLUMES`        | Forced on, so a non-admin account reaches only the folders an admin assigned it — see [Limitations and Differences](#limitations-and-differences) |
| `USER_DIR_ENABLED`    | Forced on, so each account's own space under `/mnt/volumes/_users` is reachable from the UI                                                       |

## Volume and Data Layout

Three volumes, split by durability.

| Volume   | Mount Point                         | Purpose                                                       |
| -------- | ----------------------------------- | ------------------------------------------------------------- |
| `data`   | `/mnt/volumes/<location>`, one each | The user's files                                              |
| `config` | `/config`                           | The SQLite database, the package store, and branding          |
| `cache`  | `/cache`                            | Thumbnails, the session store, and search/folder-size indexes |

`/mnt/volumes` is `VOLUME_ROOT`, and NextExplorer lists each of its immediate subdirectories under **Locations** in the UI (upstream's docs and API call them volumes). It lives on the subcontainer's own filesystem and holds only mounts: each location is a directory at the top of the `data` volume, bound there by name when the service starts, and each granted [shared volume](#shared-volumes) is mounted beside them at `/mnt/volumes/<volume name>`. Locations are therefore fixed for the life of a start, and the location actions restart the service. When `data` holds no location, `main` creates `Files` or the first free numbered variant without taking a granted volume's name.

`_users` is the exception: bound at `/mnt/volumes/_users`, it is `USER_ROOT`, holding one private directory per account, and NextExplorer excludes the name from the Locations list and from the admin's folder picker.

Hidden entries and plain files at the top of `data` are not bound, and a directory another service creates there appears as a location only after the next restart.

Releases up to `4.0.1:2` mounted `data` whole at `/mnt`. The `4.0.1:3` migration rewrites per-account volume assignments, trash zone roots and trash item origins and restore destinations under `/mnt` to `/mnt/volumes`. A marker in the same database transaction keeps a retried migration from rewriting those paths twice. The migration removes assignments that would cover the entire new root and share links made through them, rather than expanding access to shared volumes.

NextExplorer still accepts new assignments that cover the whole storage root. Such an assignment includes shared volumes granted later.

`FileBrowser` exists only after [Import Files from File Browser](#import-files-from-file-browser) has run; it is an ordinary location: rename or remove it with the [Locations](#locations-add-rename-remove) actions, or move its contents into `Files` from the UI.

Other packages mount the `data` volume whole, by name (Jellyfin, Immich, Nextcloud, qBittorrent and others read or write under it), so the volume id is load-bearing.

`/cache` is a mounted volume rather than the container's writable layer so that thumbnail generation has somewhere durable to go without inflating the backup.

The application's database is `/config/app.db`. Search and folder-size indexes live separately in `/cache/index.db` and can be rebuilt. Trash and version metadata stay in the application database; their payloads live in reserved `.nextexplorer` directories within each location or personal folder on `data`, so both are captured by the package's backups.

## File Models

One model: the two secrets the package owns.

| File           | Format | Modelled                | Written by                                |
| -------------- | ------ | ----------------------- | ----------------------------------------- |
| `startos.json` | JSON   | Yes — `FileHelper.json` | Install and the Set Admin Password action |

NextExplorer has no configuration file worth binding: it is configured entirely by environment variables, plus a JSON file and SQLite tables it manages itself.

**Yours, but only through the action:** `adminPassword`. It is written by Set Admin Password and read into `AUTH_ADMIN_PASSWORD` on every start, so it is the source of truth for that account rather than whatever NextExplorer has stored.

**Seeded once and then fixed:** `sessionSecret`, generated at install and never rewritten. It signs the persistent sessions; if it goes missing the package refuses to start rather than switching to upstream's separately managed secret and invalidating existing cookies.

A hand edit to either secret survives — nothing re-asserts them — and `main` holds both with `.const()`, so writing one restarts the service and the new value reaches the container without any further step. That is what carries a rotated password through while the service is running; it is not a reason to edit the file by hand.

## Dependencies

None. [Import Files from File Browser](#import-files-from-file-browser) mounts the `data` volume of whatever package has the id `filebrowser` — File Browser or FileBrowser Quantum, which both keep their files at its root — read-only, and only while it runs.

## Network Access and Interfaces

One interface. The API and the prebuilt SPA share it; with the terminal disabled the service opens no WebSocket at all.

| Interface | Id   | Type | Port | Description                    |
| --------- | ---- | ---- | ---- | ------------------------------ |
| Web UI    | `ui` | ui   | 3000 | The NextExplorer web interface |

The port is bound on the `main` MultiHost and is not masked.

Every request arrives through the OS reverse proxy, which strips whatever `X-Forwarded-For` the client sent and writes the real client address as the only hop. `TRUST_PROXY=1` is what makes NextExplorer read it: left unset, Express reports the proxy as the peer for every request, and the login rate limiter — ten attempts per fifteen minutes — collapses into one bucket shared by everyone on the server, logging a stack trace each time it fires.

`PUBLIC_URL` is deliberately left unset rather than selecting one canonical address from the user's enabled service addresses. The SPA and API share an origin, so they do not need CORS access. With no origin allowlist configured, upstream denies cross-origin browser access; it does not reject same-origin requests. Share links are built client-side from `window.location.origin`.

The session cookie is `Secure` on every address, because the proxy reports `https` upstream whichever address the request arrived on. That is accurate for the LAN and domain addresses, where the OS terminates TLS; on a `.onion`, where it does not, the cookie still reaches the service from any browser that treats an onion as a trustworthy origin.

## Installation and First-Run Flow

There is no first-run screen. Install seeds the store and then asks you for the one value it cannot generate on your behalf:

1. The package store is created and `SESSION_SECRET` is generated into it.
2. A `critical` task is raised pointing at Set Admin Password.
3. If a package with the id `filebrowser` is installed, an `important` task is raised pointing at Import Files from File Browser.
4. Running Set Admin Password writes the credential and clears its task.

`critical` blocks the service from starting, so NextExplorer never serves without an admin password. It also never starts with a partial one: if either secret is somehow absent, the package raises rather than passing an empty value through, because NextExplorer skips its admin bootstrap below six characters and would leave its setup wizard open to whoever reached it first.

On every start thereafter, before the daemon:

- `main` prepares and binds the directories on `data`, including `_users`, into `/mnt/volumes`.
- The `prepare-storage` oneshot runs as root in `storage-sub`, which mounts `data` whole at `/data` and no shared volume, and hands it to uid 1000. The image's own entrypoint chowns `/config` and `/cache` but never the storage, and the resulting failure is a quiet one — browsing works and every write returns `EACCES` — so if uploads and folder creation fail while the UI is otherwise fine, that oneshot's log line is the first thing to read.
- The `volume-paths` oneshot carries NextExplorer's database across shared-volume renames and revocations — see [Shared Volumes](#shared-volumes).

NextExplorer runs its own database migrations and attempts the admin bootstrap before binding the port. Bootstrap failures are logged as warnings rather than aborting startup, so a green health check alone does not prove the admin account was created.

## Shared Volumes

The manifest declares `sharedVolumes: true`, which is what requires StartOS 0.4.3. A user creates a volume under **System → Shared Volumes** and grants it to NextExplorer as read-only or read/write.

`main` reads the grants with `.const()`, so a grant, revocation, rename, access change or availability change restarts the service. Each granted volume is mounted with `tryMountSharedVolume` at `/mnt/volumes/<volume name>`, read-only or writable as granted, so it appears under **Locations** beside the package's own. A volume that is offline is skipped rather than failing the start: StartOS leaves an inaccessible placeholder at its mountpoint, and NextExplorer lists it with nothing inside.

- **Who sees it:** administrators, at once. Other accounts see it only once an administrator adds it in their **Volumes** tab, like any location (`USER_VOLUMES` is forced on).
- **What read/write allows:** everything NextExplorer does to a location — upload, create, copy, rename, move and delete, including into its trash. NextExplorer keeps trash and file versions in a `.nextexplorer` directory at the top of the volume, which other services granted the same volume will see. Files are written as uid 1000; on a CIFS volume they appear owned by `nobody`.
- **Copying to CIFS:** StartOS permits writing but not setting explicit timestamps on these mounts. Copies and the copy step of cross-volume moves into CIFS use NextExplorer’s stream engine, which keeps the copy when the mount refuses to preserve timestamps. Other destinations and directory deletion keep upstream’s native engine.
- **Not backed up:** a StartOS backup of NextExplorer does not include shared volumes. They are backed up on their own.
- **Names not mounted:** a name in use by a location, reserved by NextExplorer (`_users`, `personal`, `share`, `volumes`, `thumbs.db`), beginning with a dot, containing a backslash, or longer than 255 bytes. Location creation does not take a granted name.

### Health check

`Shared Volumes`, present only while a volume is granted. It succeeds naming the volumes it mounted, and fails naming any that were offline or not shown because of a name conflict. It is decided when the volumes are mounted and does not re-check.

### Renames and revocations

The `volume-paths` oneshot stores the effective names by volume ID in `/config/app.db`. It commits that record in the same SQLite transaction as the path changes, before NextExplorer starts.

- **Renamed volume:** moves administrator favorites, recent destinations and folder preferences, volume-space shares (including those kept in trash), account assignment paths, trash paths, access rules and indexing exclusions. Moved access rules keep their order when the new name has no access rule or account label. At a name already in use, only rules that restrict access move. If a read-only rule moves there, hidden rules at that name take precedence. Non-admin favorites and preferences still use the label of their assignment.
- **Offline:** preserves bindings at the granted name. The inaccessible mount placeholder stays there while the source is offline.
- **Name not shown:** parks bindings at an unmounted path until the same volume can use a visible name again.
- **Revoked volume:** removes direct account assignments and active and suspended share links under the volume. A share tied to an account assignment is retired with that assignment.
- **New mount name:** retires stale direct assignments and shares at that name before exposing the volume, including ones left by a removed package-owned location. The search and folder-size indexes are rebuilt after a change in mount names.

Restored shared volumes get new IDs and no grants. Old IDs missing from the restored service's grants are handled as revocations.

## Actions

Five actions, all user-facing. Everything else NextExplorer administers from inside its own UI.

### Set Admin Password

Generates a new random password for the bootstrapped admin account. Run it when the install task prompts, and any time you need to rotate the credential.

- **What it changes:** `adminPassword` in the package store, which reaches the application as `AUTH_ADMIN_PASSWORD` on the next start.
- **Availability:** any status.
- **Confirmation:** once a password is stored, the action warns before it runs that the current password stops working; the first run asks nothing.
- **Cost:** seconds, then a restart.
- **Repeat safety:** safe to re-run; each run generates a fresh password and the previous one stops working once the service restarts.
- **Outputs:** the sign-in email and the new password, the password masked and copyable, shown once.

### Locations: Add, Rename, Remove

Three actions in the **Locations** group manage the directories at the top of the `data` volume. NextExplorer cannot do this itself: its API refuses to create a folder at the root, and its UI offers no rename or delete on a location.

- **Add Location** creates `<name>` on `data`, owned by uid 1000. A service that depends on NextExplorer can run it directly (`access: 'dependent'`) to get a location of its own; for such a caller a location that already exists is a success, not an error.
- **Rename Location** takes a location from a select; the name field beneath it starts at that location's current name.
- **Remove Location** takes a location from a select, with none preselected, and deletes it recursively, only once the field beneath it holds that location's exact name; the handler checks the match again.

Common to all three:

- **Names:** trimmed, at most 255 bytes, no leading dot or path separators. A name reserved by NextExplorer, in use on `data`, or granted as a shared volume is not available.
- **Availability:** any status. Locations are bound when the service starts, so a change made while it runs restarts it.
- **Removal bypasses trash:** the action deletes the whole location, including its reserved `.nextexplorer` directory and all retained trash and versions.
- **Cost:** instant, except that Remove takes as long as deleting the tree.
- **What a rename or removal breaks:** NextExplorer stores per-account volume assignments and share links by path, so accounts given the location in their Volumes tab lose it and share links into it stop resolving. Other services pointed at the path must be re-pointed. Nextcloud's external-storage entries follow on Nextcloud's next start, and the action's result says so when Nextcloud is installed.
- **`Files`:** the default location is created only when `data` holds no location.
- **Outputs:** a one-line confirmation.

### Import Files from File Browser

Copies everything at the root of File Browser's `data` volume into `FileBrowser` on this package's `data` volume, so it appears in NextExplorer as a location named **FileBrowser**. Works for File Browser and FileBrowser Quantum alike, since both share the package id and the volume.

- **What it changes:** creates or extends `FileBrowser` on the `data` volume, and restarts the service when it creates it. File Browser's volume is mounted read-only and never written.
- **Availability:** any status; the action is hidden while no `filebrowser` package is installed, and refuses to run if one is not.
- **Cost:** seconds on btrfs. Every file is cloned with a reflink, so the copy shares extents with the original and consumes no additional space until either side is modified. On a filesystem without reflinks each file is copied in full.
- **Repeat safety:** safe to re-run. A file that already exists at the destination is skipped, so a second run picks up only what File Browser gained since.
- **Outputs:** how many files were imported and their total size, how many were skipped, whether the copies share storage, and the first error if any file could not be read. The same summary is written to the service log as JSON.

Mechanics: a temporary subcontainer of the `nextexplorer` image runs a Node script as root with File Browser's volume at `/import` and this package's `data` volume at `/data`. Directories are created as needed, regular files are cloned with `COPYFILE_FICLONE_FORCE` and copied in full when the clone fails, symlinks are recreated with their original targets, other file types are skipped, and everything created is chowned to uid 1000 with the source's modification time. Hidden entries are copied like any other. An empty source is reported as an error rather than producing an empty location.

**What is not imported:** the File Browser database. Accounts, passwords, per-user folder scopes, share links and settings stay behind; the user re-creates accounts in NextExplorer and grants them the location.

## Tasks

Two tasks, both raised at install. The first blocks the service until you clear it; the second can be dismissed.

| Task                           | Severity    | Raised when                                                      | Cleared when                  |
| ------------------------------ | ----------- | ---------------------------------------------------------------- | ----------------------------- |
| Set Admin Password             | `critical`  | The store holds no admin password                                | The action runs               |
| Import Files from File Browser | `important` | A package with the id `filebrowser` is installed at install time | The action runs, or dismissed |

The admin-password condition is re-evaluated on every init, so that task returns if the password is ever removed from the store. The import task is raised once, on `install` only, so a dismissal holds across restarts and updates.

## Health Checks

| Check            | Displayed        | Method                                                                            |
| ---------------- | ---------------- | --------------------------------------------------------------------------------- |
| `primary`        | "Web Interface"  | `GET /healthz` on the local port                                                  |
| `shared-volumes` | "Shared Volumes" | Mount outcomes, while a volume is granted — see [Shared Volumes](#shared-volumes) |

`/healthz` is an explicit public route mounted ahead of session and auth middleware. It returns HTTP 200 with `{"status":"ok"}` once the server listens. The application factory awaits bootstrap before listening, but bootstrap errors can be warnings; the check does not independently validate the database, credentials, or writable storage.

A failure can mean startup work is still running or the process is down or crash-looping. Check the `prepare-storage` and `volume-paths` logs and the application logs, including database migration or index-move warnings.

## Backups and Restore

`data` and `config` are copied wholesale — `sdk.Backups.ofVolumes('data', 'config')`. No dump step.

- **Included:** every file the user has stored, retained trash and file versions, the SQLite database with its accounts and shares, the uploaded branding, and the package store — so the admin credential and the session secret.
- **Excluded:** every shared volume, and `cache` (thumbnails, sessions and search/folder-size indexes). After restore, users sign in again and NextExplorer rebuilds its caches.
- **Restore:** accounts and passwords return as they were, so the install task does not reappear. Shared-volume bindings follow the rules above.

The database is SQLite and StartOS quiesces the service before syncing, so it is captured at rest rather than hot.

Note the size implication: `data` is the whole file tree, so the backup is as large as what the user has stored.

## Limitations and Differences

1. **The admin password is owned by StartOS, not by NextExplorer.** Upstream's bootstrap re-asserts `AUTH_ADMIN_PASSWORD` on every start rather than only on first run, so a password changed inside NextExplorer's own settings page is reverted on the next restart. Rotate it with the action instead. Accounts created inside NextExplorer are untouched.
2. **The built-in terminal is disabled.** Upstream ships `TERMINAL_ENABLED=true`, which gives any admin a shell inside the service container.
3. **A non-admin account reaches only the folders it was assigned.** With upstream's `USER_VOLUMES=false`, every authenticated account sees every location under `VOLUME_ROOT` and can write to all of it; `USER_DIR_ENABLED=false` then leaves the per-account space unreachable from the UI. Neither flag is settable from inside NextExplorer, so both are forced on here: a new account starts with its own space alone, and the admin grants locations from the account's Volumes tab. Admins are exempt from both and still see everything.
4. **Only Docker Hub is a valid source for the image** — see [Image and Container Runtime](#image-and-container-runtime).
5. **Importing from File Browser carries files only.** Accounts, passwords, folder scopes and share links are not converted — see [Import Files from File Browser](#import-files-from-file-browser).
6. **No riscv64 build.** x86_64 and aarch64 only.
7. **Locations are bound at start.** Adding, renaming or removing one restarts the service — see [Volume and Data Layout](#volume-and-data-layout).
8. **A permanent delete can empty a writable volume.** NextExplorer does not consistently guard volume roots before recursive removal. It checks the target's permission, not the rules on every descendant.
9. **A volume-space share can cross locations through symbolic links.** NextExplorer checks the resolved path against `VOLUME_ROOT`, not the directory that was shared. Paths reached through account assignments are confined to the assignment's root.

---

## Quick Reference for AI Consumers

```yaml
package_id: nextexplorer
image: nxzai/explorer # + root Dockerfile (Node runtime and CIFS copy patch)
architectures:
  - x86_64
  - aarch64
subcontainers:
  - nextexplorer-sub # the running daemon, and the volume-paths oneshot
  - storage-sub # the prepare-storage oneshot; data whole at /data, no shared volumes
volumes:
  data: /mnt/volumes/<location> # one bind per location, plus _users
  shared: /mnt/volumes/<volume name> # sharedVolumes: true; optional mounts
  config: /config
  cache: /cache
file_models:
  - /config/startos.json
startos_managed_env_vars:
  - AUTH_ADMIN_EMAIL
  - AUTH_ADMIN_PASSWORD
  - SESSION_SECRET
  - TRUST_PROXY # "1"
  - VOLUME_ROOT # /mnt/volumes
  - TERMINAL_ENABLED # forced false
  - USER_VOLUMES # forced true
  - USER_DIR_ENABLED # forced true
dependencies: none # import-from-filebrowser mounts filebrowser's data volume without declaring it
interfaces:
  ui: { type: ui, port: 3000 } # API and SPA on the same port
actions:
  - set-admin-password
  - add-location # group Locations; access: dependent
  - rename-location # group Locations
  - remove-location # group Locations; recursive delete
  - import-from-filebrowser # files only, reflinked into FileBrowser on data
tasks:
  - { action: set-admin-password, severity: critical }
  - { action: import-from-filebrowser, severity: important } # only when filebrowser is installed at install time
health_checks:
  - primary # the daemon's ready check, displayed "Web Interface"
  - shared-volumes # only while a volume is granted
```
