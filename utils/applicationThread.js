const { ChannelType } = require('discord.js');
const createStore = require('./jsonStore');
const config = require('../config.json');
const threads = require('./ticketThreads');

const REVIEW_NAME = '🧑‍💻|applications';
const store = createStore('application_threads.json', {});

const parentId = () =>
  [config.applicationLogChannelId, config.websiteApplicationChannelId].find((id) => threads.isSet(id)) || null;

const parentChannel = async (client) => {
  const id = parentId();
  if (!id) return null;
  return client.channels.fetch(id).catch(() => null);
};

const reviewThread = async (client) => {
  const parent = await parentChannel(client);
  if (!parent) return null;

  if (parent.isThread()) return parent;

  const saved = store.get('review');
  if (saved) {
    const existing = await client.channels.fetch(saved).catch(() => null);
    if (existing && existing.parentId === parent.id) {
      if (existing.archived) await existing.setArchived(false).catch(() => {});
      return existing;
    }
  }

  let created = null;

  if (parent.type === ChannelType.GuildForum) {
    created = await parent.threads
      .create({
        name: REVIEW_NAME,
        message: { content: 'Every application is posted in this thread.' },
        autoArchiveDuration: 10080,
      })
      .catch((err) => {
        console.error('[APPLICATION] could not create the applications post:', err);
        return null;
      });
  } else if (parent.type === ChannelType.GuildText) {
    created = await threads
      .startThread(parent, { name: REVIEW_NAME, reason: 'Applications thread' })
      .catch((err) => {
        console.error('[APPLICATION] could not create the applications thread:', err);
        return null;
      });

    if (created) await created.send({ content: 'Every application is posted in this thread.' }).catch(() => {});
  }

  if (created) {
    store.set('review', created.id);
    if (created.guild && created.type === ChannelType.PrivateThread) await threads.addStaff(created, created.guild, [], { only: threads.appStaffRoles() });
  }
  return created;
};

const ticketThread = async (client, name, reason) => {
  const parent = await parentChannel(client);
  if (!parent || parent.isThread()) return null;

  if (parent.type === ChannelType.GuildForum) {
    return parent.threads.create({
      name: name.slice(0, 100),
      message: { content: 'Application ticket' },
      autoArchiveDuration: 10080,
      reason,
    });
  }

  return threads.startThread(parent, { name, reason });
};

module.exports = { REVIEW_NAME, parentId, parentChannel, reviewThread, ticketThread };
