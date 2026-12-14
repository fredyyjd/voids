// Server blacklist. Saved to blacklist.json.
//
// Discord never shows a bot anyone's IP address, so this can't match an IP or
// catch a brand new account by itself. It remembers the account ID, bans it,
// and bans it again the moment it tries to join back.
const createStore = require('./jsonStore');

const store = createStore('blacklist.json', { users: {} });

// The same person who can run v!con.
const DEV_ID = '1480382650551111844';

function canUse(userId, guild) {
  return userId === DEV_ID || userId === guild?.ownerId;
}

function isBlacklisted(userId) {
  return Boolean((store.get('users') || {})[userId]);
}

function add(userId, by, reason) {
  const users = store.get('users') || {};
  users[userId] = { by, reason: reason || null, ts: Date.now() };
  store.set('users', users);
}

function remove(userId) {
  const users = store.get('users') || {};
  const had = Boolean(users[userId]);
  delete users[userId];
  store.set('users', users);
  return had;
}

function get(userId) {
  return (store.get('users') || {})[userId] || null;
}

module.exports = { DEV_ID, canUse, isBlacklisted, add, remove, get };
