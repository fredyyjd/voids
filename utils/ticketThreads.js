const { ChannelType, MessageFlags, PermissionFlagsBits: P } = require('discord.js');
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

/* ---------- ticket channel permissions ----------
   @everyone can't type in the channel or make threads, staff roles can type in
   threads, and the bot gets what it needs to open them. Only edits what differs. */

const lockedParents = new Set();

const applyPerms = async (parent, targetId, perms) => {
  const current = parent.permissionOverwrites.cache.get(targetId);
  const ok = Object.entries(perms).every(([flag, value]) => {
    if (value === null) return !current || (!current.allow.has(P[flag]) && !current.deny.has(P[flag]));
    return current && (value ? current.allow.has(P[flag]) : current.deny.has(P[flag]));
  });
  if (ok) return;
  await parent.permissionOverwrites.edit(targetId, perms, { reason: 'Ticket channel permissions' });
};

const rolesForChannel = (channelId) => {
  const extra = [];
  for (const [categoryId, id] of Object.entries(config.ticketThreadChannels || {})) {
    if (id !== channelId) continue;
    const category = (config.categories || []).find((c) => c.id === categoryId);
    extra.push(...(category?.roleIds || []), ...(category?.pingRoleIds || []));
  }
  return staffRoles(extra);
};

const lockParent = async (parent) => {
  const isForum = parent && parent.type === ChannelType.GuildForum;
  if (!parent || (parent.type !== ChannelType.GuildText && !isForum)) return false;

  const botId = parent.client.user.id;

  // Forum (applications): only give staff access, leave everyone else as it is.
  if (!isForum) await applyPerms(parent, botId, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    SendMessagesInThreads: true,
    CreatePrivateThreads: true,
    ManageThreads: true,
    EmbedLinks: true,
    AttachFiles: true,
    MentionEveryone: true,
  });

  if (!isForum) await applyPerms(parent, parent.guild.roles.everyone.id, {
    SendMessages: false,
    CreatePublicThreads: false,
    CreatePrivateThreads: false,
    SendMessagesInThreads: true,
  });

  for (const roleId of rolesForChannel(parent.id)) {
    if (!parent.guild.roles.cache.has(roleId)) continue;
    await applyPerms(parent, roleId, {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessagesInThreads: true,
      EmbedLinks: true,
      AttachFiles: true,
    }).catch((err) => console.error(`[ticket perms] role ${roleId} in ${parent.id}:`, err.message));
  }

  return true;
};

// The applications channel: only Assistant Manager (and anyone with Administrator,
// who always sees everything) can see it and type in its threads / posts.
const lockApplications = async (parent) => {
  if (!parent || (parent.type !== ChannelType.GuildText && parent.type !== ChannelType.GuildForum)) return false;

  await applyPerms(parent, parent.client.user.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    SendMessagesInThreads: true,
    CreatePublicThreads: true,
    CreatePrivateThreads: true,
    ManageThreads: true,
    EmbedLinks: true,
    AttachFiles: true,
    MentionEveryone: true,
  });

  await applyPerms(parent, parent.guild.roles.everyone.id, { ViewChannel: false });

  for (const roleId of appStaffRoles()) {
    if (!parent.guild.roles.cache.has(roleId)) continue;
    await applyPerms(parent, roleId, {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessagesInThreads: true,
      EmbedLinks: true,
      AttachFiles: true,
    }).catch((err) => console.error(`[ticket perms] role ${roleId} in ${parent.id}:`, err.message));
  }

  // Every other staff role: take back what an earlier version gave them.
  for (const roleId of staffRoles()) {
    if (appStaffRoles().includes(roleId) || !parent.guild.roles.cache.has(roleId)) continue;
    await applyPerms(parent, roleId, {
      ViewChannel: false,
      ReadMessageHistory: null,
      SendMessagesInThreads: null,
      EmbedLinks: null,
      AttachFiles: null,
    }).catch((err) => console.error(`[ticket perms] role ${roleId} in ${parent.id}:`, err.message));
  }

  return true;
};

const lockAll = async (client) => {
  const ids = [
    ...new Set([...allThreadChannelIds(), config.giveawayHostedChannelId, config.applicationLogChannelId].filter(isSet)),
  ];

  for (const id of ids) {
    const parent = await client.channels.fetch(id).catch(() => null);
    if (!parent) {
      console.warn(`[ticket perms] could not find channel ${id}`);
      continue;
    }

    await (id === config.applicationLogChannelId ? lockApplications(parent) : lockParent(parent))
      .then(() => lockedParents.add(id))
      .catch((err) => console.error(`[ticket perms] could not update ${id}:`, err.message));
  }
};

const startThread = async (parent, { name, reason }) => {
  if (!parent || parent.type !== ChannelType.GuildText) return null;

  if (!lockedParents.has(parent.id) && allThreadChannelIds().includes(parent.id)) {
    await lockParent(parent)
      .then(() => lockedParents.add(parent.id))
      .catch((err) => console.error(`[ticket perms] could not update ${parent.id}:`, err.message));
  }

  return parent.threads.create({
    name: name.slice(0, 100),
    type: ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: 10080,
    reason,
  });
};

const letApplicantIn = async (thread, userId) => {
  const parent = thread.parent;

  if (parent && parent.type === ChannelType.GuildText) {
    await parent.permissionOverwrites
      .edit(
        userId,
        {
          ViewChannel: true,
          ReadMessageHistory: true,
          SendMessages: false,
          SendMessagesInThreads: true,
          CreatePublicThreads: false,
          CreatePrivateThreads: false,
        },
        { reason: 'Application ticket' }
      )
      .catch((err) => console.error('[APPLICATION] could not give the applicant access:', err.message));
  }

  await thread.members
    .add(userId)
    .catch((err) => console.error('[APPLICATION] could not add the applicant:', err.message));
};

const closeThread = async (thread, reason) => {
  await thread.setLocked(true, reason).catch(() => {});
  await thread.setArchived(true, reason).catch(() => {});

  const entry = get(thread.id);
  const isApplication = entry && String(entry.categoryId || '').startsWith('application_');
  if (!isApplication || !entry.userId || !thread.parent) return;

  const stillOpen = Object.entries(store.all()).some(
    ([id, other]) =>
      id !== thread.id &&
      other &&
      other.open &&
      other.userId === entry.userId &&
      String(other.categoryId || '').startsWith('application_')
  );
  if (stillOpen) return;

  await thread.parent.permissionOverwrites.delete(entry.userId, reason).catch(() => {});
};

const HIGH_STAFF_ROLE_ID = '1546692052031377568';
const EXTRA_MOD_ROLE_ID = '1526936584253997146';
const ASSISTANT_MANAGER_ROLE_ID = '1545714291913527357';

const staffRoles = (extra = []) =>
  [
    ...new Set(
      [
        ...(config.ticketRoleIds || []),
        ...(config.applicationTicketRoleIds || []),
        ...(config.supportRoleIds || []),
        ...(config.adminRoleIds || []),
        ...(config.modRoleIds || []),
        HIGH_STAFF_ROLE_ID,
        EXTRA_MOD_ROLE_ID,
        ASSISTANT_MANAGER_ROLE_ID,
        ...extra,
      ].filter(isSet)
    ),
  ];

const appStaffRoles = () => [ASSISTANT_MANAGER_ROLE_ID].filter(isSet);

const isThreadStaff = (member, extra = []) => {
  if (!member) return false;
  if (member.permissions?.has('Administrator')) return true;
  const roles = staffRoles(extra);
  return roles.some((id) => member.roles?.cache?.has(id));
};

// Adds every staff ROLE to a private thread with one silent role mention
// (no per member "added" spam, no notification). Resolves once it is done,
// so the caller can send its embed afterwards.
const addStaff = async (thread, guild, extra = [], { only = null } = {}) => {
  const roleIds = only ? only.filter(isSet) : staffRoles(extra);
  if (!roleIds.length) return;

  const mention = await thread
    .send({
      content: roleIds.map((id) => `<@&${id}>`).join(' ').slice(0, 2000),
      flags: MessageFlags.SuppressNotifications,
      allowedMentions: { roles: roleIds },
    })
    .catch(() => null);

  if (!mention) return;

  await new Promise((resolve) => setTimeout(resolve, 1500));
  await mention.delete().catch(() => {});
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
  lockParent,
  lockApplications,
  appStaffRoles,
  lockAll,
  closeThread,
  letApplicantIn,
  allThreadChannelIds,
  staffRoles,
  isThreadStaff,
  addStaff,
};
