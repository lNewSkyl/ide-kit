function activate(context) {
  require('./i18n').activate(context);
  return { usagesAt: (document, position) => require('./keyusages').usagesAt(document, position) };
}

module.exports = { activate, deactivate() {} };
