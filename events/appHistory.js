const { MessageFlags } = require('discord.js');
const { buildHistoryPayload } = require('../utils/appHistory');

const PREFIX = 'app_history_';

module.exports = {
  name: 'appHistory',

  register(client) {
    client.on('interactionCreate', async (interaction) => {
      if (!interaction.isButton() || !interaction.customId.startsWith(PREFIX)) return;

      try {
        const userId = interaction.customId.slice(PREFIX.length);
        const user = await interaction.client.users.fetch(userId);
        await interaction.reply(buildHistoryPayload(user));
      } catch (err) {
        console.error('[app history] failed:', err);

        const payload = { content: 'I could not load their application history.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    });
  },
};
