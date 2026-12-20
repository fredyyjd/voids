const { handleDmApplicationInteraction } = require('../utils/dmApplication');

module.exports = {
  name: 'dmApplication',

  register(client) {
    client.on('interactionCreate', (interaction) => {
      const id = interaction.customId;
      if (typeof id !== 'string' || !id.startsWith('dmq:')) return;

      handleDmApplicationInteraction(interaction).catch((err) => {
        console.error('[dm application] interaction error:', err);
      });
    });
  },
};
