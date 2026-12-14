const {
  SlashCommandBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
} = require('discord.js');
const config = require('../config.json');
const overrides = require('../utils/configOverrides');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, NO_PERMS } = require('../utils/reply');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Change bot settings')
    .setDMPermission(false)
    .addSubcommand((s) =>
      s
        .setName('edit')
        .setDescription('Edit a setting')
        .addStringOption((o) =>
          o
            .setName('setting')
            .setDescription('What to change')
            .setRequired(true)
            .addChoices({ name: 'TOS message (/tos)', value: 'tos' })
        )
    ),

  async execute(interaction) {
    if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

    const setting = interaction.options.getString('setting');

    if (setting === 'tos') {
      const current = String(overrides.get('serviceTos', config.serviceTos || '')).slice(0, 2000);

      const input = new TextInputBuilder()
        .setCustomId('text')
        .setLabel('TOS message (max 2000 characters)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(2000);

      if (current) input.setValue(current);

      return interaction.showModal(
        new ModalBuilder()
          .setCustomId('config_edit_tos')
          .setTitle('Edit the TOS message')
          .addComponents(new ActionRowBuilder().addComponents(input))
      );
    }
  },
};
