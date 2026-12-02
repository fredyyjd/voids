const { SlashCommandBuilder } = require('discord.js');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, NO_PERMS } = require('../utils/reply');
const { priv, box } = require('../utils/box');
const discounts = require('../utils/discounts');

const codeOption = (o) => o.setName('code').setDescription('The discount code').setRequired(true);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('disc')
    .setDescription('Use and manage discount codes')
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('give')
        .setDescription('Give a discount code to someone (they get a DM)')
        .addStringOption(codeOption)
        .addUserOption((o) => o.setName('user').setDescription('Who gets the code').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub.setName('check').setDescription('Check if a code is valid or used').addStringOption(codeOption)
    )
    .addSubcommand((sub) =>
      sub
        .setName('use')
        .setDescription('Use a code on a build (staff)')
        .addStringOption(codeOption)
        .addStringOption((o) =>
          o.setName('price').setDescription('Price of the build, like 10m or 2.5b').setRequired(true)
        )
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const code = interaction.options.getString('code');

    /* ---------- check ---------- */
    if (sub === 'check') {
      return interaction.reply(priv(discounts.statusBox(code, discounts.find(code))));
    }

    /* ---------- give ---------- */
    if (sub === 'give') {
      if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

      const entry = discounts.find(code);
      if (!entry) return fail(interaction, 'That code is invalid.');
      if (entry.usedAt) return fail(interaction, 'That code was already used.');

      const user = interaction.options.getUser('user');
      if (user.bot) return fail(interaction, "You can't give a code to a bot.");

      try {
        await user.send(discounts.giftBox(entry));
      } catch {
        return fail(interaction, `I couldn't DM ${user}. Their DMs are closed.`);
      }

      discounts.giveTo(code, user.id);
      return interaction.reply(priv(box(`${discounts.TICK} Sent \`${entry.code}\` to ${user}.`)));
    }

    /* ---------- use ---------- */
    if (!discounts.canRedeem(interaction.member)) return fail(interaction, NO_PERMS);

    const entry = discounts.find(code);
    if (!entry) return interaction.reply(priv(discounts.statusBox(code, null)));
    if (entry.usedAt) return interaction.reply(priv(discounts.statusBox(code, entry)));

    const price = discounts.parsePrice(interaction.options.getString('price'));
    if (!price) return fail(interaction, 'Enter the build price like `10m`, `2.5b` or `5000000`.');

    const finalPrice = Math.max(1, Math.round((price * (100 - entry.percent)) / 100));
    const used = discounts.redeem(code, interaction.user.id, price, finalPrice);
    if (!used) return fail(interaction, 'That code was just used.');

    await interaction.reply(discounts.usedBox(used, price, finalPrice));

    if (used.ownerId) {
      const owner = await interaction.client.users.fetch(used.ownerId).catch(() => null);
      await owner?.send(discounts.usedDmBox(used, price, finalPrice)).catch(() => {});
    }
  },
};
