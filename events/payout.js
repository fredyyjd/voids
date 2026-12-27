const { MessageFlags } = require('discord.js');
const { PAID_ID, CLOSE_ID, handlePaid, handleClose } = require('../utils/payoutThreads');

module.exports = {
  register(client) {
    client.on('interactionCreate', async (interaction) => {
      try {
        if (!interaction.isButton()) return;
        if (interaction.customId === PAID_ID) await handlePaid(interaction);
        else if (interaction.customId === CLOSE_ID) await handleClose(interaction);
      } catch (err) {
        console.error('[payout] failed:', err);

        const payload = { content: 'Something went wrong. Try again.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    });
  },
};
