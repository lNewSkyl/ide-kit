function activate(context) {
  require('./uipatch').activate(context);
}

module.exports = { activate, deactivate() {} };
