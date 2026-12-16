const fs = require('fs');
const path = require('path');
const { disconnect } = require('./statusline');

const exts = path.dirname(__dirname);
const others = (() => {
  try {
    const obsolete = JSON.parse(fs.readFileSync(path.join(exts, '.obsolete'), 'utf8'));
    return fs.readdirSync(exts).filter((d) => d.startsWith('ide-kit.claude-usage-') && !obsolete[d] && d !== path.basename(__dirname));
  } catch (e) {
    return [];
  }
})();
if (!others.length) {
  try { disconnect(); } catch (e) {}
}
