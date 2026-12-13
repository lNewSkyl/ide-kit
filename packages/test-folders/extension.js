function activate(context) {
  require('./testcolors').activate(context);
}

module.exports = { activate, deactivate() {} };
