const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');
const supportVc = require('../utils/supportVc');
const { COLOR } = require('../utils/theme');
const { isAdmin, isMod, isSupport } = require('../utils/permissions');

// v!close only does anything inside a support vc's chat. Anywhere else the bot ignores it.
const isStaff = (member) => Boolean(member) && (isAdmin(member) || isMod(member) || isSupport(member));

const pending = new Set(); // support vcs that already have a yes / no waiting

function buildRequest(info, channelId, staffId) {
  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('Close this support vc?')
    .setDescription(
      `${info.targetId ? `<@${info.targetId}>, ` : ''}<@${staffId}> wants to close this support vc.\n` +
        'Is everything sorted?\n\n' +
        '-# Nothing from this chat is saved. There is no transcript.'
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`svc_yes_${channelId}`).setLabel('Yes').setEmoji('✅').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`svc_no_${channelId}`).setLabel('No').setEmoji('❌').setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row], allowedMentions: { users: [info.targetId, staffId].filter(Boolean) } };
}

async function onMessage(message) {
  if (!message.guild || message.author.bot || message.webhookId) return;

  const text = message.content.trim().toLowerCase();
  if (text !== 'v!close' && !text.startsWith('v!close ')) return;

  const info = supportVc.all()[message.channel.id];
  if (!info) return; // not a support vc, do nothing

  const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!isStaff(member)) return;

  if (pending.has(message.channel.id)) return;
  pending.add(message.channel.id);

  const sent = await message.channel.send(buildRequest(info, message.channel.id, message.author.id)).catch(() => null);
  if (!sent) pending.delete(message.channel.id);
}

async function onButton(interaction) {
  const [, answer, channelId] = interaction.customId.split('_');

  const info = supportVc.all()[channelId];
  if (!info || interaction.channelId !== channelId) {
    return interaction.reply({ content: 'This support vc is already closed.', flags: MessageFlags.Ephemeral });
  }

  // The person the vc is for, or staff, can answer.
  if (interaction.user.id !== info.targetId && !isStaff(interaction.member)) {
    return interaction.reply({ content: "You can't answer this.", flags: MessageFlags.Ephemeral });
  }

  pending.delete(channelId);

  if (answer === 'no') {
    return interaction.update({
      embeds: [new EmbedBuilder().setColor(COLOR).setDescription(`❌ <@${interaction.user.id}> said no. The support vc stays open.`)],
      components: [],
      allowedMentions: { parse: [] },
    });
  }

  await interaction.update({
    embeds: [new EmbedBuilder().setColor(COLOR).setDescription('✅ Closing this support vc…')],
    components: [],
  });

  await supportVc.closeSupportVc(interaction.client, interaction.channel, { closedBy: interaction.user.id });
}

module.exports = {
  register(client) {
    client.on('messageCreate', (message) => {
      onMessage(message).catch((err) => console.error('[support vc] v!close failed:', err));
    });

    client.on('interactionCreate', (interaction) => {
      if (!interaction.isButton() || !/^svc_(yes|no)_/.test(interaction.customId)) return;

      onButton(interaction).catch((err) => {
        console.error('[support vc] close answer failed:', err);
        if (!interaction.replied && !interaction.deferred) {
          interaction.reply({ content: 'Something went wrong. Try again.', flags: MessageFlags.Ephemeral }).catch(() => {});
        }
      });
    });
  },
};
