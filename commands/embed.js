const {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
} = require('discord.js');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, NO_PERMS } = require('../utils/reply');

// Takes a message ID or a message link and gives back { channelId, messageId }.
function parseTarget(input, fallbackChannelId) {
  const text = String(input).trim();
  const link = text.match(/channels\/\d+\/(\d+)\/(\d+)/);
  if (link) return { channelId: link[1], messageId: link[2] };
  if (/^\d{15,25}$/.test(text)) return { channelId: fallbackChannelId, messageId: text };
  return null;
}

const field = (id, label, style, value, max, required = false) => {
  const input = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max);
  if (value) input.setValue(String(value).slice(0, max));
  return new ActionRowBuilder().addComponents(input);
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Post or change an embed')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand((s) =>
      s
        .setName('create')
        .setDescription('Post an embed')
        .addStringOption((opt) => opt.setName('description').setDescription('Embed text').setRequired(true))
        .addStringOption((opt) => opt.setName('title').setDescription('Title').setRequired(false))
        .addStringOption((opt) => opt.setName('color').setDescription('Hex color, e.g. #5865F2').setRequired(false))
        .addStringOption((opt) => opt.setName('footer').setDescription('Footer').setRequired(false))
        .addStringOption((opt) => opt.setName('image').setDescription('Image link').setRequired(false))
    )
    .addSubcommand((s) =>
      s
        .setName('change')
        .setDescription('Change the text of an embed the bot sent')
        .addStringOption((opt) =>
          opt.setName('message_id').setDescription('Message ID or message link of the embed').setRequired(true)
        )
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    /* ---------- /embed change ---------- */
    if (sub === 'change') {
      if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

      const target = parseTarget(interaction.options.getString('message_id'), interaction.channelId);
      if (!target) return fail(interaction, 'Send a message ID or a message link.');

      const channel = await interaction.client.channels.fetch(target.channelId).catch(() => null);
      const message = channel?.messages ? await channel.messages.fetch(target.messageId).catch(() => null) : null;

      if (!message) return fail(interaction, "I couldn't find that message. Run this in the same channel, or send the message link.");
      if (message.author.id !== interaction.client.user.id) return fail(interaction, 'That message was not sent by me.');

      const embed = message.embeds[0];
      if (!embed) {
        return fail(interaction, 'That message has no embed. Panels made with the new components can only be changed by their own commands.');
      }

      const modal = new ModalBuilder()
        .setCustomId(`embedchange_${channel.id}_${message.id}`)
        .setTitle('Change the embed')
        .addComponents(
          field('title', 'Title', TextInputStyle.Short, embed.title, 256),
          field('description', 'Text', TextInputStyle.Paragraph, embed.description, 4000),
          field('footer', 'Footer', TextInputStyle.Short, embed.footer?.text, 2048),
          field('color', 'Color (hex, like #3B82F6)', TextInputStyle.Short, embed.hexColor, 7),
          field('image', 'Image link', TextInputStyle.Short, embed.image?.url, 1000)
        );

      return interaction.showModal(modal);
    }

    /* ---------- /embed create ---------- */
    const title = interaction.options.getString('title');
    const description = interaction.options.getString('description');
    const color = interaction.options.getString('color') || '#3B82F6';
    const footer = interaction.options.getString('footer');
    const image = interaction.options.getString('image');

    const embed = new EmbedBuilder().setDescription(description).setColor(color).setTimestamp();

    if (title) embed.setTitle(title);
    if (footer) embed.setFooter({ text: footer });
    if (image) embed.setImage(image);

    await interaction.channel.send({ embeds: [embed] });
    await interaction.reply({ content: '✅ Embed posted.', flags: MessageFlags.Ephemeral });
  },
};
