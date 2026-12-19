const { MessageFlags } = require('discord.js');
const voidscove = require('../utils/voidscove');
const vcShop = require('../utils/vcShop');
const vcCenter = require('../utils/vcCenter');
const vcPin = require('../utils/vcPin');
const { priv } = require('../utils/box');
const vbLog = require('../utils/vbLog');
const vcSettings = require('../utils/vcSettings');
const vcWork = require('../utils/vcWork');
const vcGames = require('../utils/vcGames');
const { ensureSticky } = require('../utils/vcSticky');

const SWEEP_MS = 5 * 60 * 1000;

async function route(interaction) {
  const id = interaction.customId;

  // Jobs, the casino and the PIN button used by the v! commands.
  if (id.startsWith('vcv_w:')) return vcWork.handle(interaction);
  if (id.startsWith('vcv_g:')) return vcGames.handle(interaction);
  if (id.startsWith('vcv_setpin:')) return interaction.showModal(voidscove.pinSetupModal(id.slice(11)));

  // Shop section: buy buttons and the shortcut to the shop tab.
  if (interaction.isButton() && (id.startsWith('vcv_buy:') || id === 'vcv_shop')) {
    const { shopPayload } = require('../utils/shopCart');
    const userId = interaction.user.id;

    if (id === 'vcv_shop') return interaction.reply(priv(shopPayload(userId, 'voidscove')));

    if (id === 'vcv_buy:hack_kit') {
      if (vcShop.kitLimit(userId) < 1) return interaction.update(shopPayload(userId, 'voidscove', '❌ You can not afford a Bank Hack Kit yet.'));
      return interaction.showModal(vcShop.kitModal(userId));
    }

    const notice = vcShop.buy(userId, id.slice(8));
    return interaction.update(shopPayload(userId, 'voidscove', notice));
  }

  if (interaction.isModalSubmit() && id === 'vcv_bqs:hack_kit') {
    const { shopPayload } = require('../utils/shopCart');
    const notice = vcShop.buyKits(interaction.user.id, interaction.fields.getTextInputValue('qty'));
    const payload = shopPayload(interaction.user.id, 'voidscove', notice);
    return interaction.isFromMessage() ? interaction.update(payload) : interaction.reply(priv(payload));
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
    vbLog.init(client);
    vcSettings.applyPrices();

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

    // Keeps the jobs help message stuck to the bottom of the jobs channel.
    let stuck = false;
    const stick = () => {
      if (stuck) return;
      stuck = true;
      ensureSticky(client).catch((err) => console.error('[voidscove] jobs sticky failed:', err.message));
    };
    client.once('clientReady', stick);
    client.once('ready', stick);

    // Monthly Bank / Cash Protection renewals.
    const timer = setInterval(() => {
      if (!client.isReady()) return;
      voidscove.renewalSweep(client).catch((err) => console.error('[voidscove] renewal sweep failed:', err));
    }, SWEEP_MS);
    timer.unref?.();
  },
};
