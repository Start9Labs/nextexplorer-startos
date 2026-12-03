# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

**Start every task at the recipe index** — `../start-technologies/projects/start-sdk/docs/src/recipes.md`
(or <https://docs.start9.com/packaging/recipes.html>). It maps an intent ("prompt the user to create
admin credentials", "expose a web UI") to the constructs, the reference pages, and a named production
package to copy. Find the recipe before you read this package's neighbours: a package you reach by
grepping may be non-conformant, and the recipe outranks it.

Freshly scaffolded? Work the
[New Package Checklist](../start-technologies/projects/start-sdk/docs/src/new-package-checklist.md)
(or <https://docs.start9.com/packaging/new-package-checklist.html>) from top to bottom. It is a
guide page, not a file in this repo — read it, don't copy it in.

Keep `README.md` (technical reference for an AI support or administering agent) and
`instructions.md` (end-user docs) in sync with your changes. This file restates neither:
whoever changes the package has both, so it carries only what they don't — repo mechanics,
a change that looks right and is not, where the next thing gets added, a naming trap, a
build or test invocation particular to this repo.

**Fix a defect you spot rather than reporting it** — you have the package open and the
context to be sure. File **a GitHub issue on this repo** only when the call isn't yours to
make: you can't pin the cause down, two defensible fixes exist, or it's too large to ride on
the work in hand. An open issue is a report, not a queue — implement one when you're asked
to or when it's labelled `Approved`, then close it with `Closes #<n>`.

Don't record work in the repo instead: no `TODO.md`, no `NOTES.md`, no `PLAN.md`. What you
verified, tried, and decided belongs in the commit message and the PR body.

## This repo

- **Leave the daemon exec user unset.** The entrypoint needs root to prepare ownership of the config and cache mounts before dropping to uid 1000.
- **Keep the `prepare-storage` oneshot, in its own subcontainer.** The entrypoint never chowns the storage, so without it every write fails silently; in `nextexplorer-sub` its recursive chown would re-own the user's shared volumes.
- **Never mount `data` whole under `/mnt/volumes`.** Shared volumes mount there at `/mnt/volumes/<name>`, the path every package uses; a mountpoint inside `data` survives revocation and catches writes. Locations are bound one by one, so a location change needs a restart.
- **Keep the `volume-paths` oneshot and the `sharedVolumes` record in `startos.json`.** NextExplorer keys favorites, shares, rules and account assignments by path; without them a rename breaks those, and a revoked volume's share links open whichever volume later takes its name.
- **Never substitute an empty string for a missing secret.** NextExplorer skips its admin bootstrap below six characters and leaves its setup wizard open.
- **Don't change the env `main.ts` forces.** Turning `USER_VOLUMES` or `USER_DIR_ENABLED` off gives every account every location, and setting `PUBLIC_URL` pins CORS to one of the several addresses StartOS serves.
