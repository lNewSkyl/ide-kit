# IDE Kit: Git Branches

JetBrains-style branches popup in the status bar: checkout, new branch, merge, rebase, compare, delete; plus Push and Update Project.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/git-branches.png" width="750" alt="Git Branches popup with actions, recent, local and remote branches"></p>

- **Branches popup.** It opens from the branch in the status bar, or at the top left of the window with the `ideKit.ui.branchesInTitleBar` setting of [Workbench Look](https://github.com/lNewSkyl/ide-kit#workbench-look), and lists recent, local and remote branches. It supports:
  - Smart Checkout;
  - new branch (name and a Checkout branch toggle in one step), rename and compare;
  - merge and rebase, including checkout and rebase onto the current branch;
  - pull with merge or rebase, and push;
  - delete, which recognizes squash-merged branches.
  - how far each branch is from its remote, next to its name: ↓ for commits to pull, ↑ for commits to push. The branch button shows the same arrows for the current branch.
- **Push** (Cmd+Shift+K) opens a **Push Commits** tab, like the JetBrains push dialog:
  - the commits that will go out on the left, and the files of the branch or of the selected commit on the right, with their icons;
  - double click a file to see its diff; diffs open in one tab that is replaced as you go from file to file (set `ideKit.diff.singleTab` to `false` to open each in its own tab);
  - **Push** (Cmd+Enter), or **Force Push (with lease)** from the arrow next to it, with an optional **Push tags**;
  - a warning when the remote branch has commits this one does not, for example after an amend.
- **Update Project** (Cmd+T).
- Conflicts open in the resolver of [Changes & Shelf](https://github.com/lNewSkyl/ide-kit#changes--shelf) when it is installed, otherwise in Source Control.
- Reading git status never takes the index lock, so a checkout or commit you start at the same moment does not fail with `index.lock: File exists`. The same goes for Changes & Shelf, Git Blame and Test Folders.

## Commands

| Command | ID |
| --- | --- |
| IDE Kit: Branches… | `ideKit.branches` |
| IDE Kit: Update Project | `ideKit.updateProject` |
| IDE Kit: Push… | `ideKit.push` |

## Shortcuts

The extension does not take keys from your editor. To get the JetBrains ones (macOS), run **Preferences: Open Keyboard Shortcuts (JSON)** and add:

```json
[
  {"key":"cmd+t","command":"ideKit.updateProject"},
  {"key":"cmd+shift+k","command":"ideKit.push","when":"!terminalFocus"}
]
```

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#git-branches), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
