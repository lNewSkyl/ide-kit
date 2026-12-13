function activate(context) {
  require('./previewtabs').activate(context);
  require('./findinfiles').activate(context);
  require('./gotofile').activate(context);
}

module.exports = { activate, deactivate() {} };
