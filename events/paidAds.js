const { MessageFlags } = require('discord.js');
const { handleBuy } = require('../utils/paidAds');
const { handle: handleCenter } = require('../utils/paidAdsCenter');

module.exports = {
  register(client) {
    client.on('interactionCreate', async (interaction) => {
      const id = interaction.customId;
      if (typeof id !== 'string') return;

      const isBuy = id.startsWith('pad_');
      const isCenter = id.startsWith('pac_');
      if (!isBuy && !isCenter) return;

      try {
        if (isBuy) await handleBuy(interaction);
        else await handleCenter(interaction);
      } catch (err) {
        console.error('[paid ads] failed:', err);

        const payload = { content: 'Something went wrong. Try again.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    });
  },
};
