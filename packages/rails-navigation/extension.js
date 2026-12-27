function activate(context) {
  require('./previewtabs').activate(context);
  require('./rubytests').activate(context);
  require('./related').activate(context);
  require('./rspec').activate(context);
  require('./railscalls').activate(context);
  require('./usages').activate(context);
  require('./navigate').activate(context);
}

module.exports = { activate, deactivate() {} };
