function activate(context) {
  require('./uipatch').activate(context);
  require('./trim').activate(context);
}

module.exports = { activate, deactivate() {} };
