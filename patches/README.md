# Carried patch

`cifs-copy.patch` uses NextExplorer’s stream engine for copies into StartOS CIFS mounts. Retire it, its build stage, and the `upstream-project` submodule when the published image supports these copies without losing local directory metadata or changing deletes. Restore the upstream `LICENSE` as a regular file when removing the submodule.
