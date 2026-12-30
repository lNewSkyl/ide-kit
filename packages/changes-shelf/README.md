# IDE Kit: Changes & Shelf

JetBrains-style Changes view with commit, rollback and diff, a Shelf for parked changes, a merge conflict flow with a JetBrains-style merge window, and trailing whitespace trimmed only on changed lines.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/changes.png" width="640" alt="Changes view with change lists, unversioned files and the commit box"></p>

- **Changes view.** A JetBrains-style tree in Source Control: inside a folder its subfolders come first, then its files, and folders without files of their own are joined into one path. It has:
  - a commit message box (Cmd+K focuses it);
  - rollback and diff; diffs open in one tab that is replaced as you go from file to file, like in JetBrains IDEs (set `ideKit.diff.singleTab` to `false` to open each in its own tab; it applies to diffs from Git Branches and Git Blame too);
  - Add to VCS for a file, a folder or the whole Unversioned Files group;
  - delete with the Delete key;
  - Commit and Push, through [Git Branches](https://github.com/lNewSkyl/ide-kit#git-branches) when it is installed.

  The editor has a list of its own, also called Changes, at the top of Source Control. Ours is below it and closed at first: click its title to open it. In the `...` menu of Source Control it is called Changes (IDE Kit); to keep only ours, untick the other Changes there.
- **Shelf.** Shelve and unshelve changes, with a recycle bin. The menu of a shelf or a file in it, like in JetBrains IDEs:
  - Unshelve (Shift+Cmd+U) and Restore for a recycled shelf;
  - Show Diff (Cmd+D), Show Diff in a New Window, Compare with Local; on a whole shelf they open one multi-file diff with all its files;
  - Create Patch…, Copy as Patch to Clipboard and Import Patches…, in the git patch format;
  - Rename… (F2) and Delete… (Delete): a shelf goes to Recycled first, and only Delete on a recycled shelf removes it for good.
- **Merge conflicts.** A RubyMine-like resolve flow for merge, rebase, cherry-pick, revert and shelf conflicts, with continue and abort. [Git Branches](https://github.com/lNewSkyl/ide-kit#git-branches) uses it when both are installed.
- **Merge window.** Conflicts open in a JetBrains-style window: Yours, Result and Theirs side by side, joined by colored bands.
  - → or ← takes a change into the Result, × ignores it; in a conflict, taking both sides puts them one after another;
  - Accept Yours and Accept Theirs keep one side for the whole file;
  - Apply Non-Conflicting takes every change that has no conflict;
  - Prev and Next (F7, Shift+F7) jump between changes;
  - the Result can be edited by hand, with its own Undo (Cmd+Z);
  - code is colored with the editor's grammars and theme, through a bundled [Shiki](https://github.com/shikijs/shiki);
  - set `ideKit.changes.mergeEditor` to `cursor` to use the merge editor built into the editor.

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/merge.png" width="760" alt="Merge window with Yours, Result and Theirs side by side and arrows on each change"></p>

- **Trailing whitespace** is trimmed on save, only on the lines you changed.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Shelve Changes… | `ideKit.shelf.shelve` |
| IDE Kit: Refresh Shelf | `ideKit.shelf.refresh` |
| IDE Kit: Show/Hide Recycled Shelves | `ideKit.shelf.toggleRecycled` |
| IDE Kit: Rollback All Changes… | `ideKit.changes.rollbackAll` |
| IDE Kit: Refresh Changes | `ideKit.changes.refresh` |
| IDE Kit: Commit… | `ideKit.changes.focusMessage` |
| IDE Kit: Resolve Shelf Conflicts… | `ideKit.shelf.resolveConflicts` |
| IDE Kit: Collapse All Changes | `ideKit.changes.collapseAll` |
| IDE Kit: Expand All Changes | `ideKit.changes.expandAll` |
| IDE Kit: Show Changes | `ideKit.changes.show` |
| IDE Kit: Resolve Conflicts… | `ideKit.conflicts.show` |
| IDE Kit: Apply Merge | `ideKit.conflicts.apply` |
| IDE Kit: Merge / Rebase in Progress… | `ideKit.conflicts.operation` |
| IDE Kit: Continue Rebase / Merge / Cherry-Pick | `ideKit.conflicts.continue` |
| IDE Kit: Abort Rebase / Merge / Cherry-Pick | `ideKit.conflicts.abort` |
| IDE Kit: Import Patches… | `ideKit.shelf.importPatches` |

## Shortcuts

The extension does not take keys from your editor. To get the JetBrains ones (macOS), run **Preferences: Open Keyboard Shortcuts (JSON)** and add:

```json
[
  {"key":"cmd+k","command":"-git.commitAll"},
  {"key":"cmd+2","command":"ideKit.changes.show","when":"activeViewlet != 'workbench.view.scm'"},
  {"key":"cmd+k","command":"ideKit.changes.focusMessage","when":"!terminalFocus"}
]
```

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#changes--shelf), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
