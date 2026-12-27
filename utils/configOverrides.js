// Settings changed with /config edit. Saved in config_overrides.json, so they
// survive restarts and a git pull never overwrites them.
const createStore = require('./jsonStore');

const store = createStore('config_overrides.json', {});

const get = (key, fallback) => {
  const value = store.get(key);
  return value === undefined || value === null ? fallback : value;
};

const set = (key, value) => store.set(key, value);

module.exports = { get, set };
