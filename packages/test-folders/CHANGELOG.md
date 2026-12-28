# Changelog

## 0.2.10 (2026-12-28)

- Only changed files are colored, not the folders above them, as JetBrains IDEs do by default. Turn on `ideKit.testFolders.changedFolders` to color the folders too, like "Highlight directories that contain modified files in the Project tree" in the IDE.

## 0.2.9 (2026-12-28)

- An unchanged file with a warning inside no longer looks like a changed one. The editor colored its name in the explorer and on the tab by the problems in it; the extension turns that off, unless you have set `problems.decorations.enabled` yourself.

## 0.2.8 (2026-12-28)

- Files get their colors at once in a folder you have just trusted. VS Code reads the colors of an extension only at the start of a window, so until a reload the names stayed white. The extension now also works before you trust the folder: it colors the test and excluded folders, and starts git only after that.
- A closed folder with changed files inside keeps its color. It was lost a few seconds after the window opened.

## 0.2.7 (2026-12-24)

- The description is up to date. Nothing changed in the extension.

## 0.2.6 (2026-12-22)

- A changed file no longer shows its git letter twice ("M, M"): the extension turns off the built-in git decorations, which it replaces. If you set `git.decorations.enabled` to true yourself, the built-in letters are used.
- Git colors and letters now work in every repository of the window: when the opened folder is inside a repository, in workspaces with several folders, and in nested repositories.

## 0.2.5 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.4 (2026-12-16)

- Git commands no longer take the index lock while reading status, so a checkout or commit started in Cursor at the same moment no longer fails with "index.lock: File exists".

## 0.2.3 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.

## 0.2.2 (2026-12-14)

- The Open VSX page lists the theme colors you can override.

## 0.2.1 (2026-12-13)

- New setting `ideKit.testFolders.folders` with Rails defaults: `spec`, `test` and `features` as test folders, `log`, `tmp`, `coverage`, `node_modules` and others as excluded. The extension no longer needs folder-path-color settings; an existing `folder-path-color.folders` list is still used until the new setting is set.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
