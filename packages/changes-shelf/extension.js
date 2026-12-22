function activate(context) {
  require('./shelf').activate(context);
  require('./changes').activate(context);
  require('./conflicts').activate(context);
  require('./mergeview').activate(context);
  require('./trim').activate(context);
  require('./changebars').activate(context);
  return { conflicts: require('./conflicts') };
}

module.exports = { activate, deactivate() {} };
