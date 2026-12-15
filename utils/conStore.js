// Persistent store for v!con — restart count + first-add timestamp
const createStore = require('./jsonStore');

const store = createStore('con.json', {
  restarts: 0,
  firstAddedAt: null,
});

function incrementRestarts() {
  const val = store.get('restarts') || 0;
  store.set('restarts', val + 1);
  return val + 1;
}

function getRestarts() {
  return store.get('restarts') || 0;
}

// Stamps the first time the bot ever goes ready. Never overwrites.
function ensureFirstAdded() {
  if (!store.get('firstAddedAt')) {
    store.set('firstAddedAt', new Date().toISOString());
  }
}

function getFirstAdded() {
  return store.get('firstAddedAt');
}

module.exports = { incrementRestarts, getRestarts, ensureFirstAdded, getFirstAdded };
