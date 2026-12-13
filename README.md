<p align="center"><img src="logo/icon-256.png" width="128" alt="Rails IDE Kit logo"></p>

# Rails IDE Kit

A set of Cursor / VS Code extensions for developers moving from RubyMine and other JetBrains IDEs. It brings back RubyMine-style popups, VCS views, blame, a navigation bar and Rails-aware navigation, so muscle memory keeps working.

Built for Cursor on macOS with Ruby LSP and GitLens. Most features also work in VS Code.

> This is an independent project. It is not affiliated with, endorsed or sponsored by JetBrains s.r.o. or Anysphere, Inc. RubyMine and JetBrains are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc. The names are used only to describe compatibility and the workflow these extensions imitate.

## Contents

- [Extensions](#extensions)
  - [Blame](#blame)
  - [Core](#core)
  - [Navigation Bar](#navigation-bar)
  - [Rails](#rails)
  - [Search](#search)
  - [VCS](#vcs)
- [Recommended setup](#recommended-setup)
- [Keymap](#keymap)
- [Build and install](#build-and-install)
- [License](#license)

## Extensions

Install the **Rails IDE Kit** extension pack (`rails-ide-kit.rails-ide-kit`) to get all of them together with GitLens and Ruby LSP, or pick only what you need. Every extension depends on Core, which is installed with it.

| Extension | ID | What it adds | For |
| --- | --- | --- | --- |
| [Blame](#blame) | `rails-ide-kit.blame` | Annotate with Git Blame and Select in Git Log from the line number menu | everyone, needs GitLens |
| [Core](#core) | `rails-ide-kit.core` | Workbench UI patch, feature flags, trimming trailing whitespace on changed lines | everyone |
| [Navigation Bar](#navigation-bar) | `rails-ide-kit.navbar` | File path breadcrumbs in the status bar with a Navigate to popup | everyone |
| [Rails](#rails) | `rails-ide-kit.rails` | Rails-aware Cmd+click and Find Usages, Go to Related / Test, i18n, Slim / Haml / js.erb, file icons | Rails projects |
| [Search](#search) | `rails-ide-kit.search` | Search Files and Find in Files popups with background preview | everyone |
| [VCS](#vcs) | `rails-ide-kit.vcs` | Changes view, Shelf, branches popup, merge conflicts, Push, Update Project, test files in green | everyone |

### Blame

`rails-ide-kit.blame` · requires GitLens

- **Annotate with Git Blame** and **Close Annotations** in the line number context menu.
- **Select in Git Log** opens the commit of the current line in the GitLens commit graph.
- With the [recommended settings](#recommended-setup), the blame column looks like RubyMine:
  - compact `date author` column;
  - colored by commit age with the RubyMine Darcula palette (Core flag `ideKit.ui.blameColors`).

### Core

`rails-ide-kit.core`

- **Workbench UI patch.** It styles the workbench like RubyMine.
  - It is off until you agree: on first start Core asks, or run `IDE Kit: Apply UI Patch` (it sets `ideKit.uiPatch.enabled`).
  - It copies `packages/core/uipatch/ide-kit-ui.{js,css}` into Cursor's workbench folder. Because of that, Cursor may show a "your installation appears to be corrupt" notice, and a Cursor update removes the patch until the next start.
  - Run `IDE Kit: Remove UI Patch` to undo it. Use it at your own risk.
- **Feature flags.** Every tweak can be switched off in Settings under `ideKit.ui.*`, and changes apply live:

| Setting | Default | What it does |
| --- | --- | --- |
| `ideKit.ui.blameColors` | on | Color GitLens blame by commit age with the RubyMine palette |
| `ideKit.ui.hideBreadcrumbsInRuby` | on | Hide the top breadcrumbs for Ruby files |
| `ideKit.ui.hideBreadcrumbsInViews` | on | Hide the top breadcrumbs for Slim, Haml and ERB (the navigation bar shows the path) |
| `ideKit.ui.hideRubyCodeLens` | on | Hide Ruby LSP "Run \| Run in terminal \| Debug" links above tests; gutter run icons keep working |
| `ideKit.ui.panelActionsRow` | on | Panel actions (filters, run configuration, terminal buttons) on their own row under the panel tabs |
| `ideKit.ui.popupsNearCursor` | on | Popups open next to the click or the status bar item instead of the top of the window |
| `ideKit.ui.testRowHighlight` | on | Green rows for test files in Find in Files, Search Files and usages |

- **Other patch tweaks.**
  - The selected row in popups is styled.
  - The merge editor gets arrows.
  - Double-clicking a tab toggles zen mode (maximized editor).
  - The status bar uses a RubyMine-like layout.
- **Trailing whitespace** is trimmed on save, only on the lines you changed.

### Navigation Bar

`rails-ide-kit.navbar`

- Breadcrumbs of the current file and symbol sit in the status bar.
- Clicking the crumbs opens a "Navigate to" popup right above them with every folder, the file and the symbols of the path: a symbol jumps to its code, a folder or the file is revealed in the explorer.
- Works well together with the Core flags that hide the top breadcrumbs.

### Rails

`rails-ide-kit.rails` · works best with Ruby LSP

- **Cmd+click that understands Rails.**
  - Routes helpers (`*_path`, `*_url`) jump to `config/routes.rb`.
  - Relations (`has_many :authors, class_name: 'User'`, `through:`, `source:`) jump to the model class.
  - Constants resolve to the class in the Rails autoload path.
  - It also handles methods, columns, partials, FactoryBot factories and traits, i18n keys and gem methods.
  - Cmd+click on a declaration shows its usages.
- **Choose Declaration popup.** When a method has several definitions, the one on the receiver's model wins: `Order.paid(...).recent`, `orders.paid`, `current_user.admin?`. Otherwise a RubyMine-style list opens.
- **Find Usages** (Alt+F7).
  - Results are grouped by file, line and code, with test files highlighted in green.
  - Usages of a scope or class method are limited to its own model: calls on other models with the same method name are skipped.
  - One click previews a result, double click or Enter opens it, just like in [Search](#search).
- **Go to Related** (Ctrl+Cmd+Up) and **Go to Test** (Cmd+Shift+T), with gutter icons linking controllers and views.
- **I18n.** Hover, go to definition, and create or edit a translation from the context menu.
- **Slim, Haml and `.js.erb`.**
  - Ruby highlighting inside Haml and `.js.erb`.
  - A view outline.
  - Haml lint.
- **File icon theme "IDE Kit (Atom Material Icons)".**
  - Specs, migrations, controllers, helpers, mailers, jobs, channels, locales and config files get their RubyMine icons by path.
  - The theme is generated for each opened project. To rebuild it, run `IDE Kit: Refresh File Icons for Project`.

### Search

`rails-ide-kit.search`

- **Search Files** (Shift Shift) and **Find in Files** (Cmd+Shift+F; in the selected folder when the explorer has focus).
- These popups, plus the usages and Choose Declaration popups from [Rails](#rails), behave alike:
  - one click or the arrow keys preview the result in the background, and double click or Enter opens it;
  - previews reuse one tab and never evict your open tabs;
  - clicking into the previewed file keeps you there;
  - Escape, or a click anywhere else, returns to where you started.
- Test files get green rows (Core flag `ideKit.ui.testRowHighlight`).

### VCS

`rails-ide-kit.vcs`

- **Changes view.** A RubyMine-style tree with:
  - a commit message box (Cmd+K focuses it);
  - rollback and diff;
  - Add to VCS;
  - delete with the Delete key.
- **Shelf.** Shelve and unshelve changes, with a recycle bin.
- **Branches popup.** It opens from the status bar and lists recent, local and remote branches. It supports:
  - Smart Checkout;
  - new branch, rename and compare;
  - merge and rebase, including checkout and rebase onto the current branch;
  - pull with merge or rebase, and push;
  - delete, which recognizes squash-merged branches.
- **Push** (Cmd+Shift+K) and **Update Project** (Cmd+T).
- **Merge conflicts.** A RubyMine-like resolve flow with continue and abort for rebase, merge and cherry-pick.
- **Test files in green** in the explorer and tabs, with their own colors for modified, added and deleted test files.

## Recommended setup

1. Install [Ruby LSP](https://marketplace.visualstudio.com/items?itemName=Shopify.ruby-lsp) and [GitLens](https://marketplace.visualstudio.com/items?itemName=eamodio.gitlens); the extension pack does this for you. Bookmarks is optional; the [keymap](#keymap) uses it for F3.
2. Merge [`docs/recommended-settings.jsonc`](docs/recommended-settings.jsonc) into your user `settings.json`. It covers:
   - the icon theme and fonts;
   - the "goto" definition mode and the editor tab limit;
   - breadcrumbs;
   - GitLens blame in RubyMine style;
   - Ruby LSP test discovery, so run icons sit in the gutter instead of "Run | Run in terminal | Debug" lines above every test.
3. Optionally copy [`docs/keybindings.json`](docs/keybindings.json) into your user `keybindings.json` for the [RubyMine keymap](#keymap).

## Keymap

[`docs/keybindings.json`](docs/keybindings.json) is a RubyMine (macOS) keymap:

| Keys | Action | Extension |
| --- | --- | --- |
| Shift Shift | Search Files | [Search](#search) |
| Cmd+Shift+F | Find in Files (in the selected folder when the explorer has focus) | [Search](#search) |
| Alt+F7 | Find Usages | [Rails](#rails) |
| Cmd+click | Rails-aware go to declaration / usages | [Rails](#rails) |
| Ctrl+Cmd+Up / Cmd+Shift+T | Go to Related / Go to Test | [Rails](#rails) |
| Cmd+K / Cmd+Shift+K | Commit / Push | [VCS](#vcs) |
| Cmd+T | Update Project | [VCS](#vcs) |
| Cmd+2 / Cmd+3 / Cmd+4 / Cmd+5 | Changes / Debug / Terminal / side panel | |
| Cmd+6 | Git graph | |
| Ctrl+R / Ctrl+D | Run / Debug | |
| Ctrl+Shift+R / Ctrl+Shift+D | Run / debug test at cursor | |
| Cmd+Shift+C / Alt+Cmd+Shift+C | Copy relative / absolute path | |
| F3 / Cmd+F3 | Toggle bookmark / list bookmarks | |
| Cmd+F1 | Select file in the explorer | |

## Build and install

```sh
./scripts/build.sh
for f in dist/rails-ide-kit.core-*.vsix dist/*.vsix; do cursor --install-extension "$f" --force; done
```

`scripts/build.sh` builds one `.vsix` per folder in `packages/` into `dist/`, copying the modules from `shared/` into each. Install Core first, because the others depend on it. Restart Cursor afterwards: the first start applies the UI patch and generates the project icons, and the second start shows them.

## License

MIT, see [LICENSE](LICENSE). The bundled icons are from Atom Material Icons (MIT), see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
