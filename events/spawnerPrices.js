const { MessageFlags } = require('discord.js');
const spawner = require('../commands/spawner');

const NO_PERM = "You don't have permission to update spawner prices.";

function priceValue(raw) {
  const v = raw.trim();
  if (v === '') return { skip: true };
  if (v.toLowerCase() === 'n') return { value: 'n' };
  if (!spawner.validPrice(v)) return { error: v };
  return { value: v };
}

module.exports = {
  register(client) {
    client.on('interactionCreate', async (interaction) => {
      try {
        if (interaction.isButton() && interaction.customId.startsWith('spawner_stage_')) {
          if (!spawner.canUpdatePrices(interaction.member)) {
            return interaction.reply({ content: NO_PERM, flags: MessageFlags.Ephemeral });
          }

          const id = interaction.customId;

          if (id.startsWith('spawner_stage_btn:')) {
            const key = id.replace('spawner_stage_btn:', '');
            if (!spawner.priceState.spawners[key]) {
              return interaction.reply({ content: 'Unknown spawner.', flags: MessageFlags.Ephemeral });
            }
            return interaction.showModal(spawner.buildPriceModal(key, interaction.user.id));
          }

          if (id === 'spawner_stage_cancel') {
            spawner.clearPending(interaction.user.id);
            return interaction.update({
              content: 'Cancelled. No prices were changed.',
              embeds: [],
              components: [],
            });
          }

          if (id === 'spawner_stage_confirm') {
            const applied = await spawner.confirmChanges(interaction.client, interaction.user.id);
            if (!applied.length) {
              return interaction.update({
                content: 'Nothing to confirm.',
                embeds: [],
                components: [],
              });
            }
            const names = applied.map(k => spawner.SPAWNER_LABEL[k]).join(', ');
            return interaction.update({
              content: `✅ Prices updated for ${names}. The embed has been refreshed.`,
              embeds: [],
              components: [],
            });
          }

          return;
        }

        if (interaction.isModalSubmit() && interaction.customId.startsWith(spawner.MODAL_ID_PREFIX)) {
          if (!spawner.canUpdatePrices(interaction.member)) {
            return interaction.reply({ content: NO_PERM, flags: MessageFlags.Ephemeral });
          }

          const key = interaction.customId.replace(spawner.MODAL_ID_PREFIX, '');
          if (!spawner.priceState.spawners[key]) {
            return interaction.reply({ content: 'Unknown spawner.', flags: MessageFlags.Ephemeral });
          }

          const sell = priceValue(interaction.fields.getTextInputValue('modal_sell') || '');
          const buy  = priceValue(interaction.fields.getTextInputValue('modal_buy') || '');

          const errors = [];
          if (sell.error) errors.push(`❌ Sell price \`${sell.error}\` is invalid. Use something like \`14.7m\`, \`500k\`, \`2b\` or \`n\``);
          if (buy.error) errors.push(`❌ Buy price \`${buy.error}\` is invalid. Use something like \`13m\`, \`500k\`, \`2b\` or \`n\``);
          if (errors.length) {
            return interaction.reply({ content: errors.join('\n'), flags: MessageFlags.Ephemeral });
          }

          const staged = spawner.getPending(interaction.user.id);
          const entry = staged[key] || {};
          if (!sell.skip) entry.sell = sell.value;
          if (!buy.skip) entry.buy = buy.value;
          if (entry.sell !== undefined || entry.buy !== undefined) staged[key] = entry;

          const panel = spawner.buildPricePanel(interaction.user.id);
          if (interaction.isFromMessage()) return interaction.update(panel);
          return interaction.reply(panel);
        }
      } catch (err) {
        console.error('[spawner prices] failed:', err);
        const payload = { content: 'Something went wrong. Try again.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    });
  },
};
