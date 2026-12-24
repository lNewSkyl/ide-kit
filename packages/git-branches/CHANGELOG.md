# Changelog

## 0.2.15 (2026-12-24)

- The branches popup names the shortcuts you really have for Update Project, Commit and Push. Before, it always showed those of JetBrains IDEs, even where they did something else.

## 0.2.14 (2026-12-23)

- The Push window fits light themes: file names take their colors from the theme, test files have a light green background. Its checkbox fits dark ones.

## 0.2.13 (2026-12-22)

- A second click on the branch button closes the branches popup instead of opening it again.

## 0.2.12 (2026-12-21)

- Diffs open in one tab that is replaced as you go from file to file, like in JetBrains IDEs. A diff tab you edited or pinned is kept. Set `ideKit.diff.singleTab` to false to open each diff in its own tab.

## 0.2.11 (2026-12-20)

- Update Project and Update no longer fail with "Cannot rebase onto multiple branches" when Cursor fetches in the background at the same time: they fetch and then rebase instead of running git pull.
- The ↓ and ↑ counts of a branch sit next to its name as arrows, not in the gray description.
- The branch button in the status bar (or the title bar) shows the same ↓ and ↑ for the current branch, and updates after a commit, a fetch or a push.

## 0.2.10 (2026-12-18)

- Push Commits marks test files and folders green, like Changes.

## 0.2.9 (2026-12-17)

- A notification says what was pushed after the Push Commits tab closes.
- The description says JetBrains-style: the branches popup is the same in every JetBrains IDE.

## 0.2.8 (2026-12-17)

- The Push Commits tab keeps its selection and does not reload when a diff opened from it is closed.

## 0.2.7 (2026-12-17)

- Push opens a Push Commits tab instead of a dialog: commits on the left, their files with icons on the right, diffs on double click, Push or Force Push (with lease) and Push tags.
- A new branch lists only the commits that are not on the remote yet, not its last ten commits.
- A warning shows when the remote branch has commits that the local one does not.

## 0.2.6 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.5 (2026-12-16)

- README: the branches popup can also open from the title bar with Workbench Look, and git status no longer takes the index lock.

## 0.2.4 (2026-12-16)

- New Branch is one step, like in RubyMine: the name field has a Checkout branch toggle (the circle button next to it) instead of a second list to pick from. The toggle remembers its last state.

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
