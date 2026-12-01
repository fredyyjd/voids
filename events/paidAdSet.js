// events/paidAdSet.js — routes pas_ interactions to the paidAdSet wizard
const { MessageFlags } = require('discord.js');
const { handle } = require('../utils/paidAdSet');

module.exports = {
  register(client) {
    client.on('interactionCreate', async (interaction) => {
      const id = interaction.customId;
      if (typeof id !== 'string') return;
      if (!id.startsWith('pas_')) return;

      try {
        await handle(interaction);
      } catch (err) {
        console.error('[paidAdSet] failed:', err);
        const payload = { content: 'Something went wrong. Try again.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    });
  },
};
