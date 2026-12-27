const cfg = require('./voidscoveConfig');
const vcWork = require('./vcWork');
const { getSticky, setSticky, updateLastMessageId, buildStickyPayload } = require('./stickyManager');

// Keeps the "Jobs and casino" help message stuck to the bottom of the jobs channel.
// The normal sticky system reposts it whenever someone talks.
async function ensureSticky(client, force = false) {
  const content = vcWork.stickyText();
  const existing = getSticky(cfg.JOBS_CHANNEL_ID);

  if (existing && existing.content === content && !force) return { ok: true, changed: false };

  const channel = await client.channels.fetch(cfg.JOBS_CHANNEL_ID).catch(() => null);
  if (!channel?.send) return { ok: false, msg: `I cannot see <#${cfg.JOBS_CHANNEL_ID}>.` };

  if (existing?.lastMessageId) await channel.messages.delete(existing.lastMessageId).catch(() => {});

  setSticky(cfg.JOBS_CHANNEL_ID, content);
  const sent = await channel.send(buildStickyPayload(content)).catch(() => null);
  if (!sent) return { ok: false, msg: `I could not post in <#${cfg.JOBS_CHANNEL_ID}>.` };

  updateLastMessageId(cfg.JOBS_CHANNEL_ID, sent.id);
  return { ok: true, changed: true };
}

module.exports = { ensureSticky };
