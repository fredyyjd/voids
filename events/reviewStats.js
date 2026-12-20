const { MessageFlags } = require('discord.js');
const serviceReview = require('../utils/serviceReview');

// "More info" under the monthly average in the review channel.
module.exports = {
  name: 'reviewStats',

  register(client) {
    client.on('interactionCreate', (interaction) => {
      if (!interaction.isButton() || interaction.customId !== 'reviewstats_more') return;

      interaction
        .reply({ ...serviceReview.buildBreakdown(), flags: MessageFlags.Ephemeral })
        .catch((err) => console.error('[reviews] breakdown failed:', err));
    });
  },
};
