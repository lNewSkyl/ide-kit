# Rails IDE Kit

A set of Cursor / VS Code extensions for developers moving from RubyMine and other JetBrains IDEs. It brings back RubyMine-style popups, VCS views, blame, navigation bar and Rails-aware navigation, so muscle memory keeps working.

Built for Cursor on macOS with Ruby LSP and GitLens. Most features also work in VS Code.

## Extensions

Install the **Rails IDE Kit** pack to get everything, or pick only what you need. Every extension depends on Core.

| Extension | What it adds | For |
| --- | --- | --- |
| `rails-ide-kit.core` | Workbench UI patch, feature flags, trailing whitespace trimmed on changed lines | everyone |
| `rails-ide-kit.search` | Search Files and Find in Files popups with background preview | everyone |
| `rails-ide-kit.vcs` | Changes view, Shelf, branches popup, merge conflicts, Push, Update Project, VCS colors in the explorer | everyone |
| `rails-ide-kit.blame` | Annotate with Git Blame, Select in Git Log (needs GitLens) | everyone |
| `rails-ide-kit.navbar` | Navigation bar breadcrumbs in the status bar | everyone |
| `rails-ide-kit.rails` | Rails Cmd+click, Find Usages, Go to Related / Test, i18n, Slim / Haml / js.erb, file icons | Rails |
| `rails-ide-kit.rails-ide-kit` | Extension pack: all of the above plus GitLens and Ruby LSP | |

> This is an independent project. It is not affiliated with, endorsed or sponsored by JetBrains s.r.o. or Anysphere, Inc. RubyMine and JetBrains are trademarks of JetBrains s.r.o.; Cursor is a trademark of Anysphere, Inc. The names are used only to describe compatibility and the workflow this extension imitates.

## Navigation

- **Cmd+click that understands Rails.**
  - Routes helpers (`*_path`, `*_url`) jump to `config/routes.rb`.
  - Relations (`has_many :authors, class_name: 'User'`, `through:`, `source:`) jump to the model class.
  - Constants resolve to the class in the Rails autoload path.
  - Also handles methods, columns, partials, FactoryBot factories and traits, i18n keys and gem methods.
- **Choose Declaration popup.** When a method has several definitions, the one on the receiver's model wins: `Order.paid(...).recent`, `orders.paid`, `current_user.admin?`. Otherwise a RubyMine-style list opens.
- **Find Usages** (Alt+F7, or Cmd+click on a declaration).
  - Results are grouped as file, line and code, with test files highlighted in green.
  - Usages of a scope or class method are limited to its own model: calls on other models with the same method name are skipped.
- **Go to Related** (Ctrl+Cmd+Up) and **Go to Test** (Cmd+Shift+T), with gutter icons linking controllers and views.
- **Navigation bar.** Breadcrumbs sit in the status bar; clicking them opens a "Navigate to" popup right above.
- **Search Files** (Shift Shift), **Find in Files** (Cmd+Shift+F), usages and Choose Declaration popups all behave alike:
  - one click or the arrow keys preview the result in the background, double click or Enter opens it;
  - previews reuse one tab and never evict your open tabs;
  - clicking into the previewed file keeps you there;
  - Escape, or a click anywhere else, returns to where you started.

## Version control

- **Changes view.** A RubyMine-style tree with commit message, rollback, diff, Add to VCS, and delete with the Delete key. Cmd+K focuses the commit message.
- **Shelf.** Shelve and unshelve changes, with a recycle bin.
- **Branches popup.** Opens from the status bar. It lists recent, local and remote branches with:
  - Smart Checkout;
  - new branch, rename and compare;
  - merge and rebase, including checkout and rebase onto the current branch;
  - pull with merge or rebase, and push;
  - delete, which recognizes squash-merged branches.
- **Push** (Cmd+Shift+K) and **Update Project** (Cmd+T).
- **Merge conflicts.** A RubyMine-like resolve flow with continue and abort for rebase, merge and cherry-pick.
- **Annotate with Git Blame** from the line number context menu, plus Select in Git Log. With the settings below, GitLens file blame looks like RubyMine:
  - compact `date author` column;
  - RubyMine Darcula annotation palette, coloured by commit age.

## Editor

- **File icon theme "IDE Kit (Atom Material Icons)".**
  - Specs, migrations, controllers, helpers, mailers, jobs, channels, locales and config files get their RubyMine icons by path.
  - The theme is generated for each opened project; to rebuild it, run `IDE Kit: Refresh File Icons for Project`.
- **Test files in green** in the explorer, tabs and search popups.
- **Slim, Haml and `.js.erb`.** Ruby highlighting inside Haml and `.js.erb`, a view outline, and Haml lint.
- **I18n.** Hover, go to definition, and create or edit a translation from the context menu.
- **Trailing whitespace** is trimmed on save only on lines you changed.

## Workbench UI patch

An optional patch styles the workbench like RubyMine. It is off until you agree: on first start the extension asks, or run `IDE Kit: Apply UI Patch` (it sets `ideKit.uiPatch.enabled`). It lives in Core and copies `packages/core/uipatch/ide-kit-ui.{js,css}` into Cursor's workbench folder, so Cursor may show a "your installation appears to be corrupt" notice, and a Cursor update removes it until the next start. Run `IDE Kit: Remove UI Patch` to undo it. Use it at your own risk.

Every tweak can be switched off in Settings under `ideKit.ui.*`. Changes apply live.

| Setting | Default | What it does |
| --- | --- | --- |
| `ideKit.ui.hideBreadcrumbsInViews` | on | Hide the top breadcrumbs for Slim, Haml and ERB (the navigation bar shows the path) |
| `ideKit.ui.hideBreadcrumbsInRuby` | on | Hide the top breadcrumbs for Ruby files |
| `ideKit.ui.panelActionsRow` | on | Panel actions (filters, run configuration, terminal buttons) on their own row under the panel tabs |
| `ideKit.ui.popupsNearCursor` | on | Popups open next to the click or the status bar item instead of the top of the window |
| `ideKit.ui.testRowHighlight` | on | Green rows for test files in Find in Files, Search Files and usages |
| `ideKit.ui.blameColors` | on | Colour GitLens blame by commit age with the RubyMine palette |
| `ideKit.ui.hideRubyCodeLens` | on | Hide Ruby LSP "Run \| Run in terminal \| Debug" links above tests; gutter run icons keep working |

The patch also:
- styles the selected row in popups;
- adds merge editor arrows;
- double-clicking a tab toggles zen mode (maximized editor);
- applies RubyMine-like status bar layout.

## Recommended setup

1. Install [Ruby LSP](https://marketplace.visualstudio.com/items?itemName=Shopify.ruby-lsp) and [GitLens](https://marketplace.visualstudio.com/items?itemName=eamodio.gitlens). Bookmarks is optional; it is used by F3 in the keymap.
2. Merge [`docs/recommended-settings.jsonc`](docs/recommended-settings.jsonc) into your user `settings.json`. It covers the icon theme, fonts, the "goto" definition mode, the editor tab limit, breadcrumbs, GitLens blame in RubyMine style, and Ruby LSP test discovery with run icons in the gutter instead of "Run | Run in terminal | Debug" code lens lines above every test.
3. Optionally copy [`docs/keybindings.json`](docs/keybindings.json) into your user `keybindings.json` for a RubyMine (macOS) keymap:

| Keys | Action |
| --- | --- |
| Shift Shift | Search Files |
| Cmd+Shift+F | Find in Files (in the selected folder when the explorer has focus) |
| Alt+F7 | Find Usages |
| Cmd+click | Rails-aware go to declaration / usages |
| Ctrl+Cmd+Up / Cmd+Shift+T | Go to Related / Go to Test |
| Cmd+K / Cmd+Shift+K | Commit / Push |
| Cmd+T | Update Project |
| Cmd+2 / Cmd+3 / Cmd+4 / Cmd+5 | Changes / Debug / Terminal / side panel |
| Cmd+6 | Git graph |
| Ctrl+R / Ctrl+D | Run / Debug |
| Ctrl+Shift+R / Ctrl+Shift+D | Run / debug test at cursor |
| Cmd+Shift+C / Alt+Cmd+Shift+C | Copy relative / absolute path |
| F3 / Cmd+F3 | Toggle bookmark / list bookmarks |
| Cmd+F1 | Select file in the explorer |

## Build and install

```sh
./scripts/build.sh
for f in dist/rails-ide-kit.core-*.vsix dist/*.vsix; do cursor --install-extension "$f" --force; done
```

`scripts/build.sh` builds one `.vsix` per folder in `packages/` into `dist/`, copying the modules from `shared/` into each. Install Core first, the others depend on it. Restart Cursor afterwards: the first start applies the UI patch and generates the project icons, the second shows them.

## License

MIT, see [LICENSE](LICENSE). Bundled icons are from Atom Material Icons (MIT), see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
