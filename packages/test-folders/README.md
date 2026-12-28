# IDE Kit: Test Folders

Test sources in green and excluded folders in grey in the explorer and tabs, with their own VCS colors, like test roots in JetBrains IDEs.

## Features

<p align="center"><img src="https://raw.githubusercontent.com/lNewSkyl/ide-kit/main/docs/screenshots/explorer.png" width="400" alt="Explorer with a green spec folder and grey log and tmp folders"></p>

- Test sources are green and excluded folders grey in the explorer and tabs, like test roots in JetBrains IDEs.
- Modified, added and deleted test files get their own colors.
- Changes color the files, not the folders above them, as in JetBrains IDEs. Turn on `ideKit.testFolders.changedFolders` to color the folders too.
- It draws the git colors and letters of all files, so it turns off the built-in ones (`git.decorations.enabled`) by default.
- The color of a name means git or a test folder and nothing else, so names are not colored by errors and warnings inside the file. Set `problems.decorations.enabled` to `true` to have that back.
- Folders come from the `ideKit.testFolders.folders` setting: each entry has a `path` relative to the workspace root and a `kind`, `test` or `excluded`.
  - By default `spec`, `test` and `features` are test folders, and `log`, `tmp`, `coverage`, `node_modules`, `.bundle`, `public/packs*`, `public/system` and `vendor/bundle|cache` are excluded.
  - Until you set it, an existing `folder-path-color.folders` list is used instead (`custom1` = test, `custom2` = excluded).

## Theme colors

Override them under `workbench.colorCustomizations`.

| Color | Description |
| --- | --- |
| `ideKit.excludedSources` | Excluded folders |
| `ideKit.testSources` | Test sources (spec, test, features) |
| `ideKit.testModified` | Modified test file |
| `ideKit.testAdded` | Added test file |
| `ideKit.testDeleted` | Deleted test file |
| `ideKit.testUnversioned` | Unversioned test file |
| `ideKit.testConflict` | Conflicted test file |
| `gitDecoration.addedResourceForeground` | Color for added resources. |
| `gitDecoration.modifiedResourceForeground` | Color for modified resources. |
| `gitDecoration.deletedResourceForeground` | Color for deleted resources. |
| `gitDecoration.renamedResourceForeground` | Color for renamed or copied resources. |
| `gitDecoration.untrackedResourceForeground` | Color for untracked resources. |
| `gitDecoration.ignoredResourceForeground` | Color for ignored resources. |
| `gitDecoration.stageModifiedResourceForeground` | Color for modified resources which have been staged. |
| `gitDecoration.stageDeletedResourceForeground` | Color for deleted resources which have been staged. |
| `gitDecoration.conflictingResourceForeground` | Color for resources with conflicts. |
| `gitDecoration.submoduleResourceForeground` | Color for submodule resources. |

Part of [IDE Kit](https://github.com/lNewSkyl/ide-kit#test-folders), small extensions that bring JetBrains IDE habits to Cursor and VS Code. Full documentation, keymap and recommended settings are in the [main README](https://github.com/lNewSkyl/ide-kit#readme).

Not affiliated with JetBrains s.r.o. or Anysphere, Inc. JetBrains and RubyMine are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc.
