# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

## This repo

- **Leave the daemon exec user unset.** The entrypoint needs root to prepare ownership of the config and cache mounts before dropping to uid 1000.
- **Keep the `prepare-storage` oneshot, in its own subcontainer.** The entrypoint never chowns the storage, so without it every write fails silently; in `nextexplorer-sub` its recursive chown would re-own the user's shared volumes.
- **Never mount `data` whole under `/mnt/volumes`.** Shared volumes mount there at `/mnt/volumes/<name>`, the path every package uses; a mountpoint inside `data` survives revocation and catches writes. Locations are bound one by one, so a location change needs a restart.
- **Commit shared-volume IDs with their path rewrites in `app.db`.** Retrying a committed name swap with stale IDs reassigns shares and account access.
- **Don't change the env `main.ts` forces.** Turning `USER_VOLUMES` or `USER_DIR_ENABLED` off gives every account every location, and setting `PUBLIC_URL` pins CORS to one of the several addresses StartOS serves.
