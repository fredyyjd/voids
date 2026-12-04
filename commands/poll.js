const {
  SlashCommandBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
} = require('discord.js');
const { isStaffMember } = require('../utils/staffPoints');
const { fail, NO_PERMS } = require('../utils/reply');

const data = new SlashCommandBuilder().setName('poll').setDescription('Make a poll (staff)');

module.exports = {
  data,

  async execute(interaction) {
    if (!isStaffMember(interaction.member)) return fail(interaction, NO_PERMS);

    const input = (id, label, style, placeholder, required = true, max = 1000) =>
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId(id)
          .setLabel(label)
          .setStyle(style)
          .setPlaceholder(placeholder)
          .setRequired(required)
          .setMaxLength(max)
      );

    const modal = new ModalBuilder()
      .setCustomId('poll_create')
      .setTitle('Create a Poll')
      .addComponents(
        input('title', 'Title', TextInputStyle.Short, 'e.g. Next event?', true, 100),
        input('question', 'Question / description', TextInputStyle.Paragraph, 'What are people voting on?', false, 1000),
        input('options', 'Options (one per line, 2 to 10)', TextInputStyle.Paragraph, 'Option one\nOption two\nOption three', true, 900),
        input('duration', 'How long? (default 24h)', TextInputStyle.Short, '30m, 12h, 1d, 1w', false, 20)
      );

    return interaction.showModal(modal);
  },
};
