(function () {
  const TEST_COLORS = new Set(['rgb(106, 171, 115)', 'rgb(128, 203, 199)', 'rgb(195, 232, 138)', 'rgb(247, 118, 108)', 'rgb(247, 118, 110)', 'rgb(255, 203, 110)']);
  const TEST_SOURCE = 'rgb(106, 171, 115)';
  const EXCLUDED = 'rgb(79, 87, 92)';

  function colorOf(node) {
    const label = node.querySelector('.monaco-icon-label');
    if (!label) return null;
    const nameEl = label.querySelector('.label-name');
    const key = (node.getAttribute('aria-label') || '') + '|' + (nameEl ? nameEl.textContent : '');
    const decorated = Array.from(label.classList).some((c) => c.indexOf('monaco-decoration-itemColor-') === 0);
    if (!decorated && node.dataset.rmKey === key && node.dataset.rmGrace && Date.now() - Number(node.dataset.rmGrace) < 1500) return null;
    if (!decorated && node.dataset.rmKey === key && !node.dataset.rmGrace) {
      node.dataset.rmGrace = String(Date.now());
      return null;
    }
    delete node.dataset.rmGrace;
    node.dataset.rmKey = key;
    return getComputedStyle(label).color;
  }

  function toggle(el, cls, on) {
    if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
  }

  function markRows() {
    for (const row of Array.from(document.querySelectorAll('.explorer-folders-view .monaco-list-row'))) {
      const c = colorOf(row);
      if (c === null) continue;
      toggle(row, 'rm-test-row', TEST_COLORS.has(c));
      toggle(row, 'rm-plain', c === TEST_SOURCE);
      toggle(row, 'rm-excl-row', c === EXCLUDED);
    }
    for (const row of Array.from(document.querySelectorAll('.quick-input-widget .quick-input-list .monaco-list-row'))) {
      const d = row.querySelector('.label-description');
      toggle(row, 'rm-test-qp', flag('testRowHighlight') && !!d && (d.textContent || '').endsWith('\u200b'));
    }
    for (const tab of Array.from(document.querySelectorAll('.tabs-container .tab'))) {
      const c = colorOf(tab);
      if (c === null) continue;
      toggle(tab, 'rm-plain-tab', c === TEST_SOURCE);
      toggle(tab, 'rm-test-tab', TEST_COLORS.has(c));
      toggle(tab, 'rm-excl-tab', c === EXCLUDED);
    }
  }

  let observedEditor = null;
  const ctx = document.createElement('canvas').getContext('2d');
  const SEP = ' \u203a ';

  function fitText(full, font, avail) {
    ctx.font = font;
    const w = (t) => ctx.measureText(t).width;
    if (w(full) <= avail) return full;
    const parts = full.split(SEP);
    for (let i = 1; i < parts.length - 1; i++) {
      const t = [parts[0], '\u2026'].concat(parts.slice(i + 1)).join(SEP);
      if (w(t) <= avail) return t;
    }
    return ['\u2026', parts[parts.length - 1]].join(SEP);
  }

  function placeCrumbs() {
    const editor = document.querySelector('.part.editor');
    const bar = document.querySelector('.part.statusbar');
    if (!editor || !bar) return;
    const item = bar.querySelector('[id$=".ideKit.crumbs"]');
    if (!item) return;
    const base = (item.offsetParent || bar).getBoundingClientRect().left;
    let start = editor.getBoundingClientRect().left;
    const leftItems = bar.querySelector('.left-items');
    if (leftItems) {
      for (const el of Array.from(leftItems.children)) {
        if (el === item) continue;
        const r = el.getBoundingClientRect();
        if (r.width) start = Math.max(start, r.right + 12);
      }
    }
    let end = bar.getBoundingClientRect().right;
    const rightItems = bar.querySelector('.right-items');
    if (rightItems) {
      for (const el of Array.from(rightItems.children)) {
        const r = el.getBoundingClientRect();
        if (r.width) end = Math.min(end, r.left - 12);
      }
    }
    const max = Math.max(0, Math.round(end - start));
    const left = Math.round(start - base) + 'px';
    if (bar.style.getPropertyValue('--rm-crumbs-left') !== left) bar.style.setProperty('--rm-crumbs-left', left);
    if (bar.style.getPropertyValue('--rm-crumbs-max') !== max + 'px') bar.style.setProperty('--rm-crumbs-max', max + 'px');
    const label = item.querySelector('.statusbar-item-label');
    if (!label) return;
    const shown = label.textContent;
    if (label.dataset.rmShown !== shown) label.dataset.rmFull = shown;
    const full = label.dataset.rmFull || shown;
    const desired = fitText(full, getComputedStyle(label).font, max - 14);
    label.dataset.rmShown = desired;
    if (shown !== desired) label.textContent = desired;
    if (observedEditor !== editor && window.ResizeObserver) {
      observedEditor = editor;
      new ResizeObserver(schedule).observe(editor);
    }
  }

  function markFind() {
    const widget = document.querySelector('.quick-input-widget');
    if (!widget) return;
    const title = widget.querySelector('.quick-input-title');
    toggle(widget, 'rm-find', !!title && /^(Find in |Search Files)/.test(title.textContent || ''));
  }

  let anchor = null;
  const USAGES = /^(Method|Class|Module|Translation) .*\s\d+ usages?$|^Choose Declaration of /;
  const POPUP = /^(Navigate to$|Views of #|Choose Related File|Choose Test|Choose Tested Class|Git Branches|Local branch |Remote branch |Create |Compare |Rename |Checkout Tag)/;
  const COMPACT = /^(Navigate to$|Views of #|Choose Related File|Choose Test|Choose Tested Class)/;
  const caretAnchor = () => {
    const c = document.querySelector('.monaco-editor.focused .cursors-layer .cursor');
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.height) anchor = { x: r.left, top: r.top, bottom: r.bottom, t: Date.now() };
  };
  window.addEventListener('keydown', (e) => { if (e.isTrusted && (e.metaKey || e.ctrlKey)) caretAnchor(); }, true);
  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted || !e.target || !e.target.closest) return;
    const item = e.target.closest('.statusbar-item, .rm-title-branch');
    if (item) {
      const r = item.getBoundingClientRect();
      anchor = { x: r.left, top: r.top, bottom: r.bottom, t: Date.now() };
      return;
    }
    if (!e.target.closest('.monaco-editor')) return;
    anchor = { x: e.clientX, top: e.clientY - 10, bottom: e.clientY + 10, t: Date.now() };
  }, true);

  function markPopup() {
    const widget = document.querySelector('.quick-input-widget');
    if (!widget) return;
    const title = widget.querySelector('.quick-input-title');
    const text = title ? title.textContent || '' : '';
    const usages = USAGES.test(text);
    toggle(widget, 'rm-branches', !!title && /^(Git Branches|Local branch |Remote branch )/.test(text));
    const on = flag('popupsNearCursor') && widget.style.display !== 'none' && !!title && (POPUP.test(text) || usages) && !!anchor && Date.now() - anchor.t < (usages ? 15000 : 1500);
    toggle(widget, 'rm-popup', on);
    const compact = on && COMPACT.test(text);
    toggle(widget, 'rm-compact', compact || (on && usages));
    toggle(widget, 'rm-usages', usages);
    if (!on) return;
    anchor.t = Date.now();
    const w = Math.min(compact ? 380 : usages ? 700 : 600, window.innerWidth - 20);
    const h = widget.offsetHeight || 300;
    const left = Math.max(10, Math.min(anchor.x, window.innerWidth - w - 10));
    const top = anchor.bottom + 4 + h > window.innerHeight - 10 ? Math.max(10, anchor.top - h - 4) : anchor.bottom + 4;
    widget.style.setProperty('--rm-left', left + 'px');
    widget.style.setProperty('--rm-top', top + 'px');
    widget.style.setProperty('--rm-width', w + 'px');
  }

  function markMerge() {
    for (const ed of Array.from(document.querySelectorAll('.merge-editor'))) {
      const result = ed.querySelector('.code-view.result');
      const inputs = Array.from(ed.querySelectorAll('.code-view.input'));
      if (!result || inputs.length !== 2) continue;
      const rr = result.getBoundingClientRect();
      for (const v of inputs) {
        const r = v.getBoundingClientRect();
        toggle(v, 'rm-in-left', r.width > 0 && r.right <= rr.left + 2);
        toggle(v, 'rm-in-right', r.width > 0 && r.left >= rr.right - 2);
      }
    }
  }

  const HEAT = [[0x46, 0x4c, 0x43], [0x44, 0x43, 0x42], [0x41, 0x44, 0x4a], [0x48, 0x42, 0x48], [0x4c, 0x39, 0x3a]];

  function heatColor(st) {
    if (st.borderLeftStyle !== 'solid' || parseFloat(st.borderLeftWidth) < 1) return null;
    const m = /rgba?\(([^)]+)\)/.exec(st.borderLeftColor);
    if (!m) return null;
    const [r, g, b] = m[1].split(',').map((x) => parseFloat(x));
    if (g > 8 || b > 8) return null;
    const f = Math.max(0, Math.min(1, r / 255));
    const pos = f * (HEAT.length - 1);
    const k = Math.min(HEAT.length - 2, Math.floor(pos));
    const t = pos - k;
    const c = HEAT[k].map((v, n) => Math.round(v + (HEAT[k + 1][n] - v) * t));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  function markHeat() {
    const on = flag('blameColors');
    for (const el of Array.from(document.querySelectorAll('.monaco-editor .view-line span[class*="ced-"]'))) {
      if (!on) {
        if (el.dataset.rmHeat) { el.classList.remove('rm-heat-b', 'rm-heat-s'); delete el.dataset.rmHeat; }
        continue;
      }
      const key = Array.from(el.classList).filter((c) => !c.startsWith('rm-heat')).join(' ');
      if (el.dataset.rmHeat === key) continue;
      el.classList.remove('rm-heat-b', 'rm-heat-s');
      el.dataset.rmHeat = key;
      const before = heatColor(getComputedStyle(el, '::before'));
      const self = before ? null : heatColor(getComputedStyle(el));
      if (!before && !self) continue;
      el.style.setProperty('--rm-heat', before || self);
      el.classList.add(before ? 'rm-heat-b' : 'rm-heat-s');
    }
  }

  (function panelRow() {
    const ROW = 26;
    const orig = Math.min;
    const url = (performance.getEntriesByType('resource').map((e) => e.name).find((n) => /workbench\.desktop\.main\.js/.test(n))) || new URL('../../../workbench/workbench.desktop.main.js', location.href).href;
    fetch(url).then((r) => r.text()).then((src) => {
      const m = /var ([\w$]+)=class extends [\w$]+\{constructor\([^)]*\)\{super\("workbench\.parts\.panel"/.exec(src);
      if (!m) return;
      const needle = ` at ${m[1]}.layoutContents `;
      Math.min = function min(a, b) {
        if (b === 35 && arguments.length === 2) {
          if (!document.documentElement.classList.contains('rm-panel-row')) return orig(a, b);
          const st = new Error().stack;
          return orig(a, st && st.indexOf(needle) !== -1 ? 35 + ROW : 35);
        }
        return orig.apply(Math, arguments);
      };
      panelReady = true;
      schedule();
    }).catch(() => {});
  })();

  let FL = null;
  function readFlags() {
    const el = document.querySelector('[id$=".ideKit.flags"]');
    const m = el && /rmflags:(\S*)/.exec(el.textContent || '');
    return m ? new Set(m[1].split(',')) : null;
  }
  function flag(name) {
    return !FL || FL.has(name);
  }

  let panelReady = false;
  function markPanelRow() {
    const on = panelReady && flag('panelActionsRow');
    const root = document.documentElement;
    if (root.classList.contains('rm-panel-row') === on) return;
    root.classList.toggle('rm-panel-row', on);
    window.dispatchEvent(new Event('resize'));
  }

  function markCrumbs() {
    let changed = false;
    for (const g of Array.from(document.querySelectorAll('.editor-group-container'))) {
      const ctl = g.querySelector('.breadcrumbs-below-tabs .breadcrumbs-control');
      if (!ctl) continue;
      const label = g.querySelector('.tabs-container .tab.active .label-name');
      const name = label ? (label.textContent || '').trim() : '';
      const view = /\.(haml|slim|erb)$/.test(name) && flag('hideBreadcrumbsInViews');
      const ruby = /\.(rb|rake|ru|jbuilder|gemspec)$|^(Gemfile|Rakefile)$/.test(name) && flag('hideBreadcrumbsInRuby');
      const hide = view || ruby;
      if (hide && !ctl.classList.contains('hidden')) {
        ctl.classList.add('hidden');
        ctl.parentElement.style.display = 'none';
        g.dataset.rmCrumbs = '1';
        changed = true;
      } else if (!hide && g.dataset.rmCrumbs) {
        delete g.dataset.rmCrumbs;
        if (ctl.classList.contains('hidden')) {
          ctl.classList.remove('hidden');
          ctl.parentElement.style.display = '';
          changed = true;
        }
      }
    }
    if (changed) window.dispatchEvent(new Event('resize'));
  }

  let titleBranch = null;
  function placeBranch() {
    const orig = document.querySelector('.part.statusbar [id$="ideKit.branch"]');
    const left = document.querySelector('.part.titlebar .titlebar-left');
    const on = !!(FL && FL.has('branchesInTitleBar')) && !!orig && !!left;
    if (!on) {
      if (titleBranch) { titleBranch.remove(); titleBranch = null; }
      if (orig) orig.classList.remove('rm-branch-moved');
      return;
    }
    orig.classList.add('rm-branch-moved');
    if (!titleBranch || !titleBranch.isConnected || titleBranch.parentElement !== left) {
      if (titleBranch) titleBranch.remove();
      titleBranch = document.createElement('div');
      titleBranch.className = 'rm-title-branch';
      titleBranch.setAttribute('role', 'button');
      titleBranch.addEventListener('click', () => {
        const o = document.querySelector('.part.statusbar [id$="ideKit.branch"] .statusbar-item-label');
        if (o) o.click();
      });
      left.appendChild(titleBranch);
    }
    const label = orig.querySelector('.statusbar-item-label');
    const key = label ? label.textContent + '|' + Array.from(label.querySelectorAll('.codicon')).map((c) => c.className).join(' ') : '';
    if (titleBranch.dataset.rmKey !== key) {
      titleBranch.dataset.rmKey = key;
      const text = document.createElement('span');
      text.className = 'rm-tb-text';
      if (label) for (const n of Array.from(label.childNodes)) {
        const copy = n.nodeType === Node.TEXT_NODE ? document.createElement('span') : n.cloneNode(true);
        if (n.nodeType === Node.TEXT_NODE) { copy.className = 'rm-tb-name'; copy.textContent = n.textContent; }
        text.appendChild(copy);
      }
      const chevron = document.createElement('span');
      chevron.className = 'codicon codicon-chevron-down';
      titleBranch.replaceChildren(text, chevron);
    }
    const tip = orig.getAttribute('aria-label') || '';
    if (titleBranch.title !== tip) titleBranch.title = tip;
    const wb = document.querySelector('.monaco-workbench');
    const clear = wb && wb.classList.contains('mac') && !wb.classList.contains('fullscreen') ? 78 : 0;
    const margin = parseFloat(titleBranch.style.marginLeft) || 10;
    const base = titleBranch.getBoundingClientRect().left - margin;
    const want = Math.max(10, clear - base);
    if (Math.abs(want - margin) > 0.5) titleBranch.style.marginLeft = want + 'px';
    // A long branch ends before whatever is in the middle of the title bar.
    const middle = left.parentElement.querySelector('.titlebar-center');
    const next = middle && Array.from(middle.querySelectorAll('.window-title, .command-center .action-item')).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
    const start = next && next.length ? Math.min(...next.map((r) => r.left)) : 0;
    const room = start ? Math.max(60, Math.floor(start - base - want - 8)) + 'px' : '';
    if (titleBranch.style.maxWidth !== room) titleBranch.style.maxWidth = room;
  }

  function tick() {
    FL = readFlags();
    document.documentElement.classList.toggle('rm-hide-ruby-lens', flag('hideRubyCodeLens'));
    document.documentElement.classList.toggle('rm-sidebar-line', flag('sidebarSeparator'));
    document.documentElement.classList.toggle('rm-diff-ruler', flag('diffRuler'));
    document.documentElement.classList.toggle('rm-selection-over-diff', flag('selectionOverDiff'));
    try {
      const sb = document.querySelector('.monaco-workbench > .monaco-grid-view .part.sidebar') || document.querySelector('.part.sidebar');
      const ed = document.querySelector('.part.editor:not(.embedded-aux-bar-editor)');
      if (sb && ed) document.documentElement.dataset.rmSidebarSide = sb.getBoundingClientRect().left < ed.getBoundingClientRect().left ? 'left' : 'right';
    } catch (e) {}
    try { markPanelRow(); } catch (e) {}
    try { markCrumbs(); } catch (e) {}
    try { markHeat(); } catch (e) {}
    try { markMerge(); } catch (e) {}
    try { placeCrumbs(); } catch (e) {}
    try { markFind(); } catch (e) {}
    try { markPopup(); } catch (e) {}
    try { markRows(); } catch (e) {}
    try { placeBranch(); } catch (e) {}
  }

  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; tick(); });
  }
  const start = () => {
    if (!document.body) return setTimeout(start, 100);
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  start();
  setInterval(tick, 1000);

  function readTerms() {
    const el = document.querySelector('[id$=".ideKit.terms"]');
    const m = el && /rmterms:(\S+)/.exec(el.textContent || '');
    if (!m) return null;
    try { return JSON.parse(decodeURIComponent(m[1])); } catch (e) { return null; }
  }
  function clickItem(id) {
    const it = document.querySelector(`[id$=".ideKit.${id}"]`);
    const t = it && (it.querySelector('a') || it);
    if (t) t.click();
  }
  function markTerms() {
    const root = document.documentElement;
    const panel = document.querySelector('.part.panel');
    const actions = panel && panel.querySelector(':scope > .composite.title > .title-actions');
    const view = panel && panel.querySelector('.terminal-outer-container');
    const shown = !!(view && view.offsetParent);
    const data = readTerms();
    let bar = actions && actions.querySelector(':scope > .rm-term-tabs');
    const on = shown && data && actions && flag('terminalTabsOnTop') && root.classList.contains('rm-panel-row');
    root.classList.toggle('rm-term-tabs-on', !!on);
    if (!on) { if (bar) bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'rm-term-tabs';
      actions.insertBefore(bar, actions.firstChild);
    }
    const sig = JSON.stringify(data);
    if (bar.dataset.sig === sig) return;
    bar.dataset.sig = sig;
    bar.textContent = '';
    data.n.forEach((name, i) => {
      const tab = document.createElement('div');
      tab.className = 'rm-term-tab' + (i === data.a ? ' active' : '');
      tab.title = name;
      const label = document.createElement('span');
      label.className = 'rm-term-name';
      label.textContent = name;
      const x = document.createElement('span');
      x.className = 'codicon codicon-close rm-term-x';
      x.title = 'Close';
      x.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
      x.addEventListener('click', (e) => { e.stopPropagation(); clickItem('termKill' + i); });
      tab.addEventListener('mousedown', (e) => e.preventDefault());
      tab.addEventListener('click', () => clickItem('termShow' + i));
      tab.appendChild(label);
      tab.appendChild(x);
      bar.appendChild(tab);
    });
  }
  setInterval(() => { try { markTerms(); } catch (e) {} }, 300);

  function markUsage() {
    const it = document.querySelector('[id^="lnewskyl.claude-usage"][id$=".claudeUsage"]');
    if (!it) return;
    const label = it.getAttribute('aria-label') || '';
    const m = /5h (-?\d+)%, 7d (-?\d+)%/.exec(label);
    const mode = (/display (\w+)/.exec(label) || [])[1] || 'percentageBar';
    let bars = it.querySelector(':scope > .rm-usage-bars');
    const a = it.querySelector('a.statusbar-item-label');
    let pie = a && a.querySelector('.rm-usage-pie');
    const on = m && flag('claudeUsageBars');
    it.classList.toggle('rm-usage', !!(on && mode === 'percentageBar'));
    it.classList.toggle('rm-usage-cake', !!(on && mode === 'cakeDiagram'));
    if (!on || mode !== 'percentageBar') { if (bars) bars.remove(); bars = null; }
    if (!on || mode !== 'cakeDiagram') { if (pie) pie.remove(); pie = null; }
    if (!on) return;
    const five = Math.max(0, Number(m[1])), week = Math.max(0, Number(m[2]));
    const color = five >= 90 ? '#cc342d' : five >= 75 ? '#c9822b' : '#3a8f3a';
    if (mode === 'cakeDiagram' && a) {
      if (!pie) {
        pie = document.createElement('span');
        pie.className = 'rm-usage-pie';
        a.appendChild(pie);
      }
      pie.style.background = `conic-gradient(${color} 0 ${five}%, #545454 ${five}% 100%)`;
      pie.title = `${five}%`;
      return;
    }
    if (mode !== 'percentageBar') return;
    if (!bars) {
      bars = document.createElement('div');
      bars.className = 'rm-usage-bars';
      for (const k of ['five', 'week']) {
        const b = document.createElement('div');
        b.className = 'rm-usage-bar ' + k;
        b.appendChild(document.createElement('div'));
        bars.appendChild(b);
      }
      it.appendChild(bars);
    }
    const [fb, wb] = bars.children;
    fb.firstChild.style.width = five + '%';
    wb.firstChild.style.width = week + '%';
    for (const [bar, used] of [[fb, five], [wb, week]]) {
      bar.classList.toggle('warn', used >= 75 && used < 90);
      bar.classList.toggle('crit', used >= 90);
    }
  }
  setInterval(() => { try { markUsage(); } catch (e) {} }, 1000);

  const sendKey = (o) => {
    const ev = new KeyboardEvent('keydown', { key: o.key, code: o.code, metaKey: !!o.meta, shiftKey: !!o.shift, altKey: !!o.alt, ctrlKey: !!o.ctrl, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'keyCode', { get: () => o.keyCode });
    Object.defineProperty(ev, 'which', { get: () => o.keyCode });
    (document.activeElement || document.body).dispatchEvent(ev);
  };
  window.addEventListener('dblclick', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.classList && t.classList.contains('tabs-container')) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    const tab = t.closest('.tabs-container .tab');
    if (!tab || t.closest('.tab-actions')) return;
    setTimeout(() => sendKey({ key: 'F12', code: 'F12', keyCode: 123, meta: true, shift: true }), 0);
  }, true);

  const relIconAt = (x, y) => {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el.classList && el.classList.contains('cgmr') && /rmrelated-/.test(getComputedStyle(el).backgroundImage)) return el;
    }
    return null;
  };
  window.addEventListener('mousemove', (e) => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('.monaco-editor .margin')) return;
    const g = relIconAt(e.clientX, e.clientY);
    if (g) g.style.cursor = 'pointer';
  }, true);
  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted || e.button !== 0 || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const t = e.target;
    if (!t || !t.closest || !t.closest('.monaco-editor .margin')) return;
    const g = relIconAt(e.clientX, e.clientY);
    if (!g) return;
    const ed = g.closest('.monaco-editor');
    const gr = g.getBoundingClientRect();
    const cy = gr.top + gr.height / 2;
    const ln = [...ed.querySelectorAll('.margin-view-overlays .line-numbers')].find((n) => { const r = n.getBoundingClientRect(); return r.top <= cy && cy < r.bottom; });
    if (!ln) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const r = ln.getBoundingClientRect();
    ln.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window, detail: 1, button: 0, buttons: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
    setTimeout(() => sendKey({ key: 'F19', code: 'F19', keyCode: 130, meta: true, shift: true, alt: true, ctrl: true }), 0);
  }, true);

  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted || e.button !== 0 || !e.metaKey || e.altKey || e.shiftKey || e.ctrlKey) return;
    const t = e.target;
    if (!t || !t.closest || !t.closest('.monaco-editor .view-lines')) return;
    setTimeout(() => sendKey({ key: 'F18', code: 'F18', keyCode: 129, meta: true, shift: true, alt: true, ctrl: true }), 0);
  }, true);

  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted || !flag('closeChangePeekOnClickOutside')) return;
    const t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('.dirty-diff-glyph, .context-view, .monaco-menu-container, .quick-input-widget, .monaco-dialog-box')) return;
    for (const w of document.querySelectorAll('.zone-widget.dirty-diff')) {
      if (w.contains(t)) continue;
      const close = w.querySelector('.peekview-actions .codicon-close');
      if (close) setTimeout(() => close.click(), 0);
    }
  }, true);

  let press = null;
  let confirm = false;
  const lastDown = { index: null, t: 0 };
  const findRow = (e) => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('.quick-input-widget.rm-find .quick-input-list, .quick-input-widget.rm-usages .quick-input-list')) return null;
    return t.closest('.monaco-list-row');
  };
  const acceptActive = () => {
    const input = document.querySelector('.quick-input-widget.rm-find .quick-input-box input, .quick-input-widget.rm-usages .quick-input-box input');
    if (!input) return;
    const ev = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true });
    if (ev.keyCode !== 13) Object.defineProperty(ev, 'keyCode', { get: () => 13 });
    input.dispatchEvent(ev);
  };
  window.addEventListener('pointerdown', (e) => {
    const row = e.button === 0 ? findRow(e) : null;
    press = null;
    confirm = false;
    if (!row) return;
    const index = row.getAttribute('data-index');
    const now = Date.now();
    confirm = lastDown.index === index && now - lastDown.t < 5000 && row.classList.contains('focused');
    lastDown.index = index;
    lastDown.t = confirm ? 0 : now;
    if (confirm || row.classList.contains('focused')) {
      press = row;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
  for (const type of ['mousedown', 'pointerup', 'mouseup', 'click', 'dblclick']) {
    window.addEventListener(type, (e) => {
      if (!press || findRow(e) !== press) return;
      e.stopPropagation();
      e.preventDefault();
      if (type !== 'click') return;
      const open = confirm;
      confirm = false;
      if (open) acceptActive();
    }, true);
  }
})();
