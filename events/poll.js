const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const createStore = require('../utils/jsonStore');
const { isStaffMember } = require('../utils/staffPoints');
const { parseDuration } = require('../utils/giveawayManager');

// Polls always use this aqua blue, every button is blue, and the join emoji is the voxel head.
const POLL_COLOR = 0x70d8f0;
const POLL_EMOJI = { id: '1578222548167037159', name: 'AquaVoxelHeadwithRedEyeAccent' };

const DEFAULT_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60 * 1000;
const MAX_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_OPTIONS = 10;

// polls.json: messageId -> { channelId, hostId, hostName, hostAvatar, title, description,
//                            options[], votes{userId:index}, endsAt, ended }
const store = createStore('polls.json', {});

const timers = new Map();
const NO_PING = { parse: [] };

/* ---------- embed + buttons ---------- */

function tally(poll) {
  const counts = poll.options.map(() => 0);
  for (const index of Object.values(poll.votes || {})) if (counts[index] !== undefined) counts[index] += 1;
  return counts;
}

function bar(share) {
  const filled = Math.round(share * 10);
  return '▰'.repeat(filled) + '▱'.repeat(10 - filled);
}

function buildEmbed(poll) {
  const counts = tally(poll);
  const total = counts.reduce((a, b) => a + b, 0);
  const top = Math.max(...counts);

  const lines = poll.options.map((option, i) => {
    const share = total ? counts[i] / total : 0;
    const crown = poll.ended && total && counts[i] === top ? ' 🏆' : '';
    return `**${i + 1}. ${option}**${crown}\n${bar(share)} ${counts[i]} vote${counts[i] === 1 ? '' : 's'} (${Math.round(share * 100)}%)`;
  });

  const description = [
    poll.description ? `${poll.description}\n` : null,
    lines.join('\n\n'),
    '',
    poll.ended
      ? `-# Poll ended · ${total} vote${total === 1 ? '' : 's'}`
      : `-# Ends <t:${Math.floor(poll.endsAt / 1000)}:R> · ${total} vote${total === 1 ? '' : 's'}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  const footer = { text: `Poll by - ${poll.hostName}` };
  if (poll.hostAvatar) footer.iconURL = poll.hostAvatar;

  return new EmbedBuilder().setColor(POLL_COLOR).setTitle(poll.title).setDescription(description.slice(0, 4000)).setFooter(footer);
}

function buildRows(poll) {
  const rows = [];

  poll.options.forEach((option, i) => {
    if (i % 5 === 0) rows.push(new ActionRowBuilder());

    const button = new ButtonBuilder()
      .setCustomId(`pollv_${i}`)
      .setLabel(option.slice(0, 80))
      .setStyle(poll.ended ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(Boolean(poll.ended));

    if (!poll.ended) button.setEmoji(POLL_EMOJI);
    rows[rows.length - 1].addComponents(button);
  });

  return rows;
}

/* ---------- ending ---------- */

function resultText(poll) {
  const counts = tally(poll);
  const total = counts.reduce((a, b) => a + b, 0);

  if (!total) return `📊 The poll **${poll.title}** has ended. Nobody voted.`;

  const top = Math.max(...counts);
  const winners = poll.options.filter((_, i) => counts[i] === top);
  const pct = Math.round((top / total) * 100);

  if (winners.length === 1) {
    return `🏆 The poll **${poll.title}** has ended.\nThe winning option is **${winners[0]}** with **${top}** vote${top === 1 ? '' : 's'} (${pct}%).`;
  }

  return `🤝 The poll **${poll.title}** has ended in a tie.\n${winners.map((w) => `**${w}**`).join(' and ')} each got **${top}** vote${top === 1 ? '' : 's'}.`;
}

async function endPoll(client, messageId) {
  const timer = timers.get(messageId);
  if (timer) clearTimeout(timer);
  timers.delete(messageId);

  const poll = store.get(messageId);
  if (!poll || poll.ended) return;

  poll.ended = true;
  store.set(messageId, poll);

  try {
    const channel = await client.channels.fetch(poll.channelId);
    const message = await channel.messages.fetch(messageId).catch(() => null);

    if (message) {
      // Buttons go grey, the embed stays blue.
      await message.edit({ embeds: [buildEmbed(poll)], components: buildRows(poll), allowedMentions: NO_PING });
    }

    await channel.send({
      content: resultText(poll),
      allowedMentions: NO_PING,
      reply: message ? { messageReference: message.id, failIfNotExists: false } : undefined,
    });
  } catch (err) {
    console.error('[poll] could not end poll:', err);
  }
}

function schedule(client, messageId, endsAt) {
  const wait = Math.max(0, endsAt - Date.now());
  // setTimeout can't wait longer than ~24.8 days, so long polls re-check.
  const delay = Math.min(wait, 2 ** 31 - 1);

  timers.set(
    messageId,
    setTimeout(() => {
      if (Date.now() < endsAt) return schedule(client, messageId, endsAt);
      endPoll(client, messageId);
    }, delay)
  );
}

/* ---------- interactions ---------- */

async function createPoll(interaction) {
  if (!isStaffMember(interaction.member)) {
    return interaction.reply({ content: "You can't use this command.", flags: MessageFlags.Ephemeral });
  }

  const title = interaction.fields.getTextInputValue('title').trim();
  const description = interaction.fields.getTextInputValue('question').trim();
  const options = [
    ...new Set(
      interaction.fields
        .getTextInputValue('options')
        .split('\n')
        .map((line) => line.trim().slice(0, 80))
        .filter(Boolean)
    ),
  ];

  if (options.length < 2) {
    return interaction.reply({ content: 'Add at least 2 different options, one per line.', flags: MessageFlags.Ephemeral });
  }
  if (options.length > MAX_OPTIONS) {
    return interaction.reply({ content: `You can add up to ${MAX_OPTIONS} options.`, flags: MessageFlags.Ephemeral });
  }

  const rawDuration = interaction.fields.getTextInputValue('duration').trim();
  const ms = rawDuration ? parseDuration(rawDuration) : DEFAULT_MS;

  if (!ms || ms < MIN_MS || ms > MAX_MS) {
    return interaction.reply({
      content: 'That duration is not valid. Use something like `30m`, `12h`, `1d` (1 minute to 30 days).',
      flags: MessageFlags.Ephemeral,
    });
  }

  const poll = {
    channelId: interaction.channelId,
    hostId: interaction.user.id,
    hostName: interaction.member?.displayName || interaction.user.username,
    hostAvatar: interaction.user.displayAvatarURL(),
    title,
    description,
    options,
    votes: {},
    endsAt: Date.now() + ms,
    ended: false,
  };

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const message = await interaction.channel.send({
    embeds: [buildEmbed(poll)],
    components: buildRows(poll),
    allowedMentions: NO_PING,
  });

  store.set(message.id, poll);
  schedule(interaction.client, message.id, poll.endsAt);

  return interaction.editReply({ content: `Poll posted: ${message.url}` });
}

async function vote(interaction) {
  const poll = store.get(interaction.message.id);

  if (!poll || poll.ended) {
    return interaction.reply({ content: 'This poll has ended.', flags: MessageFlags.Ephemeral });
  }

  const index = Number(interaction.customId.slice('pollv_'.length));
  if (!Number.isInteger(index) || index < 0 || index >= poll.options.length) return interaction.deferUpdate();

  poll.votes = poll.votes || {};

  // Clicking your own pick again takes the vote back, clicking another one moves it.
  if (poll.votes[interaction.user.id] === index) delete poll.votes[interaction.user.id];
  else poll.votes[interaction.user.id] = index;

  store.set(interaction.message.id, poll);

  return interaction.update({ embeds: [buildEmbed(poll)], components: buildRows(poll), allowedMentions: NO_PING });
}

module.exports = {
  name: 'poll',

  register(client) {
    // Re-arm polls that were running when the bot restarted.
    client.once('ready', () => {
      for (const [messageId, poll] of Object.entries(store.all())) {
        if (poll && !poll.ended) schedule(client, messageId, poll.endsAt);
      }
    });

    client.on('interactionCreate', (interaction) => {
      const run = async () => {
        if (interaction.isModalSubmit() && interaction.customId === 'poll_create') return createPoll(interaction);
        if (interaction.isButton() && interaction.customId.startsWith('pollv_')) return vote(interaction);
      };

      run().catch((err) => {
        console.error('[poll] interaction error:', err);
        if (!interaction.replied && !interaction.deferred) {
          interaction.reply({ content: 'That did not work, try again.', flags: MessageFlags.Ephemeral }).catch(() => {});
        }
      });
    });
  },
};
