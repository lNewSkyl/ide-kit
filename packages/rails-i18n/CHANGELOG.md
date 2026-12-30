# Changelog

## 0.2.12 (2026-12-30)

- With Workbench Look, the editor's own list no longer opens over the popup after Cmd+click on a key. Needs Rails Navigation 0.2.17.

## 0.2.11 (2026-12-28)

- Cmd+click on a key in a locale file goes to the place where it is used, or lists the places when there are several. Go to References on a key does the same.

## 0.2.10 (2026-12-24)

- The commands are offered only in projects with `config/locales`. Elsewhere they were in the menus of Ruby files and failed with "command not found".
- The README says that only the English locale is supported.

## 0.2.9 (2026-12-23)

- Inline translations are light gray in light themes instead of dark.

## 0.2.8 (2026-12-21)

- A variable in a `scope:` array, like `scope: [:datetime, :formats, date_format]`, is no longer read as a part of the key. Such a key is not known until the code runs, so it gets no inline translation and no false "Missing translation" warning.

## 0.2.7 (2026-12-17)

- Translations no longer show over the wrong code after a file is closed, changed on disk (for example by a rollback) and opened again.

## 0.2.6 (2026-12-17)

- A `scope:` or `default:` inside a nested call, like `t('a.b', role: t(x, scope: %i[c d]))`, no longer applies to the outer key, which showed as missing.

## 0.2.5 (2026-12-17)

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
