const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const createStore = require('./jsonStore');
const config = require('../config.json');
const threads = require('./ticketThreads');
const { box } = require('./box');
const { buildTranscript } = require('./transcript');
const { hasMaxPerms } = require('./permissions');
const { isStaffMember } = require('./staffPoints');

const store = createStore('payout_threads.json', {});
const VOUCH_CHANNEL_ID = '1527240245928656916';
const PAID_ID = 'payout_paid';
const CLOSE_ID = 'payout_close';
const closing = new Set();

const parentId = () =>
  [config.giveawayHostedChannelId, (config.ticketThreadChannels || {}).giveaway_claim].find((id) => threads.isSet(id)) || null;

const staffRoleIds = () => (config.ticketRoleIds || []).filter((id) => threads.isSet(id));

const unix = () => Math.floor(Date.now() / 1000);

async function openPayoutThread(guild, { winner, hostId, prize, ign, messageId, channelId }) {
  const parent = await guild.channels.fetch(parentId()).catch(() => null);

  const thread = await threads.startThread(parent, {
    name: `⚠️| ${prize} not paid`,
    reason: `Giveaway payout for ${winner.tag}`,
  });

  if (!thread) return null;

  const host = hostId ? await guild.members.fetch(hostId).catch(() => null) : null;
  const usableHost = host && !host.user.bot ? host : null;

  const roleIds = staffRoleIds();
  const link = `https://discord.com/channels/${guild.id}/${channelId}/${messageId}`;

  store.set(thread.id, {
    winnerId: winner.id,
    hostId: usableHost ? usableHost.id : null,
    prize,
    ign,
    messageId,
    channelId,
    guildId: guild.id,
    paid: false,
  });

  if (usableHost) await thread.members.add(usableHost.id).catch(() => {});

  threads.addStaff(thread, guild).catch(() => {});

  await thread.send({
    content: usableHost ? `${usableHost}` : roleIds.map((id) => `<@&${id}>`).join(' '),
    allowedMentions: usableHost ? { users: [usableHost.id] } : { roles: roleIds },
  });

  await thread.send({
    ...box(
      [
        '## Giveaway payout',
        `**Hosted by:** ${usableHost ? usableHost : 'Unknown'}\n**Won by:** ${winner}\n**Claimed by:** ${winner}\n**Prize:** ${prize}\n**IGN:** ${ign}`,
        `[View giveaway](${link})\n-# Claimed <t:${unix()}:R>`,
      ],
      { color: threads.TICKET_COLOR }
    ),
    allowedMentions: { parse: [] },
  });

  await thread.send({
    content:
      `${usableHost ? usableHost : 'Staff'} please pay ${winner.username} asap. ` +
      'When you have done so press **Paid** and this thread will close.',
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(PAID_ID).setLabel('Paid').setEmoji('🧾').setStyle(ButtonStyle.Success)
      ),
    ],
    allowedMentions: { parse: [] },
  });

  return thread;
}

async function handlePaid(interaction) {
  const data = store.get(interaction.channelId);

  if (!data || data.paid) {
    return interaction.reply({ content: 'This payout is already closed.', flags: MessageFlags.Ephemeral });
  }

  const member = interaction.member;
  const allowed =
    member.id === data.hostId || isStaffMember(member) || hasMaxPerms(member) || threads.isThreadStaff(member);

  if (!allowed) {
    return interaction.reply({
      content: 'Only the host or staff can press this.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (closing.has(interaction.channelId)) {
    return interaction.reply({ content: 'Already closing.', flags: MessageFlags.Ephemeral });
  }

  closing.add(interaction.channelId);

  try {
    await interaction.deferUpdate();

    store.set(interaction.channelId, { ...data, paid: true });

    const thread = interaction.channel;
    const payer = interaction.user;
    const vouchLine = `Please vouch ${payer} in <#${VOUCH_CHANNEL_ID}>!\nFormat: \`vouch @${payer.username} paid gw!\``;

    await interaction.message.edit({ components: [] }).catch(() => {});

    store.set(interaction.channelId, { ...data, paid: true, paidBy: payer.id });

    await thread.send({
      ...box(
        [
          `## Paid\n${payer} paid <@${data.winnerId}> **${data.prize}**.`,
          vouchLine,
          '-# Press Close when you are finished with this thread.',
        ],
        {
          color: threads.TICKET_COLOR,
          rows: [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder().setCustomId(CLOSE_ID).setLabel('Close').setStyle(ButtonStyle.Danger)
            ),
          ],
        }
      ),
      allowedMentions: { parse: [] },
    });

    const winner = await interaction.client.users.fetch(data.winnerId).catch(() => null);

    if (winner) {
      const dmAttachment = await buildTranscript(thread).catch(() => null);

      if (dmAttachment) {
        await winner
          .send({
            ...box(
              [
                `## Your giveaway was paid\n${payer} paid you **${data.prize}**.`,
                vouchLine,
              ],
              { file: dmAttachment.name, color: threads.TICKET_COLOR }
            ),
            files: [dmAttachment],
            allowedMentions: { parse: [] },
          })
          .catch(() => {});
      }
    }

    const giveawayChannel = await interaction.client.channels.fetch(data.channelId).catch(() => null);

    if (giveawayChannel && giveawayChannel.isTextBased()) {
      const giveawayMessage = await giveawayChannel.messages.fetch(data.messageId).catch(() => null);

      const payload = {
        content: `<@${data.winnerId}> claimed this giveaway and ${payer} paid.\n${vouchLine}`,
        allowedMentions: { users: [data.winnerId, payer.id] },
      };

      if (giveawayMessage) await giveawayMessage.reply(payload).catch(() => {});
      else await giveawayChannel.send(payload).catch(() => {});
    }

    await thread.setName(`✅| ${data.prize} paid`.slice(0, 100)).catch(() => {});
  } finally {
    closing.delete(interaction.channelId);
  }
}

async function handleClose(interaction) {
  const data = store.get(interaction.channelId);

  if (!data || !data.paid || data.closed) {
    return interaction.reply({ content: 'This thread is already closed.', flags: MessageFlags.Ephemeral });
  }

  const member = interaction.member;
  const allowed =
    member.id === data.hostId || isStaffMember(member) || hasMaxPerms(member) || threads.isThreadStaff(member);

  if (!allowed) {
    return interaction.reply({ content: 'Only the host or staff can press this.', flags: MessageFlags.Ephemeral });
  }

  if (closing.has(interaction.channelId)) {
    return interaction.reply({ content: 'Already closing.', flags: MessageFlags.Ephemeral });
  }

  closing.add(interaction.channelId);

  try {
    await interaction.deferUpdate();

    store.set(interaction.channelId, { ...data, closed: true });

    const thread = interaction.channel;

    await interaction.message.edit({ components: [] }).catch(() => {});

    await thread.send({
      ...box(
        `closed by ${interaction.user}.\n\nsaving transcript, this thread is closing.`,
        { color: threads.TICKET_COLOR }
      ),
      allowedMentions: { parse: [] },
    });

    const attachment = await buildTranscript(thread).catch(() => null);
    const logChannel = await interaction.guild.channels.fetch(config.transcriptLogChannelId).catch(() => null);

    if (attachment && logChannel && logChannel.isTextBased()) {
      await logChannel
        .send({
          ...box(
            [
              '## giveaway payout closed',
              `**winner:** <@${data.winnerId}>\n**paid by:** <@${data.paidBy || interaction.user.id}>\n**closed by:** ${interaction.user}\n**prize:** ${data.prize}`,
              `-# <t:${unix()}:f>`,
            ],
            { file: attachment.name, color: threads.TICKET_COLOR }
          ),
          files: [attachment],
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    }

    setTimeout(() => threads.closeThread(thread, 'Payout closed'), (config.closeCountdownSeconds || 5) * 1000);
  } finally {
    closing.delete(interaction.channelId);
  }
}

module.exports = { PAID_ID, CLOSE_ID, openPayoutThread, handlePaid, handleClose, parentId };
