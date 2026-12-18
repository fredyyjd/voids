const { MessageFlags } = require('discord.js');
const { PAID_ID, handlePaid } = require('../utils/payoutThreads');

module.exports = {
  register(client) {
    client.on('interactionCreate', async (interaction) => {
      try {
        if (!interaction.isButton() || interaction.customId !== PAID_ID) return;
        await handlePaid(interaction);
      } catch (err) {
        console.error('[payout] failed:', err);

        const payload = { content: 'Something went wrong. Try again.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    });
  },
};
