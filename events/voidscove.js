const { MessageFlags } = require('discord.js');
const voidscove = require('../utils/voidscove');
const vcShop = require('../utils/vcShop');
const vcCenter = require('../utils/vcCenter');
const vcPin = require('../utils/vcPin');
const { priv } = require('../utils/box');

const SWEEP_MS = 5 * 60 * 1000;

async function route(interaction) {
  const id = interaction.customId;

  // Shop section: buy buttons and the shortcut to the shop tab.
  if (interaction.isButton() && (id.startsWith('vcv_buy:') || id === 'vcv_shop')) {
    const { shopPayload } = require('../utils/shopCart');
    const userId = interaction.user.id;

    if (id === 'vcv_shop') return interaction.reply(priv(shopPayload(userId, 'voidscove')));

    const notice = vcShop.buy(userId, id.slice(8));
    return interaction.update(shopPayload(userId, 'voidscove', notice));
  }

  // Forgot PIN, the update message and the staff review buttons.
  if (id === 'vcv_upd') return interaction.reply(vcPin.updateView());
  if (id === 'vcv_fp_start') return vcPin.start(interaction);
  if (id === 'vcv_fp_q') return interaction.showModal(vcPin.questionsModal());
  if (id === 'vcv_fp_modal') return vcPin.submit(interaction);
  if (id.startsWith('vcv_fp_send:')) return vcPin.review(interaction, 'send', id.slice(12));
  if (id.startsWith('vcv_fp_reset:')) return vcPin.review(interaction, 'reset', id.slice(13));

  // Staff center.
  if (id.startsWith('vcv_c_') || id.startsWith('vcv_cu:') || id.startsWith('vcv_cut')) return vcCenter.handle(interaction);

  return voidscove.handle(interaction);
}

module.exports = {
  register(client) {
    client.on('interactionCreate', async (interaction) => {
      const id = interaction.customId;
      if (typeof id !== 'string' || !id.startsWith('vcv_')) return;

      try {
        await route(interaction);
      } catch (err) {
        console.error('[voidscove] failed:', err);

        const payload = { content: 'Something went wrong. Try again.', flags: MessageFlags.Ephemeral };
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
    });

    // Monthly Bank / Cash Protection renewals.
    const timer = setInterval(() => {
      if (!client.isReady()) return;
      voidscove.renewalSweep(client).catch((err) => console.error('[voidscove] renewal sweep failed:', err));
    }, SWEEP_MS);
    timer.unref?.();
  },
};
