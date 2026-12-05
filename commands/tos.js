const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { isAdmin } = require('../utils/permissions');
const config = require('../config.json');
const overrides = require('../utils/configOverrides');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tos')
    .setDescription('Post the services Terms of Service'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return interaction.reply({ content: "You can't use this command.", flags: MessageFlags.Ephemeral });
    }

    const text = String(overrides.get('serviceTos', config.serviceTos || '')).trim();
    if (!text) {
      return interaction.reply({ content: 'No TOS text set. Use `/config edit` to set it.', flags: MessageFlags.Ephemeral });
    }

    // Plain text, not an embed.
    await interaction.channel.send({ content: text.slice(0, 2000) });
    await interaction.reply({ content: 'TOS posted.', flags: MessageFlags.Ephemeral });
  },
};
