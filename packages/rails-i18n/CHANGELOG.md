# Changelog

## 0.2.5 (unreleased)

- A scope string with a leading dot, like `scope: '.devise.sessions.new'`, finds its translation instead of showing it as missing, as Rails ignores that dot.
- `scope: %w[...]` is read like `scope: %i[...]`.

## 0.2.4 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.3 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.

## 0.2.2 (2026-12-14)

- Commands appear in the Command Palette under "IDE Kit".
- The Open VSX page lists the features, commands and settings instead of a one-line summary.

## 0.2.1 (2026-12-14)

- A `t(...)` call spread over several lines shows the translation in place of the key and keeps its arguments, instead of leaving empty lines.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
