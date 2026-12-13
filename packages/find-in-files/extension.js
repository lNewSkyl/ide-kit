function activate(context) {
  require('./previewtabs').activate(context);
  require('./findinfiles').activate(context);
}

module.exports = { activate, deactivate() {} };
