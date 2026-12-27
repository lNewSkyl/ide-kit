const fs = require('fs');
const path = require('path');

/**
 * The editor runs the uninstall script only at a full restart, and until then keeps the patch without the extension. So it
 * is also taken out right when the extension stops for good. An update or a closed window leaves it alone.
 */
function deactivate() {
  try {
    const obsolete = JSON.parse(fs.readFileSync(path.join(path.dirname(__dirname), '.obsolete'), 'utf8'));
    if (obsolete[path.basename(__dirname)]) require('./uninstall');
  } catch { /* No such list: nothing has been uninstalled. */ }
}

function activate(context) {
  require('./uipatch').activate(context);
}

module.exports = { activate, deactivate };
