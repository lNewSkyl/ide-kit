function activate(context) {
  require('./i18n').activate(context);
}

module.exports = { activate, deactivate() {} };
