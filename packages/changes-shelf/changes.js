const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { root, git, out, refreshScm, gitUri } = require('./gitutil');
const { filesOf } = require('./shelfcore');
const { rollbackFiles } = require('./rollbackcore');
const { parse } = require('./gitstatus');
const { isTestPath } = require('./testpath');
const { peer } = require('./peer');
const icons = require('./icontheme');

const EMPTY = 'rmchanges-empty';
const LABEL = { M: 'modified', A: 'added', D: 'deleted', R: 'renamed', '?': 'unversioned', C: 'conflict' };
/** Colors of the file names, defined in the styles below: light themes bring their own. */
const COLOR = { M: 'var(--git-M)', A: 'var(--git-A)', D: 'var(--git-D)', R: 'var(--git-R)', '?': 'var(--git-U)', C: 'var(--git-C)', S: 'var(--git-S)' };

let context;
let panel;
let files = [];
let selection = [];
const checked = new Set();
const seen = new Set();
const changeEmitter = new vscode.EventEmitter();

function shelfApi() {
  return require('./shelf');
}

async function reload() {
  if (!root()) return;
  try {
    files = parse(await out(['status', '--porcelain=v1', '-z', '-uall']));
  } catch {
    files = [];
  }
  const live = new Set(files.map((f) => f.path));
  for (const f of files) {
    if (!seen.has(f.path)) {
      seen.add(f.path);
      if (f.status !== '?') checked.add(f.path);
    }
  }
  for (const p of [...seen]) if (!live.has(p)) { seen.delete(p); checked.delete(p); }
  selection = selection.filter((p) => live.has(p));
  changeEmitter.fire(files);
  post();
  syncMergeMessage().catch(() => {});
}

async function syncMergeMessage() {
  if (!panel) return;
  const msg = await require('./conflicts').mergeMessage();
  if (!msg || context.workspaceState.get('ideKit.commitMessage', '')) return;
  await context.workspaceState.update('ideKit.commitMessage', msg);
  panel.webview.postMessage({ type: 'message', message: msg });
}

function iconFor(rel, folder) {
  const file = icons.iconFile(rel, folder);
  if (!file || !panel) return '';
  return panel.webview.asWebviewUri(vscode.Uri.file(file)).toString();
}

function iconRoots() {
  const dir = icons.themeDir();
  return dir ? [vscode.Uri.file(dir)] : [];
}

function model() {
  const conflicts = new Set();
  const shelfConflicts = shelfApi().getPending ? shelfApi().getPending() : [];
  for (const c of shelfConflicts) conflicts.add(c.f.path);
  const row = (f, status) => ({
    path: f.path,
    name: path.basename(f.path),
    dir: path.dirname(f.path),
    oldPath: f.oldPath,
    status: status || f.status,
    label: status === 'S' ? 'shelf conflict' : LABEL[f.status],
    color: COLOR[status || f.status],
    icon: iconFor(f.path, false),
    checked: checked.has(f.path),
    test: isTestPath(f.path),
  });
  const groups = [];
  if (shelfConflicts.length) groups.push({ id: 'shelf', label: 'Shelf Conflicts', files: shelfConflicts.map((c) => row({ path: c.f.path }, 'S')), noCheck: true });
  const merge = files.filter((f) => f.status === 'C');
  if (merge.length) groups.push({ id: 'conflicts', label: 'Merge Conflicts', files: merge.map((f) => row(f)) });
  groups.push({ id: 'changes', label: 'Changes', files: files.filter((f) => f.status !== '?' && f.status !== 'C' && !conflicts.has(f.path)).map((f) => row(f)) });
  const unv = files.filter((f) => f.status === '?' && !conflicts.has(f.path));
  if (unv.length) groups.push({ id: 'unversioned', label: 'Unversioned Files', files: unv.map((f) => row(f)) });
  const dirs = {};
  const testDirs = {};
  for (const g of groups) for (const f of g.files) {
    if (f.dir === '.') continue;
    const parts = f.dir.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const d = parts.slice(0, i).join('/');
      if (!dirs[d]) { dirs[d] = iconFor(d, true); testDirs[d] = isTestPath(d); }
    }
  }
  return { groups, dirIcons: dirs, testDirs };
}

function post() {
  if (!panel) return;
  const tracked = files.filter((f) => f.status !== '?').length;
  panel.description = tracked ? `${tracked} file${tracked === 1 ? '' : 's'}` : '';
  panel.webview.postMessage({ type: 'model', model: model() });
}

function byPaths(paths) {
  const set = new Set(paths);
  return files.filter((f) => set.has(f.path));
}

function targets(arg) {
  if (arg && arg.path) {
    if (selection.includes(arg.path)) return byPaths(selection);
    return byPaths([arg.path]);
  }
  return byPaths(selection);
}

async function openDiff(f, opts) {
  const abs = path.join(root(), f.path);
  if (f.status === '?') return vscode.window.showTextDocument(vscode.Uri.file(abs), opts);
  const empty = vscode.Uri.from({ scheme: EMPTY, path: '/' + f.path });
  const left = f.status === 'A' ? empty : await gitUri(path.join(root(), f.oldPath || f.path), 'HEAD');
  const right = f.status === 'D' ? empty : vscode.Uri.file(abs);
  const title = `${path.basename(f.path)} (${f.status === 'D' ? 'Deleted' : f.status === 'A' ? 'Added' : 'HEAD ↔ Local'})`;
  return require('./difftab').open(left, right, title, opts);
}

async function openFile(rel, { preview, preserveFocus }) {
  if (shelfApi().getPending().some((c) => c.f.path === rel)) {
    if (preview) return;
    return shelfApi().openConflict(rel);
  }
  const f = files.find((x) => x.path === rel);
  if (!f) return;
  if (f.status === 'D') return openDiff(f, { preview, preserveFocus });
  if (f.status === 'C' && !preview) return require('./conflicts').openGit(rel);
  return vscode.window.showTextDocument(vscode.Uri.file(path.join(root(), rel)), { preview, preserveFocus });
}

async function diff(arg) {
  for (const f of targets(arg).slice(0, 10)) await openDiff(f, { preview: true });
}

async function confirmRollback(list, title) {
  const added = list.filter((f) => f.status === 'A').length;
  const shown = list.slice(0, 20).map((f) => `${LABEL[f.status]}: ${f.path}`);
  if (list.length > shown.length) shown.push(`…and ${list.length - shown.length} more`);
  const notes = ['This cannot be undone.'];
  if (added) notes.push('"Rollback" leaves added files on disk as unversioned. "Rollback and Delete Added" also moves them to the Trash.');
  const buttons = added ? ['Rollback', 'Rollback and Delete Added'] : ['Rollback'];
  const choice = await vscode.window.showWarningMessage(title, { modal: true, detail: `${shown.join('\n')}\n\n${notes.join('\n')}` }, ...buttons);
  if (!choice) return;
  try {
    await rollbackFiles({
      git,
      root: root(),
      list,
      deleteAdded: choice !== 'Rollback',
      remove: (abs) => vscode.workspace.fs.delete(vscode.Uri.file(abs), { useTrash: true }),
    });
  } catch (e) {
    vscode.window.showErrorMessage(`Rollback failed: ${e.message}`);
  }
  await refreshScm();
  await reload();
}

async function rollback(arg) {
  const list = targets(arg).filter((f) => f.status !== '?' && f.status !== 'C');
  if (list.length) await confirmRollback(list, `Rollback changes in ${filesOf(list.length)}?`);
}

async function rollbackAll() {
  await vscode.workspace.saveAll(false);
  await reload();
  const list = files.filter((f) => f.status !== '?' && f.status !== 'C');
  if (!list.length) {
    vscode.window.showInformationMessage('No changes to rollback.');
    return;
  }
  const conflicts = files.filter((f) => f.status === 'C').length;
  await confirmRollback(list, `Rollback ALL changes (${filesOf(list.length)})?${conflicts ? ` Files with merge conflicts are skipped: ${conflicts}.` : ''}`);
}

async function addToVcs(arg) {
  const list = targets(arg).filter((f) => f.status === '?');
  if (!list.length) return;
  await git(['add', '--', ...list.map((f) => f.path)]);
  list.forEach((f) => checked.add(f.path));
  await refreshScm();
  await reload();
}

async function deleteFiles(arg) {
  const list = targets(arg).filter((f) => f.status !== 'D');
  if (!list.length) return;
  const choice = await vscode.window.showWarningMessage(`Delete ${filesOf(list.length)}?`, { modal: true, detail: list.map((f) => f.path).join('\n') + '\n\nFiles go to the Trash.' }, 'Delete');
  if (choice !== 'Delete') return;
  for (const f of list) await vscode.workspace.fs.delete(vscode.Uri.file(path.join(root(), f.path)), { useTrash: true });
  await reload();
}

async function jumpToSource(arg) {
  for (const f of targets(arg).filter((x) => x.status !== 'D').slice(0, 10)) await vscode.window.showTextDocument(vscode.Uri.file(path.join(root(), f.path)), { preview: false });
}

function selectedFiles() {
  const conflicts = new Set((shelfApi().getPending ? shelfApi().getPending() : []).map((c) => c.f.path));
  return files.filter((f) => checked.has(f.path) && !conflicts.has(f.path));
}

async function commit({ message, amend, push }) {
  const conflicts = require('./conflicts');
  const op = await conflicts.operation();
  if (op && op !== 'merge') {
    const go = `Continue ${conflicts.OPS[op]}`;
    const a = await vscode.window.showWarningMessage(`${conflicts.OPS[op]} is in progress.`, { modal: true, detail: `A regular commit would land in the middle of the ${op}. Finish it with ${go}: git keeps the original commit message.` }, go);
    if (a) await conflicts.continueOp();
    return false;
  }
  if (op === 'merge' && amend) { vscode.window.showWarningMessage('Amend is not available while a merge is in progress.'); return false; }
  if (files.some((f) => f.status === 'C')) {
    const a = await vscode.window.showWarningMessage('Resolve merge conflicts before committing.', 'Resolve Conflicts…');
    if (a) conflicts.show();
    return false;
  }
  const list = selectedFiles();
  if (!list.length && !amend && op !== 'merge') { vscode.window.showWarningMessage('Select files to commit.'); return false; }
  if (!message.trim()) { vscode.window.showWarningMessage('Enter a commit message.'); return false; }
  const paths = [...new Set(list.flatMap((f) => (f.oldPath ? [f.oldPath, f.path] : [f.path])))];
  // Without this git reads a name like [id].tsx as a pattern and takes i.tsx too.
  const literal = (list) => list.map((p) => `:(literal)${p}`);
  const msgFile = path.join(os.tmpdir(), `rm-commit-${process.pid}-${Date.now()}.txt`);
  fs.writeFileSync(msgFile, message);
  const tip = async () => (await git(['rev-parse', '--verify', '-q', 'HEAD'], { allowFail: true })).stdout.trim();
  const before = await tip();
  const staged = (await git(['write-tree'], { allowFail: true })).stdout.trim();
  try {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: amend ? 'Amending commit' : 'Committing' }, async () => {
      const addPaths = list.filter((f) => !(f.status === 'D' && f.code[0] === 'D')).map((f) => f.path);
      if (addPaths.length) await git(['add', '-A', '--', ...literal(addPaths)]);
      if (op === 'merge') await git(['commit', '--cleanup=strip', '-F', msgFile]);
      else await git(['commit', '--cleanup=strip', ...(amend ? ['--amend'] : []), '-F', msgFile, '--only', '--', ...literal(paths)]);
    });
  } catch (e) {
    // The files were staged for this commit only: without it, what was staged before comes back.
    if (staged && paths.length && (await tip()) === before) await git(['reset', '-q', staged, '--', ...literal(paths)], { allowFail: true });
    await refreshScm();
    await reload();
    vscode.window.showErrorMessage(`Commit failed: ${e.message.split('\n').slice(0, 8).join(' ')}`);
    return false;
  } finally {
    fs.rmSync(msgFile, { force: true });
  }
  const head = (await out(['log', '-1', '--format=%h %s'])).trim();
  await context.workspaceState.update('ideKit.commitMessage', '');
  await refreshScm();
  await reload();
  vscode.window.showInformationMessage(op === 'merge' ? `Merge committed: ${head}` : `${filesOf(list.length)} committed: ${head}`);
  if (push) {
    const branches = peer('git-branches');
    if (branches) await branches.pushCurrent();
    else await vscode.commands.executeCommand('git.push');
  }
  return true;
}

async function autoAdd(e) {
  const r = root();
  if (!r) return;
  const rels = [];
  for (const uri of e.files) {
    if (uri.scheme !== 'file' || !uri.fsPath.startsWith(r + path.sep)) continue;
    try { if (!fs.statSync(uri.fsPath).isFile()) continue; } catch { continue; }
    rels.push(path.relative(r, uri.fsPath));
  }
  if (!rels.length) return;
  const ignored = new Set((await git(['check-ignore', '--', ...rels], { allowFail: true })).stdout.split('\n').filter(Boolean));
  const add = rels.filter((p) => !ignored.has(p));
  if (!add.length) return;
  await git(['add', '--', ...add], { allowFail: true });
  add.forEach((p) => { seen.add(p); checked.add(p); });
  await refreshScm();
  await reload();
}

function html(webview) {
  const nonce = String(Math.random()).slice(2);
  const codicon = webview.asWebviewUri(vscode.Uri.file(path.join(vscode.env.appRoot, 'out', 'media', 'codicon.ttf')));
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; font-src ${webview.cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
@font-face{font-family:codicon;src:url(${codicon}) format('truetype')}
html,body{height:100%;margin:0;padding:0;overflow:hidden}
body{display:flex;flex-direction:column;font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);user-select:none}
#tree{flex:1;overflow:auto;outline:none;padding:2px 0}
.row{display:flex;align-items:center;height:22px;padding-right:6px;cursor:default;white-space:nowrap}
.row.test{background:#293a24}
.row:hover{background:var(--vscode-list-hoverBackground)}
.row.test:hover{background:#304529}
:where(body.vscode-light) .row.test{background:#effae7}
:where(body.vscode-light) .row.test:hover{background:#e3f2d8}
.row.sel{background:var(--vscode-list-inactiveSelectionBackground)}
#tree:focus .row.sel{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
#tree:focus .row.focus{outline:1px solid var(--vscode-list-focusOutline);outline-offset:-1px}
.tw{width:16px;flex:none;font-family:codicon;font-size:14px;text-align:center;color:var(--vscode-icon-foreground)}
input[type=checkbox]{margin:0 5px 0 1px;flex:none;width:13px;height:13px;accent-color:var(--vscode-button-background,#3574f0)}
body.vscode-dark,body.vscode-high-contrast:not(.vscode-high-contrast-light){color-scheme:dark}
body{--git-M:#80CBC4;--git-A:#C3E887;--git-D:#F77669;--git-R:#80CBC4;--git-U:#F77669;--git-C:#FFCB6B;--git-S:#FFCB6B}
body.vscode-light,body.vscode-high-contrast-light{--git-M:var(--vscode-gitDecoration-modifiedResourceForeground);--git-A:var(--vscode-gitDecoration-addedResourceForeground);--git-D:var(--vscode-gitDecoration-deletedResourceForeground);--git-R:var(--vscode-gitDecoration-renamedResourceForeground);--git-U:var(--vscode-gitDecoration-untrackedResourceForeground);--git-C:var(--vscode-gitDecoration-conflictingResourceForeground);--git-S:var(--vscode-gitDecoration-conflictingResourceForeground)}
.ic{width:16px;height:16px;flex:none;margin-right:5px;background-size:16px 16px;background-repeat:no-repeat;background-position:center}
.name{overflow:hidden;text-overflow:ellipsis}
.desc{margin-left:6px;color:var(--vscode-descriptionForeground);overflow:hidden;text-overflow:ellipsis;font-size:.95em}
.grp .name{font-weight:normal}
.acts{margin-left:auto;display:none;gap:2px;padding-left:6px}
.row:hover .acts,.row.sel .acts{display:flex}
.act{font-family:codicon;font-size:14px;width:20px;height:20px;line-height:20px;text-align:center;border-radius:4px;color:var(--vscode-icon-foreground);cursor:pointer}
.act:hover{background:var(--vscode-toolbar-hoverBackground)}
#split{flex:none;height:5px;cursor:row-resize;border-top:1px solid var(--vscode-sideBarSectionHeader-border,var(--vscode-panel-border,#3c3f41))}
#commit{flex:none;display:flex;flex-direction:column;gap:6px;padding:2px 10px 8px 10px;box-sizing:border-box;min-height:110px}
.opts{display:flex;align-items:center;gap:12px;color:var(--vscode-descriptionForeground)}
.opts label{display:flex;align-items:center;gap:4px;cursor:pointer}
textarea{flex:1;min-height:40px;resize:none;box-sizing:border-box;width:100%;padding:6px 8px;font-family:'JetBrains Mono',var(--vscode-editor-font-family);font-size:13px;line-height:1.45;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,transparent);border-radius:3px;outline:none;user-select:text}
textarea:focus{border-color:var(--vscode-focusBorder)}
.btns{display:flex;gap:8px;align-items:center}
button{font-family:inherit;font-size:inherit;padding:4px 14px;border-radius:3px;border:1px solid var(--vscode-button-border,transparent);cursor:pointer;white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis}
.primary{flex:none;color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
.primary:hover{background:var(--vscode-button-hoverBackground)}
.secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}
.secondary:hover{background:var(--vscode-button-secondaryHoverBackground)}
.empty{padding:6px 20px;color:var(--vscode-descriptionForeground)}
</style></head><body>
<div id="tree" tabindex="0"></div>
<div id="split"></div>
<div id="commit">
<div class="opts"><label><input type="checkbox" id="amend"> Amend</label></div>
<textarea id="msg" placeholder="Commit Message"></textarea>
<div class="btns"><button class="primary" id="commitBtn">Commit</button><button class="secondary" id="pushBtn">Commit and Push…</button></div>
</div>
<script nonce="${nonce}">
const vscode=acquireVsCodeApi();
const MAC=/Mac/.test(navigator.platform);
const st=vscode.getState()||{collapsed:{},commitH:150};
const tree=document.getElementById('tree'),msg=document.getElementById('msg'),amend=document.getElementById('amend'),commitBox=document.getElementById('commit');
commitBox.style.height=st.commitH+'px';
let model={groups:[],dirIcons:{}},rows=[],sel=new Set(),focus=-1,anchor=-1,beforeAmend=null;
const save=()=>vscode.setState(st);
const CH_R='\\ueab6',CH_D='\\ueab4',DIFF='\\ueae1',DISCARD='\\ueae2',ADD='\\uea60',MERGE='\\ueafe';
function build(){
  rows=[];
  for(const g of model.groups){
    const gk='g:'+g.id;
    rows.push({kind:'group',key:gk,g,files:g.files,level:0});
    if(st.collapsed[gk])continue;
    const node=()=>({dirs:new Map(),files:[],all:[]});
    const root=node();
    for(const f of g.files){
      let n=root;
      if(f.dir!=='.')for(const part of f.dir.split('/')){if(!n.dirs.has(part))n.dirs.set(part,node());n=n.dirs.get(part);n.all.push(f);}
      n.files.push(f);
    }
    const walk=(n,path,level)=>{
      for(const [name,child] of [...n.dirs.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
        let label=name,full=path?path+'/'+name:name,c=child;
        while(!c.files.length&&c.dirs.size===1){const [n2,c2]=[...c.dirs.entries()][0];label+='/'+n2;full+='/'+n2;c=c2;}
        const dk=gk+':d:'+full;
        rows.push({kind:'dir',key:dk,dir:full,label,files:c.all,level,g});
        if(!st.collapsed[dk])walk(c,full,level+1);
      }
      for(const f of n.files.slice().sort((a,b)=>a.path.localeCompare(b.path)))rows.push({kind:'file',key:gk+':f:'+f.path,f,files:[f],level,g});
    };
    walk(root,'',1);
  }
}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function render(){
  build();
  const keep=tree.scrollTop;
  tree.textContent='';
  if(!rows.length){tree.appendChild(el('div','empty','No changes'));}
  rows.forEach((r,i)=>{
    const isTest=r.kind==='file'?r.f.test:r.kind==='dir'?!!(model.testDirs||{})[r.dir]:false;
    const d=el('div','row'+(isTest?' test':'')+(sel.has(r.key)?' sel':'')+(i===focus?' focus':'')+(r.kind==='group'?' grp':''));
    d.style.paddingLeft=(4+r.level*14)+'px';
    d.dataset.i=i;
    const tw=el('span','tw',r.kind==='file'?'':(st.collapsed[r.key]?CH_R:CH_D));
    tw.dataset.toggle='1';
    d.appendChild(tw);
    if(!r.g.noCheck&&r.files.length){
      const cb=el('input');cb.type='checkbox';
      const n=r.files.filter(f=>f.checked).length;
      cb.checked=n===r.files.length;cb.indeterminate=n>0&&n<r.files.length;
      cb.addEventListener('click',e=>{e.stopPropagation();vscode.postMessage({type:'check',paths:r.files.map(f=>f.path),on:cb.checked});});
      d.appendChild(cb);
    }
    if(r.kind==='file'){
      const ic=el('span','ic');if(r.f.icon)ic.style.backgroundImage='url('+r.f.icon+')';d.appendChild(ic);
      const nm=el('span','name',r.f.name);nm.style.color=r.f.color;if(r.f.status==='D')nm.style.textDecoration='none';d.appendChild(nm);
      if(r.f.oldPath)d.appendChild(el('span','desc','← '+r.f.oldPath));
      const acts=el('span','acts');
      const act=(g,t,type)=>{const a=el('span','act',g);a.title=t;a.addEventListener('click',e=>{e.stopPropagation();select(i,false,false);vscode.postMessage({type,path:r.f.path});});acts.appendChild(a);};
      if(r.f.status==='S')act(MERGE,'Merge…','merge');
      else if(r.f.status==='C')act(MERGE,'Merge…','merge');
      else{act(DIFF,MAC?'Show Diff (⌘D)':'Show Diff (Ctrl+D)','diff');if(r.f.status==='?')act(ADD,'Add to VCS','add');else act(DISCARD,MAC?'Rollback (⌥⌘Z)':'Rollback (Ctrl+Alt+Z)','rollback');}
      d.appendChild(acts);
      d.dataset.vscodeContext=JSON.stringify({webviewSection:'rmFile',rmStatus:r.f.label,path:r.f.path,preventDefaultContextMenuItems:true});
    }else if(r.kind==='dir'){
      const ic=el('span','ic');const u=model.dirIcons[r.dir];if(u)ic.style.backgroundImage='url('+u+')';d.appendChild(ic);
      const nm=el('span','name',r.label);nm.title=r.dir;d.appendChild(nm);
      d.appendChild(el('span','desc',r.files.length+' file'+(r.files.length===1?'':'s')));
      const unv=r.files.some(f=>f.status==='?');
      if(unv){const acts=el('span','acts');const a=el('span','act',ADD);a.title='Add to VCS';a.addEventListener('click',e=>{e.stopPropagation();select(i,false,false);vscode.postMessage({type:'add'});});acts.appendChild(a);d.appendChild(acts);}
      d.dataset.vscodeContext=JSON.stringify({webviewSection:'rmDir',rmUnversioned:unv,preventDefaultContextMenuItems:true});
    }else{
      d.appendChild(el('span','name',r.g.label));
      d.appendChild(el('span','desc',r.files.length+' file'+(r.files.length===1?'':'s')));
      d.dataset.vscodeContext=JSON.stringify({webviewSection:'rmGroup',rmGroup:r.g.id,rmUnversioned:r.files.some(f=>f.status==='?'),preventDefaultContextMenuItems:true});
    }
    tree.appendChild(d);
  });
  tree.scrollTop=keep;
}
function selPaths(){const s=new Set();rows.forEach(r=>{if(sel.has(r.key))r.files.forEach(f=>s.add(f.path));});return [...s];}
function sendSel(){vscode.postMessage({type:'selection',paths:selPaths()});}
function select(i,add,range){
  if(i<0||i>=rows.length)return;
  if(range&&anchor>=0){sel=new Set();const [a,b]=[Math.min(anchor,i),Math.max(anchor,i)];for(let k=a;k<=b;k++)sel.add(rows[k].key);}
  else if(add){sel.has(rows[i].key)?sel.delete(rows[i].key):sel.add(rows[i].key);anchor=i;}
  else{sel=new Set([rows[i].key]);anchor=i;}
  focus=i;render();sendSel();
  const node=tree.children[i];if(node)node.scrollIntoView({block:'nearest'});
}
function preview(i){const r=rows[i];if(r&&r.kind==='file')vscode.postMessage({type:'preview',path:r.f.path});}
function toggle(r){st.collapsed[r.key]=!st.collapsed[r.key];save();render();}
tree.addEventListener('contextmenu',e=>{
  const d=e.target.closest('.row');if(!d)return;
  const i=+d.dataset.i;if(!sel.has(rows[i].key))select(i,false,false);
});
tree.addEventListener('click',e=>{
  const d=e.target.closest('.row');if(!d)return;
  tree.focus();
  const i=+d.dataset.i;const r=rows[i];
  if(e.target.dataset.toggle&&r.kind!=='file'){toggle(r);return;}
  if(e.target.tagName==='INPUT'||e.target.classList.contains('act'))return;
  if(e.detail>1)return;
  select(i,e.metaKey||e.ctrlKey,e.shiftKey);
  if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey)preview(i);
});
tree.addEventListener('dblclick',e=>{
  const d=e.target.closest('.row');if(!d||e.target.tagName==='INPUT'||e.target.classList.contains('act'))return;
  const r=rows[+d.dataset.i];
  if(r.kind==='file')vscode.postMessage({type:'open',path:r.f.path});else if(!e.target.dataset.toggle)toggle(r);
});
tree.addEventListener('keydown',e=>{
  const r=rows[focus];
  if(e.key==='ArrowDown'){e.preventDefault();select(Math.min(rows.length-1,focus+1),false,e.shiftKey);preview(focus);}
  else if(e.key==='ArrowUp'){e.preventDefault();select(Math.max(0,focus-1),false,e.shiftKey);preview(focus);}
  else if(e.key==='ArrowLeft'&&r){e.preventDefault();if(r.kind!=='file'&&!st.collapsed[r.key])toggle(r);else{for(let k=focus-1;k>=0;k--)if(rows[k].level<r.level){select(k,false,false);break;}}}
  else if(e.key==='ArrowRight'&&r){e.preventDefault();if(r.kind!=='file'&&st.collapsed[r.key])toggle(r);}
  else if(e.key==='Enter'&&r){e.preventDefault();if(r.kind==='file')vscode.postMessage({type:'open',path:r.f.path});else toggle(r);}
  else if(e.key===' '&&r){e.preventDefault();const ps=selPaths();const all=rows.filter(x=>sel.has(x.key)).flatMap(x=>x.files);vscode.postMessage({type:'check',paths:ps,on:!all.every(f=>f.checked)});}
  else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='d'){e.preventDefault();vscode.postMessage({type:'diff'});}
  else if((e.metaKey||e.ctrlKey)&&e.altKey&&(e.key.toLowerCase()==='z'||e.code==='KeyZ')){e.preventDefault();vscode.postMessage({type:'rollback'});}
  else if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'){e.preventDefault();sel=new Set(rows.map(x=>x.key));render();sendSel();}
  else if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();msg.focus();}
  else if((e.key==='Delete'||e.key==='Backspace')&&!e.altKey&&!e.shiftKey&&r){e.preventDefault();vscode.postMessage({type:'delete'});}
});
const split=document.getElementById('split');
split.addEventListener('mousedown',e=>{e.preventDefault();const y0=e.clientY,h0=commitBox.offsetHeight;
  const mv=ev=>{const h=Math.max(90,Math.min(window.innerHeight-60,h0-(ev.clientY-y0)));commitBox.style.height=h+'px';st.commitH=h;};
  const up=()=>{window.removeEventListener('mousemove',mv);window.removeEventListener('mouseup',up);save();};
  window.addEventListener('mousemove',mv);window.addEventListener('mouseup',up);});
const send=(push)=>vscode.postMessage({type:'commit',message:msg.value,amend:amend.checked,push});
document.getElementById('commitBtn').onclick=()=>send(false);
document.getElementById('pushBtn').onclick=()=>send(true);
msg.addEventListener('input',()=>vscode.postMessage({type:'message',message:msg.value}));
msg.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();send(e.altKey);}});
amend.addEventListener('change',()=>{
  if(amend.checked){beforeAmend=msg.value;vscode.postMessage({type:'amend',on:true,message:msg.value});}
  else if(beforeAmend!==null){msg.value=beforeAmend;beforeAmend=null;vscode.postMessage({type:'message',message:msg.value});}
});
window.addEventListener('message',e=>{const d=e.data;
  if(d.type==='model'){model=d.model;const keys=new Set();build();rows.forEach(r=>keys.add(r.key));sel=new Set([...sel].filter(k=>keys.has(k)));if(focus>=rows.length)focus=rows.length-1;render();}
  if(d.type==='message'){msg.value=d.message;}
  if(d.type==='amendFill'){msg.value=d.message;}
  if(d.type==='committed'){msg.value='';amend.checked=false;beforeAmend=null;}
  if(d.type==='focusMessage'){msg.focus();}
  if(d.type==='focusTree'){tree.focus();if(focus<0&&rows.length)select(0,false,false);}
  if(d.type==='collapseAll'){rows.forEach(r=>{if(r.kind!=='file')st.collapsed[r.key]=true;});save();render();}
  if(d.type==='expandAll'){st.collapsed={};save();render();}
});
vscode.postMessage({type:'ready'});
</script></body></html>`;
}

const viewProvider = {
  resolveWebviewView(wv) {
    panel = wv;
    // The menu of Source Control takes the name from package.json, where it has to differ from the editor's own Changes.
    wv.title = 'Changes';
    const codiconDir = vscode.Uri.file(path.join(vscode.env.appRoot, 'out', 'media'));
    wv.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.file(context.extensionPath), ...iconRoots(), codiconDir] };
    wv.webview.html = html(wv.webview);
    wv.onDidDispose(() => { panel = undefined; });
    wv.webview.onDidReceiveMessage(async (m) => {
      try {
        if (m.type === 'ready') {
          wv.webview.postMessage({ type: 'message', message: context.workspaceState.get('ideKit.commitMessage', '') });
          post();
        }
        if (m.type === 'selection') selection = m.paths;
        if (m.type === 'check') {
          for (const p of m.paths) { if (m.on) checked.add(p); else checked.delete(p); }
          post();
        }
        if (m.type === 'preview') await openFile(m.path, { preview: true, preserveFocus: true });
        if (m.type === 'open') await openFile(m.path, { preview: false, preserveFocus: false });
        if (m.type === 'diff') await diff(m.path ? { path: m.path } : undefined);
        if (m.type === 'rollback') await rollback(m.path ? { path: m.path } : undefined);
        if (m.type === 'add') await addToVcs({ path: m.path });
        if (m.type === 'delete') await deleteFiles();
        if (m.type === 'merge') await require('./conflicts').openAny(m.path);
        if (m.type === 'message') context.workspaceState.update('ideKit.commitMessage', m.message);
        if (m.type === 'amend' && !m.message.trim()) {
          const last = (await out(['log', '-1', '--format=%B'])).trim();
          wv.webview.postMessage({ type: 'amendFill', message: last });
          context.workspaceState.update('ideKit.commitMessage', last);
        }
        if (m.type === 'commit' && (await commit(m))) wv.webview.postMessage({ type: 'committed' });
      } catch (e) {
        vscode.window.showErrorMessage(e.message);
      }
    });
  },
};

function activate(ctx) {
  context = ctx;
  let timer;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(reload, 300); };
  const msg = (type) => () => panel && panel.webview.postMessage({ type });
  ctx.subscriptions.push(
    vscode.window.registerWebviewViewProvider('ideKit.changes', viewProvider, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration('workbench.iconTheme')) return;
      icons.reset();
      if (!panel) return;
      panel.webview.options = { ...panel.webview.options, localResourceRoots: [vscode.Uri.file(context.extensionPath), ...iconRoots(), vscode.Uri.file(path.join(vscode.env.appRoot, 'out', 'media'))] };
      post();
    }),
    vscode.workspace.registerTextDocumentContentProvider(EMPTY, { provideTextDocumentContent: () => '' }),
    vscode.commands.registerCommand('ideKit.changes.diff', diff),
    vscode.commands.registerCommand('ideKit.changes.rollback', rollback),
    vscode.commands.registerCommand('ideKit.changes.rollbackAll', rollbackAll),
    vscode.commands.registerCommand('ideKit.changes.addToVcs', addToVcs),
    vscode.commands.registerCommand('ideKit.changes.delete', deleteFiles),
    vscode.commands.registerCommand('ideKit.changes.jumpToSource', jumpToSource),
    vscode.commands.registerCommand('ideKit.changes.refresh', () => reload()),
    vscode.commands.registerCommand('ideKit.changes.collapseAll', msg('collapseAll')),
    vscode.commands.registerCommand('ideKit.changes.expandAll', msg('expandAll')),
    vscode.commands.registerCommand('ideKit.changes.show', async () => {
      await vscode.commands.executeCommand('ideKit.changes.focus');
      if (panel) panel.webview.postMessage({ type: 'focusTree' });
    }),
    vscode.commands.registerCommand('ideKit.changes.focusMessage', async () => {
      await vscode.commands.executeCommand('ideKit.changes.focus');
      if (panel) panel.webview.postMessage({ type: 'focusMessage' });
    }),
    vscode.workspace.onDidSaveTextDocument(schedule),
    vscode.workspace.onDidCreateFiles((e) => autoAdd(e).catch(() => {})),
    vscode.workspace.onDidDeleteFiles(schedule),
    vscode.workspace.onDidRenameFiles(schedule),
  );
  if (shelfApi().onDidChangePending) ctx.subscriptions.push(shelfApi().onDidChangePending(() => post()));
  const ext = vscode.extensions.getExtension('vscode.git');
  if (ext) {
    Promise.resolve(ext.isActive ? ext.exports : ext.activate()).then((e) => {
      const api = e.getAPI(1);
      const hook = (repo) => ctx.subscriptions.push(repo.state.onDidChange(schedule));
      api.repositories.forEach(hook);
      ctx.subscriptions.push(api.onDidOpenRepository(hook));
    }, () => {});
  }
  reload();
}

/** Whether the panel has the file ticked. It may not have seen the newest files yet: those start like all others, without new ones. */
const isTicked = (rel, untracked) => (seen.has(rel) ? checked.has(rel) : !untracked);

module.exports = { activate, isTicked, parse, onDidChangeFiles: changeEmitter.event, getFiles: () => files };
