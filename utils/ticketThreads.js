const { ChannelType } = require('discord.js');
const createStore = require('./jsonStore');
const config = require('../config.json');

const store = createStore('ticket_threads.json', {});

const TICKET_COLOR = 0x1f5c3a;
const CLAIM_CATEGORIES = ['support', 'spawner_sell', 'spawner_buy'];

const isSet = (id) => typeof id === 'string' && /^\d{15,25}$/.test(id);

const channelFor = (categoryId) => {
  const id = (config.ticketThreadChannels || {})[categoryId];
  return isSet(id) ? id : null;
};

const record = (threadId, data) => store.set(threadId, { ...data, open: true, at: Date.now() });

const get = (threadId) => store.get(threadId) || null;

const update = (threadId, patch) => {
  const current = get(threadId);
  if (current) store.set(threadId, { ...current, ...patch });
};

const markClosed = (threadId) => update(threadId, { open: false });

const openCountFor = (guild, userId) => {
  const all = store.all();
  return Object.entries(all).filter(([threadId, entry]) => {
    if (!entry || !entry.open || entry.userId !== userId || entry.guildId !== guild.id) return false;
    const thread = guild.channels.cache.get(threadId);
    return Boolean(thread) && !thread.archived;
  }).length;
};

const metaOf = (channel) => {
  if (!channel || !channel.isThread || !channel.isThread()) return null;
  const entry = get(channel.id);
  if (!entry || !entry.open) return null;
  return {
    userId: entry.userId,
    categoryId: entry.categoryId,
    isCustom: false,
    isThread: true,
    claimedBy: entry.claimedBy || null,
  };
};

const startThread = async (parent, { name, reason }) => {
  if (!parent || parent.type !== ChannelType.GuildText) return null;
  return parent.threads.create({
    name: name.slice(0, 100),
    type: ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: 10080,
    reason,
  });
};

const closeThread = async (thread, reason) => {
  await thread.setLocked(true, reason).catch(() => {});
  await thread.setArchived(true, reason).catch(() => {});
};

const allThreadChannelIds = () =>
  Object.values(config.ticketThreadChannels || {}).filter(isSet);

module.exports = {
  TICKET_COLOR,
  CLAIM_CATEGORIES,
  isSet,
  channelFor,
  record,
  get,
  update,
  markClosed,
  openCountFor,
  metaOf,
  startThread,
  closeThread,
  allThreadChannelIds,
};
