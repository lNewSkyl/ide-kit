const vscode = require('vscode');
const path = require('path');
const { root, git, out, gitUri } = require('./gitutil');
const icons = require('./icontheme');
const { isTestPath } = require('./testpath');

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
/** Colors of the file names, defined in the styles below: light themes bring their own. */
const COLOR = { M: 'var(--git-M)', A: 'var(--git-A)', D: 'var(--git-D)', R: 'var(--git-R)', C: 'var(--git-C)', T: 'var(--git-T)' };

let panel = null;
let state = null;

function parseNameStatus(text) {
  const t = text.split('\0').filter((x) => x !== '');
  const files = [];
  for (let i = 0; i < t.length; ) {
    const code = t[i++];
    const s = code[0];
    if (s === 'R' || s === 'C') { files.push({ status: s, oldPath: t[i], path: t[i + 1] }); i += 2; }
    else { files.push({ status: s, path: t[i] }); i += 1; }
  }
  return files;
}

async function collect(b, run) {
  const remote = b.upstream ? b.upstream.split('/')[0] : 'origin';
  const target = b.upstream ? b.upstream.split('/').slice(1).join('/') : b.name;
  const range = b.upstream ? [`${b.upstream}..${b.name}`] : [b.name, '--not', '--remotes'];
  const log = await out(['log', '--format=%H%x1f%h%x1f%an%x1f%ar%x1f%s', '-n', '300', ...range]);
  const commits = log.split('\n').filter(Boolean).map((l) => { const [hash, short, author, date, subject] = l.split('\x1f'); return { hash, short, author, date, subject }; });
  let behind = 0;
  if (b.upstream) behind = Number((await git(['rev-list', '--count', `${b.name}..${b.upstream}`], { allowFail: true })).stdout.trim()) || 0;
  let base = EMPTY_TREE;
  if (commits.length) {
    const parent = (await git(['rev-parse', '--verify', '-q', `${commits[commits.length - 1].hash}^`], { allowFail: true })).stdout.trim();
    if (parent) base = parent;
  }
  return { branch: b.name, remote, target, isNew: !b.upstream, behind, commits, base, tip: b.name, run, filesCache: new Map() };
}

async function filesFor(sel) {
  if (state.filesCache.has(sel)) return state.filesCache.get(sel);
  let files = [];
  if (sel === 'all') {
    if (state.commits.length) files = parseNameStatus(await out(['diff', '--name-status', '-z', '-M', state.base, state.tip]));
  } else {
    files = parseNameStatus(await out(['diff-tree', '--no-commit-id', '-r', '--root', '--name-status', '-z', '-M', sel]));
  }
  state.filesCache.set(sel, files);
  return files;
}

function iconUri(rel, folder) {
  const f = icons.iconFile(rel, folder);
  return f && panel ? panel.webview.asWebviewUri(vscode.Uri.file(f)).toString() : '';
}

async function sendFiles(sel) {
  const files = await filesFor(sel);
  const dirIcons = {};
  const testDirs = {};
  const view = files.map((f) => {
    const dir = path.dirname(f.path);
    if (dir !== '.') { let d = ''; for (const part of dir.split('/')) { d = d ? d + '/' + part : part; if (!(d in dirIcons)) { dirIcons[d] = iconUri(d, true); testDirs[d] = isTestPath(d); } } }
    return { ...f, name: path.basename(f.path), dir, icon: iconUri(f.path, false), color: COLOR[f.status] || '', test: isTestPath(f.path) };
  });
  panel.webview.postMessage({ type: 'files', sel, files: view, dirIcons, testDirs });
}

async function openDiff(sel, f) {
  const r = root();
  let left;
  let right;
  let title;
  if (sel === 'all') {
    left = state.base; right = state.tip;
    title = `${path.basename(f.path)} (${state.branch} vs ${state.isNew ? 'base' : state.remote + '/' + state.target})`;
  } else {
    const c = state.commits.find((x) => x.hash === sel);
    left = `${sel}^`; right = sel;
    title = `${path.basename(f.path)} (${c ? c.short : sel.slice(0, 7)})`;
  }
  const leftPath = f.oldPath || f.path;
  const l = f.status === 'A' ? await gitUri(path.join(r, f.path), EMPTY_TREE) : await gitUri(path.join(r, leftPath), left);
  const rr = f.status === 'D' ? await gitUri(path.join(r, f.path), EMPTY_TREE) : await gitUri(path.join(r, f.path), right);
  return require('./difftab').open(l, rr, title, { preview: true });
}

async function doPush({ force, tags }) {
  const s = state;
  const args = ['push', ...(force ? ['--force-with-lease'] : []), ...(s.isNew ? ['-u'] : []), ...(tags ? ['--tags'] : []), s.remote, `${s.branch}:${s.target}`];
  const ok = await s.run(`${force ? 'Force pushing' : 'Pushing'} ${s.branch}`, args);
  if (!ok) return ok;
  if (panel) panel.dispose();
  const n = s.commits.length;
  const what = n ? `${n} commit${n === 1 ? '' : 's'}` : 'nothing new';
  vscode.window.showInformationMessage(`${force ? 'Force pushed' : 'Pushed'} ${what} to ${s.remote}/${s.target}${tags ? ' with tags' : ''}.`);
  return ok;
}

function html(webview) {
  const nonce = String(Math.random()).slice(2);
  const codicon = webview.asWebviewUri(vscode.Uri.file(path.join(vscode.env.appRoot, 'out', 'media', 'codicon.ttf')));
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource}; font-src ${webview.cspSource}; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
@font-face{font-family:codicon;src:url(${codicon}) format('truetype')}
html,body{height:100%;margin:0;padding:0;overflow:hidden}
body{display:flex;flex-direction:column;font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);background:var(--vscode-editor-background);user-select:none}
#main{flex:1;display:flex;min-height:0;border-bottom:1px solid var(--vscode-panel-border,#3c3f41)}
.pane{overflow:auto;outline:none;padding:4px 0}
#left{flex:none;width:50%}
#right{flex:1;min-width:120px}
#split{flex:none;width:5px;cursor:col-resize;border-left:1px solid var(--vscode-panel-border,#3c3f41)}
.row{display:flex;align-items:center;height:22px;padding-right:8px;cursor:default;white-space:nowrap}
.row.test{background:#293a24}
.row:hover{background:var(--vscode-list-hoverBackground)}
.row.test:hover{background:#304529}
:where(body.vscode-light) .row.test{background:#effae7}
:where(body.vscode-light) .row.test:hover{background:#e3f2d8}
.row.sel{background:var(--vscode-list-inactiveSelectionBackground)}
.pane:focus .row.sel{background:var(--vscode-list-activeSelectionBackground);color:var(--vscode-list-activeSelectionForeground)}
.tw{width:16px;flex:none;font-family:codicon;font-size:14px;text-align:center;color:var(--vscode-icon-foreground)}
.ci{width:16px;flex:none;margin-right:5px;font-family:codicon;font-size:14px;text-align:center;color:var(--vscode-icon-foreground)}
.ic{width:16px;height:16px;flex:none;margin-right:5px;background-size:16px 16px;background-repeat:no-repeat;background-position:center}
.name{overflow:hidden;text-overflow:ellipsis}
.desc{margin-left:8px;color:var(--vscode-descriptionForeground);overflow:hidden;text-overflow:ellipsis;font-size:.95em}
.branch .name{font-weight:600}
.tag{margin-left:8px;padding:0 6px;border-radius:8px;font-size:.85em;color:var(--vscode-badge-foreground);background:var(--vscode-badge-background)}
.empty{padding:6px 16px;color:var(--vscode-descriptionForeground)}
#warn{display:none;padding:6px 12px;color:var(--vscode-editorWarning-foreground,#e5c07b);border-bottom:1px solid var(--vscode-panel-border,#3c3f41)}
#bar{flex:none;display:flex;align-items:center;gap:10px;padding:10px 14px}
#bar label{display:flex;align-items:center;gap:5px;cursor:pointer;color:var(--vscode-descriptionForeground)}
input[type=checkbox]{margin:0;width:13px;height:13px;accent-color:var(--vscode-button-background,#3574f0)}
body.vscode-dark,body.vscode-high-contrast:not(.vscode-high-contrast-light){color-scheme:dark}
body{--git-M:#80CBC4;--git-A:#C3E887;--git-D:#F77669;--git-R:#80CBC4;--git-C:#80CBC4;--git-T:#80CBC4}
body.vscode-light,body.vscode-high-contrast-light{--git-M:var(--vscode-gitDecoration-modifiedResourceForeground);--git-A:var(--vscode-gitDecoration-addedResourceForeground);--git-D:var(--vscode-gitDecoration-deletedResourceForeground);--git-R:var(--vscode-gitDecoration-renamedResourceForeground);--git-C:var(--vscode-gitDecoration-modifiedResourceForeground);--git-T:var(--vscode-gitDecoration-modifiedResourceForeground)}
.sp{flex:1}
button{font-family:inherit;font-size:inherit;padding:4px 16px;border-radius:3px;border:1px solid var(--vscode-button-border,transparent);cursor:pointer;white-space:nowrap}
.secondary{color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground)}
.secondary:hover{background:var(--vscode-button-secondaryHoverBackground)}
.splitbtn{display:flex;position:relative}
.primary{color:var(--vscode-button-foreground);background:var(--vscode-button-background)}
.primary:hover{background:var(--vscode-button-hoverBackground)}
#push{border-radius:3px 0 0 3px;min-width:80px}
#more{border-radius:0 3px 3px 0;padding:4px 6px;font-family:codicon;border-left:1px solid var(--vscode-button-separator,rgba(255,255,255,.4))}
#menu{display:none;position:absolute;right:0;bottom:calc(100% + 4px);background:var(--vscode-menu-background,var(--vscode-editorWidget-background));color:var(--vscode-menu-foreground,var(--vscode-foreground));border:1px solid var(--vscode-menu-border,var(--vscode-widget-border,#454545));border-radius:4px;padding:4px;box-shadow:0 2px 8px rgba(0,0,0,.36);z-index:5}
#menu div{padding:4px 12px;border-radius:3px;cursor:pointer;white-space:nowrap}
#menu div:hover{background:var(--vscode-menu-selectionBackground,var(--vscode-list-activeSelectionBackground));color:var(--vscode-menu-selectionForeground,inherit)}
</style></head><body>
<div id="warn"></div>
<div id="main"><div id="left" class="pane" tabindex="0"></div><div id="split"></div><div id="right" class="pane" tabindex="0"></div></div>
<div id="bar"><label><input type="checkbox" id="tags"> Push tags</label><span class="sp"></span>
<button class="secondary" id="cancel">Cancel</button>
<span class="splitbtn"><button class="primary" id="push">Push</button><button class="primary" id="more" title="More push options"></button>
<div id="menu"><div id="force">Force Push (with lease)</div></div></span></div>
<script nonce="${nonce}">
const vscode=acquireVsCodeApi();
const st=vscode.getState()||{leftW:null,collapsed:{}};
const L=document.getElementById('left'),R=document.getElementById('right'),warn=document.getElementById('warn'),menu=document.getElementById('menu'),tags=document.getElementById('tags');
const CH_R='\\ueab6',CH_D='\\ueab4',BRANCH='\\uea68',COMMIT='\\ueafc';
let data=null,sel='all',lrows=[],lfocus=0,files=[],dirIcons={},testDirs={},rrows=[],rfocus=-1,branchOpen=true;
if(st.leftW)L.style.width=st.leftW+'px';
const save=()=>vscode.setState(st);
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function renderLeft(){
  L.textContent='';lrows=[{sel:'all'}];
  const b=el('div','row branch'+(sel==='all'?' sel':''));b.style.paddingLeft='4px';
  const tw=el('span','tw',branchOpen?CH_D:CH_R);tw.addEventListener('click',e=>{e.stopPropagation();branchOpen=!branchOpen;renderLeft();});b.appendChild(tw);
  b.appendChild(el('span','ci',BRANCH));
  b.appendChild(el('span','name',data.branch));
  b.appendChild(el('span','desc','→ '+data.remote+' : '+data.target));
  if(data.isNew)b.appendChild(el('span','tag','New'));
  b.addEventListener('click',()=>pickLeft(0));
  L.appendChild(b);
  if(!data.commits.length){L.appendChild(el('div','empty','Nothing to push'));return;}
  if(!branchOpen)return;
  data.commits.forEach((c,i)=>{
    lrows.push({sel:c.hash});
    const d=el('div','row'+(sel===c.hash?' sel':''));d.style.paddingLeft='34px';
    d.appendChild(el('span','ci',COMMIT));
    const nm=el('span','name',c.subject);nm.title=c.subject;d.appendChild(nm);
    d.appendChild(el('span','desc',c.short+' · '+c.author+' · '+c.date));
    d.addEventListener('click',()=>pickLeft(i+1));
    L.appendChild(d);
  });
}
function pickLeft(i){
  if(i<0||i>=lrows.length)return;
  lfocus=i;sel=lrows[i].sel;renderLeft();
  const n=L.children[i];if(n)n.scrollIntoView({block:'nearest'});
  R.textContent='';vscode.postMessage({type:'files',sel});
}
function buildRight(){
  rrows=[];
  const node=()=>({dirs:new Map(),files:[],count:0});
  const root=node();
  for(const f of files){let n=root;root.count++;if(f.dir!=='.')for(const p of f.dir.split('/')){if(!n.dirs.has(p))n.dirs.set(p,node());n=n.dirs.get(p);n.count++;}n.files.push(f);}
  const walk=(n,pth,level)=>{
    for(const [name,child] of [...n.dirs.entries()].sort((a,b)=>a[0].localeCompare(b[0]))){
      let label=name,full=pth?pth+'/'+name:name,c=child;
      while(!c.files.length&&c.dirs.size===1){const [n2,c2]=[...c.dirs.entries()][0];label+='/'+n2;full+='/'+n2;c=c2;}
      const k='d:'+full;
      rrows.push({kind:'dir',key:k,dir:full,label,count:c.count,level});
      if(!st.collapsed[k])walk(c,full,level+1);
    }
    for(const f of n.files.slice().sort((a,b)=>a.name.localeCompare(b.name)))rrows.push({kind:'file',key:'f:'+f.path,f,level});
  };
  if(files.length){rrows.push({kind:'root',key:'root',label:files.length+' file'+(files.length===1?'':'s'),level:0});if(!st.collapsed.root)walk(root,'',1);}
}
function renderRight(){
  buildRight();
  R.textContent='';
  if(!rrows.length){R.appendChild(el('div','empty',data&&data.commits.length?'No file changes':'Nothing to push'));return;}
  rrows.forEach((r,i)=>{
    const isTest=r.kind==='file'?r.f.test:r.kind==='dir'?!!testDirs[r.dir]:false;
    const d=el('div','row'+(isTest?' test':'')+(i===rfocus?' sel':''));d.style.paddingLeft=(4+r.level*16)+'px';
    const tw=el('span','tw',r.kind==='file'?'':(st.collapsed[r.key]?CH_R:CH_D));
    tw.addEventListener('click',e=>{e.stopPropagation();toggle(r);});d.appendChild(tw);
    if(r.kind==='file'){
      const ic=el('span','ic');if(r.f.icon)ic.style.backgroundImage='url('+r.f.icon+')';d.appendChild(ic);
      const nm=el('span','name',r.f.name);nm.style.color=r.f.color;nm.title=r.f.path;d.appendChild(nm);
      if(r.f.oldPath)d.appendChild(el('span','desc','← '+r.f.oldPath));
      d.addEventListener('dblclick',()=>openFile(r));
    }else{
      const ic=el('span','ic');const u=r.kind==='dir'?dirIcons[r.dir]:'';if(u)ic.style.backgroundImage='url('+u+')';d.appendChild(ic);
      const nm=el('span','name',r.kind==='root'?'':r.label);if(r.dir)nm.title=r.dir;d.appendChild(nm);
      d.appendChild(el('span','desc',r.kind==='root'?r.label:r.count+' file'+(r.count===1?'':'s')));
      d.addEventListener('dblclick',()=>toggle(r));
    }
    d.addEventListener('click',()=>{rfocus=i;renderRight();R.focus();});
    R.appendChild(d);
  });
}
function toggle(r){if(r.kind==='file')return;st.collapsed[r.key]=!st.collapsed[r.key];save();renderRight();}
function openFile(r){vscode.postMessage({type:'open',sel,f:{path:r.f.path,oldPath:r.f.oldPath,status:r.f.status}});}
L.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'){e.preventDefault();pickLeft(lfocus+1);}
  else if(e.key==='ArrowUp'){e.preventDefault();pickLeft(lfocus-1);}
  else if(e.key==='ArrowRight'&&lfocus===0&&!branchOpen){branchOpen=true;renderLeft();}
  else if(e.key==='ArrowLeft'&&lfocus===0&&branchOpen){branchOpen=false;renderLeft();}
  else if(e.key==='ArrowRight'||e.key==='Tab'&&!e.shiftKey){if(rrows.length){e.preventDefault();R.focus();if(rfocus<0){rfocus=0;renderRight();}}}
});
R.addEventListener('keydown',e=>{
  const r=rrows[rfocus];
  if(e.key==='ArrowDown'){e.preventDefault();if(rfocus<rrows.length-1){rfocus++;renderRight();R.children[rfocus].scrollIntoView({block:'nearest'});}}
  else if(e.key==='ArrowUp'){e.preventDefault();if(rfocus>0){rfocus--;renderRight();R.children[rfocus].scrollIntoView({block:'nearest'});}}
  else if(e.key==='ArrowRight'&&r&&r.kind!=='file'&&st.collapsed[r.key])toggle(r);
  else if(e.key==='ArrowLeft'&&r&&r.kind!=='file'&&!st.collapsed[r.key])toggle(r);
  else if(e.key==='ArrowLeft'){e.preventDefault();L.focus();}
  else if(e.key==='Enter'&&r){e.preventDefault();r.kind==='file'?openFile(r):toggle(r);}
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(menu.style.display==='block'){menu.style.display='none';return;}vscode.postMessage({type:'cancel'});}
  if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();push(false);}
});
function push(force){menu.style.display='none';vscode.postMessage({type:'push',force,tags:tags.checked});}
document.getElementById('push').addEventListener('click',()=>push(false));
document.getElementById('force').addEventListener('click',()=>push(true));
document.getElementById('cancel').addEventListener('click',()=>vscode.postMessage({type:'cancel'}));
document.getElementById('more').addEventListener('click',e=>{e.stopPropagation();menu.style.display=menu.style.display==='block'?'none':'block';});
document.addEventListener('click',()=>{menu.style.display='none';});
const split=document.getElementById('split');
split.addEventListener('mousedown',e=>{e.preventDefault();const x0=e.clientX,w0=L.offsetWidth;
  const mv=ev=>{const w=Math.max(160,Math.min(window.innerWidth-200,w0+ev.clientX-x0));L.style.width=w+'px';st.leftW=w;};
  const up=()=>{removeEventListener('mousemove',mv);removeEventListener('mouseup',up);save();};
  addEventListener('mousemove',mv);addEventListener('mouseup',up);});
window.addEventListener('message',e=>{
  const d=e.data;
  if(d.type==='data'){data=d.data;sel='all';lfocus=0;
    if(data.behind){warn.style.display='block';warn.textContent=data.remote+'/'+data.target+' has '+data.behind+' commit'+(data.behind===1?'':'s')+' that this branch does not. A regular Push will be rejected: update the branch, or use Force Push if you rewrote its history.';}
    else warn.style.display='none';
    renderLeft();L.focus();vscode.postMessage({type:'files',sel:'all'});}
  if(d.type==='files'&&d.sel===sel){files=d.files;dirIcons=d.dirIcons;testDirs=d.testDirs||{};rfocus=-1;renderRight();}
});
vscode.postMessage({type:'ready'});
</script></body></html>`;
}

async function show(b, run) {
  state = await collect(b, run);
  icons.reset();
  const title = `Push Commits to ${path.basename(root())}`;
  const roots = [vscode.Uri.file(path.join(vscode.env.appRoot, 'out', 'media'))];
  const dir = icons.themeDir();
  if (dir) roots.push(vscode.Uri.file(dir));
  if (panel) {
    panel.title = title;
    panel.webview.options = { enableScripts: true, localResourceRoots: roots };
    panel.reveal(vscode.ViewColumn.Active);
    panel.webview.html = html(panel.webview);
    return;
  }
  panel = vscode.window.createWebviewPanel('ideKit.pushCommits', title, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: roots });
  panel.iconPath = new vscode.ThemeIcon('arrow-up');
  panel.webview.html = html(panel.webview);
  panel.onDidDispose(() => { panel = null; });
  panel.webview.onDidReceiveMessage(async (m) => {
    try {
      if (m.type === 'ready') panel.webview.postMessage({ type: 'data', data: { branch: state.branch, remote: state.remote, target: state.target, isNew: state.isNew, behind: state.behind, commits: state.commits } });
      if (m.type === 'files') await sendFiles(m.sel);
      if (m.type === 'open') await openDiff(m.sel, m.f);
      if (m.type === 'cancel') panel.dispose();
      if (m.type === 'push') await doPush(m);
    } catch (e) {
      vscode.window.showErrorMessage(e.message);
    }
  });
}

module.exports = { show, parseNameStatus, collect };
