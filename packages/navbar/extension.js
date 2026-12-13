function activate(context) {
  require('./crumbs').activate(context);
}

module.exports = { activate, deactivate() {} };
