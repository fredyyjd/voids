const { MessageFlags } = require('discord.js');
const levels = require('../utils/levels');

module.exports = {
  name: 'levelXp',

  register(client) {
    client.on('messageCreate', (message) => {
      levels.handleMessage(message).catch((err) => console.error('[levels] message error:', err));
    });

    client.on('interactionCreate', async (interaction) => {
      if (!interaction.isButton() || !interaction.customId.startsWith(levels.INFO_PREFIX)) return;

      const id = interaction.customId.slice(levels.INFO_PREFIX.length);
      const user = await interaction.client.users.fetch(id).catch(() => null);

      if (!user) return interaction.reply({ content: 'I could not find that member.', flags: MessageFlags.Ephemeral }).catch(() => {});

      return interaction
        .reply({ ...levels.statsPayload(user, { ephemeral: true, detailed: true }), allowedMentions: { parse: [] } })
        .catch((err) => console.error('[levels] more info error:', err.message));
    });
  },
};
