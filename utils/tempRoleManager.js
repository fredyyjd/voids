const createStore = require('./jsonStore');

const store = createStore('temp_roles.json', {});
const MAX_DELAY = 2147483647;
const timers = new Map();

const keyOf = (guildId, userId, roleId) => `${guildId}:${userId}:${roleId}`;

async function expire(client, key) {
  timers.delete(key);
  const entry = store.get(key);
  if (!entry || entry.expiresAt > Date.now() + 1000) return;

  try {
    const guild = await client.guilds.fetch(entry.guildId).catch(() => null);
    const member = guild ? await guild.members.fetch(entry.userId).catch(() => null) : null;
    if (member && member.roles.cache.has(entry.roleId)) {
      await member.roles.remove(entry.roleId, 'Temporary role expired');
    }
  } catch (err) {
    console.error('[temp role] could not remove the role:', err.message);
    return;
  }

  store.delete(key);
}

function arm(client, key) {
  clearTimeout(timers.get(key));
  const entry = store.get(key);
  if (!entry) return;

  const left = entry.expiresAt - Date.now();
  if (left > MAX_DELAY) {
    timers.set(key, setTimeout(() => arm(client, key), MAX_DELAY));
    return;
  }

  timers.set(key, setTimeout(() => expire(client, key), Math.max(left, 0)));
}

function add(client, guildId, userId, roleId, expiresAt) {
  const key = keyOf(guildId, userId, roleId);
  store.set(key, { guildId, userId, roleId, expiresAt });
  arm(client, key);
}

function has(guildId, userId, roleId) {
  return Boolean(store.get(keyOf(guildId, userId, roleId)));
}

function remove(guildId, userId, roleId) {
  const key = keyOf(guildId, userId, roleId);
  clearTimeout(timers.get(key));
  timers.delete(key);
  store.delete(key);
}

function rearm(client) {
  for (const key of Object.keys(store.all())) arm(client, key);
}

module.exports = { add, has, remove, rearm };
