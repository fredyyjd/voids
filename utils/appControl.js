// Application control: closed applications, application blacklist and history.
// Saved in app_control.json so it survives restarts and git pulls.
const createStore = require('./jsonStore');

const store = createStore('app_control.json', {
  closed: {}, // appId -> true
  blacklist: {}, // userId -> { by, ts }
  history: [], // { userId, appId, label, status: pending | accepted | denied, ts, decidedAt, by, reason }
  panels: [], // application panel messages, so /app close and /app open can refresh them
});

const MAX_HISTORY = 5000;

/* ---------- closed applications ---------- */

function isClosed(appId) {
  return Boolean((store.get('closed') || {})[String(appId)]);
}

function setClosed(appId, closed) {
  const map = store.get('closed') || {};
  if (closed) map[String(appId)] = true;
  else delete map[String(appId)];
  store.set('closed', map);
}

/* ---------- application blacklist ---------- */

function isBlacklisted(userId) {
  return Boolean((store.get('blacklist') || {})[userId]);
}

function blacklistAdd(userId, by) {
  const map = store.get('blacklist') || {};
  map[userId] = { by, ts: Date.now() };
  store.set('blacklist', map);
}

function blacklistRemove(userId) {
  const map = store.get('blacklist') || {};
  const had = Boolean(map[userId]);
  delete map[userId];
  store.set('blacklist', map);
  return had;
}

/* ---------- history ---------- */

function save(history) {
  store.set('history', history.slice(-MAX_HISTORY));
}

function addPending(userId, appId, label) {
  const history = store.get('history') || [];
  history.push({ userId, appId: String(appId), label: label || 'Application', status: 'pending', ts: Date.now() });
  save(history);
}

// The application could not be submitted, so it never counted.
function removePending(userId, appId) {
  const history = store.get('history') || [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const e = history[i];
    if (e.userId === userId && e.appId === String(appId) && e.status === 'pending') {
      history.splice(i, 1);
      break;
    }
  }
  save(history);
}

// Accepted or denied. Website applications were never marked pending, so they get added here.
function decide(userId, appId, status, by, reason, label) {
  const history = store.get('history') || [];
  let entry = null;

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const e = history[i];
    if (e.userId === userId && e.appId === String(appId) && e.status === 'pending') {
      entry = e;
      break;
    }
  }

  if (!entry) {
    entry = { userId, appId: String(appId), label: label || 'Application', ts: Date.now() };
    history.push(entry);
  }

  entry.status = status;
  entry.decidedAt = Date.now();
  entry.by = by;
  if (reason) entry.reason = String(reason).slice(0, 300);
  save(history);
}

function historyFor(userId) {
  return (store.get('history') || []).filter((e) => e.userId === userId).sort((a, b) => b.ts - a.ts);
}

/* ---------- panels ---------- */

function addPanel(channelId, messageId) {
  const panels = store.get('panels') || [];
  if (panels.some((p) => p.messageId === messageId)) return;
  panels.push({ channelId, messageId });
  store.set('panels', panels.slice(-20));
}

function removePanel(messageId) {
  store.set('panels', (store.get('panels') || []).filter((p) => p.messageId !== messageId));
}

function panels() {
  return store.get('panels') || [];
}

module.exports = {
  isClosed,
  setClosed,
  isBlacklisted,
  blacklistAdd,
  blacklistRemove,
  addPending,
  removePending,
  decide,
  historyFor,
  addPanel,
  removePanel,
  panels,
};
