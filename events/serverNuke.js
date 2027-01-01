const { MessageFlags } = require('discord.js');
const { confirm, resume } = require('../utils/serverNuke');

module.exports = {
  name: 'serverNuke',

  register(client) {
    client.on('interactionCreate', async (interaction) => {
      if (!interaction.isButton() || !interaction.customId.startsWith('nuke_confirm:')) return;

      try {
        await confirm(interaction);
      } catch (err) {
        console.error('[server] confirm failed:', err);
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({ content: 'Something went wrong.', flags: MessageFlags.Ephemeral }).catch(() => {});
        }
      }
    });

    if (client.isReady()) resume(client);
    else client.once('ready', () => resume(client));
  },
};
