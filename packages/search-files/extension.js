function activate(context) {
  require('./previewtabs').activate(context);
  require('./gotofile').activate(context);
}

module.exports = { activate, deactivate() {} };
