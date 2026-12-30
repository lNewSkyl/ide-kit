# Changelog

## 0.2.8 (2026-12-30)

- Files come in the order of JetBrains IDEs: how well the name fits, then the alphabet. Of files with the same name, those next to the current file go first, and code goes before tests. Before, shorter names went first, so a short test could stand above the code.

## 0.2.7 (2026-12-28)

- A second click on a result opens it. Before, only Enter did, unless Workbench Look was installed.
- The description and its picture show the extension on its own, without Workbench Look.

## 0.2.6 (2026-12-24)

- The list of files was empty in VS Code, VSCodium and Devin Desktop, and on Intel Macs, unless ripgrep was installed with Homebrew. The one inside the editor is found now.

## 0.2.5 (2026-12-17)

- Each file in the popup shows its icon from the current file icon theme, like in JetBrains IDEs.

## 0.2.4 (2026-12-17)

- A query with a path, like `app/views/devise/sessions/new.html+v2.slim`, finds the file: the whole path, its end, or folder prefixes like `a/c/web`. The exact path comes first; a project-absolute path, `./` and a `:line` suffix also work.

## 0.2.3 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.2 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.

## 0.2.1 (2026-12-14)

- The Open VSX page lists the features, commands and settings instead of a one-line summary.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
