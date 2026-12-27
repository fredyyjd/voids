const { MessageFlags, SlashCommandBuilder } = require('discord.js');
const { isAdmin } = require('../utils/permissions');
const { box } = require('../utils/box');
const config = require('../config.json');
const overrides = require('../utils/configOverrides');

// Text saved with /config edit before the pay name changed can still have the old name in it.
const withPayName = (text) => text.replace(/\b(pay|bal)\s+voidscove\b/gi, `$1 ${config.payIgn}`);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tos')
    .setDescription('Post the services TOS'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return interaction.reply({ content: "You can't use this command.", flags: MessageFlags.Ephemeral });
    }

    const text = withPayName(String(overrides.get('serviceTos', config.serviceTos || '')).trim());
    if (!text) {
      return interaction.reply({ content: 'No TOS set yet. Add one with `/config edit`.', flags: MessageFlags.Ephemeral });
    }

    // Every ## heading starts its own block.
    const parts = text.split(/\n+(?=## )/).map((p) => p.trim()).filter(Boolean);

    await interaction.channel.send({ ...box(parts), allowedMentions: { parse: [] } });
    await interaction.reply({ content: '✅ TOS posted.', flags: MessageFlags.Ephemeral });
  },
};
