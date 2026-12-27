const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  AuditLogEvent,
  MessageFlags,
} = require('discord.js');
const createStore = require('../utils/jsonStore');
const { hasMaxPerms, isMod, isSupport } = require('../utils/permissions');
const { isStaffMember } = require('../utils/staffPoints');
const { COLOR } = require('../utils/theme');

const DAY = 24 * 60 * 60 * 1000;
const PER_PAGE = 5;
const CACHE_LIMIT = 30000;
const SAVE_LIMIT = 1000;

const store = createStore('snipes.json', { list: [] });
const seen = new Map();
const auditCounts = new Map();
const views = new Map();
const pendingClearAll = new Map();

const canSnipe = (member) => Boolean(member) && (isStaffMember(member) || isMod(member) || isSupport(member));

const load = () => {
  const cutoff = Date.now() - DAY;
  return (store.get('list') || []).filter((entry) => entry.deletedAt >= cutoff);
};

const save = (list) => store.set('list', list.slice(0, SAVE_LIMIT));

const remember = (message) => {
  if (!message.guild || message.author?.bot) return;

  seen.set(message.id, {
    authorId: message.author.id,
    authorTag: message.author.tag,
    content: message.content || '',
    attachments: [...message.attachments.values()].map((a) => a.url),
    channelId: message.channelId,
    guildId: message.guildId,
    createdAt: message.createdTimestamp,
  });

  if (seen.size > CACHE_LIMIT) {
    const cutoff = Date.now() - DAY;
    for (const [id, entry] of seen) {
      if (entry.createdAt < cutoff || seen.size > CACHE_LIMIT) seen.delete(id);
      if (seen.size <= CACHE_LIMIT * 0.8) break;
    }
  }
};

const findDeleter = async (guild, authorId, channelId, bulk = false) => {
  try {
    const logs = await guild.fetchAuditLogs({
      type: bulk ? AuditLogEvent.MessageBulkDelete : AuditLogEvent.MessageDelete,
      limit: 6,
    });

    for (const entry of logs.entries.values()) {
      if (Date.now() - entry.createdTimestamp > 15000) continue;

      if (bulk) {
        if (entry.target?.id === channelId) return entry.executor?.id || null;
        continue;
      }

      if (entry.target?.id !== authorId || entry.extra?.channel?.id !== channelId) continue;

      const previous = auditCounts.get(entry.id) || 0;
      const count = entry.extra?.count || 1;

      if (count > previous || Date.now() - entry.createdTimestamp < 5000) {
        auditCounts.set(entry.id, count);
        return entry.executor?.id || null;
      }
    }
  } catch {
    return null;
  }

  return null;
};

const recordDelete = async (message, bulk = false) => {
  const guild = message.guild || message.client.guilds.cache.get(message.guildId);
  if (!guild) return;

  const cached = seen.get(message.id);
  seen.delete(message.id);

  const authorId = message.author?.id || cached?.authorId;
  if (!authorId || message.author?.bot) return;

  const content = message.content || cached?.content || '';
  const attachments = message.attachments?.size
    ? [...message.attachments.values()].map((a) => a.url)
    : cached?.attachments || [];

  if (!content && !attachments.length) return;

  const channelId = message.channelId || cached?.channelId;
  const deleterId = await findDeleter(guild, authorId, channelId, bulk);

  const list = load();
  list.unshift({
    id: message.id,
    guildId: guild.id,
    channelId,
    authorId,
    authorTag: message.author?.tag || cached?.authorTag || 'Unknown',
    content: content.slice(0, 1500),
    attachments: attachments.slice(0, 5),
    sentAt: message.createdTimestamp || cached?.createdAt || null,
    deletedAt: Date.now(),
    deletedBy: deleterId,
  });
  save(list);
};

const pageCount = (list) => Math.max(1, Math.ceil(list.length / PER_PAGE));

const pageEmbed = (list, page, title) => {
  const slice = list.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);

  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(title)
    .setFooter({ text: `Page ${page + 1}/${pageCount(list)}  •  ${list.length} deleted in the last 24h` });

  if (!slice.length) {
    return embed.setDescription('No deleted messages in the last 24 hours.');
  }

  embed.setDescription(
    slice
      .map((entry, index) => {
        const deleter = entry.deletedBy
          ? entry.deletedBy === entry.authorId
            ? 'the author'
            : `<@${entry.deletedBy}>`
          : 'the author or unknown';

        const files = entry.attachments?.length ? `\n📎 ${entry.attachments.join('\n📎 ')}` : '';
        const text = entry.content ? entry.content.replace(/\n{2,}/g, '\n').slice(0, 400) : '*no text*';

        return (
          `**${page * PER_PAGE + index + 1}.** <@${entry.authorId}> in <#${entry.channelId}>\n` +
          `> ${text.replace(/\n/g, '\n> ')}${files}\n` +
          `-# deleted <t:${Math.floor(entry.deletedAt / 1000)}:R> by ${deleter}`
        );
      })
      .join('\n\n')
      .slice(0, 4000)
  );

  return embed;
};

const navRow = (userId, page, total, mode) =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`snipe:${mode}:prev:${userId}`)
      .setLabel('Back')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page <= 0),
    new ButtonBuilder()
      .setCustomId(`snipe:${mode}:next:${userId}`)
      .setLabel('Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= total - 1)
  );

const clearRows = (userId, list, page) => {
  const slice = list.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const rows = [navRow(userId, page, pageCount(list), 'c')];

  rows[0].addComponents(
    new ButtonBuilder().setCustomId(`snipe:c:page:${userId}`).setLabel('Clear this page').setStyle(ButtonStyle.Danger).setDisabled(!slice.length),
    new ButtonBuilder().setCustomId(`snipe:c:all:${userId}`).setLabel('Clear all').setStyle(ButtonStyle.Danger).setDisabled(!list.length)
  );

  if (slice.length) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`snipe:c:one:${userId}`)
          .setPlaceholder('Clear one message')
          .addOptions(
            slice.map((entry, index) => ({
              label: `${page * PER_PAGE + index + 1}. ${entry.authorTag}`.slice(0, 100),
              description: (entry.content || 'attachment').replace(/\s+/g, ' ').slice(0, 100),
              value: entry.id,
            }))
          )
      )
    );
  }

  return rows;
};

const render = (userId, page, mode) => {
  const list = load();
  const safe = Math.min(Math.max(page, 0), pageCount(list) - 1);

  views.set(`${userId}:${mode}`, { page: safe });

  if (mode === 'c') {
    return {
      embeds: [pageEmbed(list, safe, 'Clear deleted messages')],
      components: clearRows(userId, list, safe),
      page: safe,
    };
  }

  return {
    embeds: [pageEmbed(list, safe, 'Deleted messages')],
    components: pageCount(list) > 1 ? [navRow(userId, safe, pageCount(list), 's')] : [],
    page: safe,
  };
};

module.exports = {
  register(client) {
    client.on('messageCreate', async (message) => {
      try {
        remember(message);

        if (!message.guild || message.author.bot) return;

        const match = message.content.trim().match(/^v!(snipe|csnipe)\s*$/i);
        if (!match) return;

        const command = match[1].toLowerCase();
        const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));

        const allowed = command === 'csnipe' ? hasMaxPerms(member) : canSnipe(member);
        if (!allowed) return;

        const mode = command === 'csnipe' ? 'c' : 's';
        const { page: _page, ...payload } = render(message.author.id, 0, mode);

        await message.reply({ ...payload, allowedMentions: { parse: [] } });
      } catch (err) {
        console.error('[snipe] command failed:', err);
      }
    });

    client.on('messageUpdate', (oldMessage, newMessage) => {
      const entry = seen.get(newMessage.id);
      if (entry && newMessage.content != null) {
        entry.content = newMessage.content;
        entry.attachments = [...(newMessage.attachments?.values() || [])].map((a) => a.url);
      }
    });

    client.on('messageDelete', async (message) => {
      try {
        await recordDelete(message);
      } catch (err) {
        console.error('[snipe] delete record failed:', err);
      }
    });

    client.on('messageDeleteBulk', async (messages) => {
      try {
        for (const message of messages.values()) await recordDelete(message, true);
      } catch (err) {
        console.error('[snipe] bulk delete record failed:', err);
      }
    });

    client.on('interactionCreate', async (interaction) => {
      try {
        if (!interaction.customId || !interaction.customId.startsWith('snipe:')) return;

        const [, mode, action, ownerId] = interaction.customId.split(':');

        if (interaction.user.id !== ownerId) {
          return interaction.reply({ content: 'Run the command yourself to use these.', flags: MessageFlags.Ephemeral });
        }

        const member = interaction.member;
        const allowed = mode === 'c' ? hasMaxPerms(member) : canSnipe(member);

        if (!allowed) {
          return interaction.reply({ content: 'You can not use this.', flags: MessageFlags.Ephemeral });
        }

        const current = views.get(`${ownerId}:${mode}`)?.page || 0;

        if (action === 'prev' || action === 'next') {
          const { page: _page, ...payload } = render(ownerId, current + (action === 'next' ? 1 : -1), mode);
          return interaction.update(payload);
        }

        if (mode !== 'c') return;

        let list = load();

        if (action === 'one') {
          list = list.filter((entry) => entry.id !== interaction.values[0]);
          save(list);
        } else if (action === 'page') {
          const ids = new Set(list.slice(current * PER_PAGE, current * PER_PAGE + PER_PAGE).map((entry) => entry.id));
          list = list.filter((entry) => !ids.has(entry.id));
          save(list);
        } else if (action === 'all') {
          const armed = pendingClearAll.get(ownerId);

          if (!armed || Date.now() - armed > 10000) {
            pendingClearAll.set(ownerId, Date.now());
            return interaction.reply({
              content: 'Press **Clear all** again within 10 seconds to delete every saved message.',
              flags: MessageFlags.Ephemeral,
            });
          }

          pendingClearAll.delete(ownerId);
          save([]);
        }

        const { page: _page, ...payload } = render(ownerId, current, 'c');
        return interaction.update(payload);
      } catch (err) {
        console.error('[snipe] interaction failed:', err);
      }
    });
  },
};
