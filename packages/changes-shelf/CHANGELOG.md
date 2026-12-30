# Changelog

## 0.2.19 (2026-12-30)

- In the menu of Source Control the view is called Changes (IDE Kit), so it is no longer mixed up with the editor's own Changes.

## 0.2.18 (2026-12-28)

- The description says where the view is and how to hide the list of changes built into the editor. Nothing changed in the extension.

## 0.2.17 (2026-12-24)

- Shelve Changes starts with the files that are ticked in Changes. Before, new files were ticked as well, so one Enter moved them to the shelf too.
- In a project without JetBrains files the shelf no longer shows up among the unversioned files.
- Messages say "1 file" and "3 files" instead of "file(s)".
- On Windows and Linux, Rollback works with Ctrl+Alt+Z and the buttons name the keys used there.

## 0.2.16 (2026-12-23)

- When a commit fails, for example because of a hook, the files are no longer left staged, so the change bars in the gutter stay. What you had staged yourself is kept.
- A commit of a file with brackets in its name, like `[id].tsx`, no longer takes other files that fit the name as a pattern.

## 0.2.15 (2026-12-23)

- Checkboxes fit dark themes: an empty one is dark, a ticked one has the color of the buttons. It was the other way round.
- In light themes the names of changed files take their colors from the theme, and test files have a light green background instead of a dark one.

## 0.2.14 (2026-12-22)

- The change bars in the gutter come back when you return to a file after editing it in a diff in another window or column. Cursor hides them while that diff is active and did not bring them back.

## 0.2.13 (2026-12-21)

- The Shelf menu has what the JetBrains one has: Show Diff, Show Diff in a New Window, Compare with Local, Create Patch…, Copy as Patch to Clipboard, Import Patches… and Rename…. On a whole shelf the diffs open as one multi-file diff, with every file of the shelf in it.
- Delete on a shelf moves it to Recycled, with Undo, like in JetBrains IDEs. Delete on a recycled shelf removes it for good, after a confirmation.
- Shelf keys: Shift+Cmd+U unshelves, Cmd+D shows the diff, F2 renames, Delete deletes.

## 0.2.12 (2026-12-21)

- Diffs open in one tab that is replaced as you go from file to file, like in JetBrains IDEs. A diff tab you edited or pinned is kept. Set `ideKit.diff.singleTab` to false to open each diff in its own tab.

## 0.2.11 (2026-12-17)

- The merge window saves its result through the editor, so Ruby LSP and other extensions see the new text at once instead of keeping errors from the conflict markers.

## 0.2.10 (2026-12-17)

- Merge conflicts open in a JetBrains-style merge window: Yours, Result and Theirs side by side, joined by colored bands, with arrows and crosses to accept or ignore each change, Accept Yours / Accept Theirs for the whole file, Apply Non-Conflicting, Prev / Next (F7), Reset, Undo and an editable Result.
- Code in the merge window is colored with the grammars and theme of the editor, through a bundled [Shiki](https://github.com/shikijs/shiki).
- The Conflicts list closes when you click outside it or open a file from the Changes view.
- The `ideKit.changes.mergeEditor` setting switches back to the merge editor built into Cursor.

## 0.2.9 (2026-12-17)

- The description says JetBrains-style: the Changes view is the same in every JetBrains IDE.

## 0.2.8 (2026-12-17)

- The icon theme lookup is shared with Search Files; nothing changes in the view.

## 0.2.7 (2026-12-17)

- Changes view icons no longer depend on Cursor being installed in /Applications: the icon font is taken from the running editor.

## 0.2.6 (2026-12-16)

- The package keywords now show as tags on Open VSX.

## 0.2.5 (2026-12-16)

- README: describes the order of the Changes tree (subfolders first, then files, single-child folders joined).

## 0.2.4 (2026-12-16)

- Git commands no longer take the index lock while reading status, so a checkout or commit started in Cursor at the same moment no longer fails with "index.lock: File exists".

## 0.2.3 (2026-12-16)

- New icon: the IDE Kit logo with a badge for this extension.
- Updated categories and tags on Open VSX.
- The Changes tree nests folders like RubyMine: inside a folder, subfolders come first and then its files, and folders without their own files are joined into one path.

## 0.2.2 (2026-12-14)

- Add to VCS works on a folder or the whole Unversioned Files group, from its context menu or the button on the row.
- File icons in the Changes view follow a change of the file icon theme without reloading the window.
- The Changes view no longer stays empty with an error when the file icon theme has no folder icons, for example right after reinstalling.
- Commands appear in the Command Palette under "IDE Kit".
- The Open VSX page lists the features, commands and settings instead of a one-line summary.

## 0.2.1 (2026-12-13)

- Test file colors follow the new `ideKit.testFolders.folders` setting of Test Folders.

## 0.2.0 (2026-12-13)

- First release as a standalone extension of IDE Kit.
