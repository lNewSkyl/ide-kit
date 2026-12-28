# Changelog

## 0.3.2 (2026-12-28)

- The column is colored by commit age, like in JetBrains IDEs. Workbench Look is not needed for it. `ideKit.blame.colors` turns the colors off.
- GitLens shows the changed files of a commit as a tree.

## 0.3.1 (2026-12-24)

- The description is up to date. Nothing changed in the extension.

## 0.3.0 (2026-12-23)

- The blame column is as wide as the longest name in the file, with no gap before the code, and shows last names, like in JetBrains IDEs. Lines you have not committed stay empty, and the column keeps up while you type.
- Point at a date to see the commit message and open the commit.
- GitLens still draws the column if you turned on its colors by age or avatars, or wrote your own `gitlens.blame.format`.

## 0.2.8 (2026-12-22)

- Annotate with Git Blame, Close Annotations and Select in Git Log are in the Command Palette, and Annotate with Git Blame also works from a keyboard shortcut. Before, it only worked from the line number menu.
- The blame column shows the date and the author, like in JetBrains IDEs, without changing any settings. Your own `gitlens.blame.*` settings still win.

## 0.2.7 (2026-12-21)

- Diffs open in one tab that is replaced as you go from file to file, like in JetBrains IDEs. A diff tab you edited or pinned is kept. Set `ideKit.diff.singleTab` to false to open each diff in its own tab.

## 0.2.6 (2026-12-16)

- Select in Git Log also opens the diff of the file in that commit, at the line, so you do not have to look for the file in the commit.

## 0.2.5 (2026-12-16)

- Select in Git Log opens the commit in GitLens Commit Details instead of the GitLens commit graph, which needs GitLens Pro on private repositories.

## 0.2.4 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.3 (2026-12-16)

- Git commands no longer take the index lock while reading status, so a checkout or commit started in Cursor at the same moment no longer fails with "index.lock: File exists".

## 0.2.2 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.

## 0.2.1 (2026-12-14)

- Commands appear in the Command Palette under "IDE Kit".
- The Open VSX page lists the features, commands and settings instead of a one-line summary.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
