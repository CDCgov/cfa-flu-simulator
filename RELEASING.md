# Releasing

Releases use annotated `v<version>` tags and a `CHANGELOG.md` generated from [conventional commits](https://www.conventionalcommits.org/en/v1.0.0/) (`feat:`, `fix:`, `docs:`, etc.).
Run `plz hooks install` once per clone to enable the `commit-msg` hook.

## Create a release

From an up-to-date `main` branch:

```sh
plz release          # interactive bump prompt
plz release patch    # or minor, major, 0.1.0
```

This bumps `package.json`, `model/Cargo.toml`, and `model/Cargo.lock`, regenerates `CHANGELOG.md`, and offers to commit (`release: v<version>`) and tag (`v<version>`).

Push the commit and tag:

```sh
git push origin main --follow-tags
```

## Undo a local release (before pushing)

```sh
git tag -d v<version>
git reset HEAD~1
```
