const { SlashCommandBuilder } = require('discord.js');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, NO_PERMS } = require('../utils/reply');
const { priv, box } = require('../utils/box');
const discounts = require('../utils/discounts');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('discount')
    .setDescription('Discount codes')
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('gen')
        .setDescription('Make a one-time discount code (sent to your DMs)')
        .addIntegerOption((o) =>
          o
            .setName('percent')
            .setDescription(`How much off, ${discounts.MIN_PERCENT} to ${discounts.MAX_PERCENT}`)
            .setMinValue(discounts.MIN_PERCENT)
            .setMaxValue(discounts.MAX_PERCENT)
            .setRequired(true)
        )
    ),

  async execute(interaction) {
    if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

    const percent = interaction.options.getInteger('percent');
    const entry = discounts.generate(percent, interaction.user.id);

    try {
      await interaction.user.send(discounts.generatedBox(entry));
      return interaction.reply(priv(box(`${discounts.TICK} Made a **${percent}% off** code. Check your DMs.`)));
    } catch {
      return interaction.reply(
        priv(box([`${discounts.CROSS} I couldn't DM you, so here it is:`, `\`${entry.code}\`  ·  ${percent}% off`]))
      );
    }
  },
};
