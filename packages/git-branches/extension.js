function activate(context) {
  require('./branches').activate(context);
  require('./update').activate(context);
  return { pushCurrent: require('./branches').pushCurrent, updateStatus: require('./branches').updateStatus };
}

module.exports = { activate, deactivate() {} };
