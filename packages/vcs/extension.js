function activate(context) {
  require('./branches').activate(context);
  require('./shelf').activate(context);
  require('./changes').activate(context);
  require('./conflicts').activate(context);
  require('./testcolors').activate(context);
  require('./update').activate(context);
}

module.exports = { activate, deactivate() {} };
