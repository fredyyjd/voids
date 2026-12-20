const { SlashCommandBuilder } = require('discord.js');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, done, NO_PERMS } = require('../utils/reply');
const { parseAmount, formatAmount, adjustTotal, MAX_COUNTED_PRIZE } = require('../utils/giveawayTotal');

const MAX_REMOVE = 1000e12;

const amountOption = (o) => o.setName('amount').setDescription('Like 500m, 2b or 1t').setRequired(true);

module.exports = {
  data: new SlashCommandBuilder()
    .setName('gwcount')
    .setDescription('Change the giveaway total')
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName('add').setDescription('Add to the total (30b max)').addStringOption(amountOption))
    .addSubcommand((sub) =>
      sub.setName('remove').setDescription('Take away from the total (1000t max)').addStringOption(amountOption)
    ),

  async execute(interaction) {
    if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

    const sub = interaction.options.getSubcommand();
    const parsed = parseAmount(interaction.options.getString('amount'));

    if (!parsed || parsed.rest) return fail(interaction, 'Enter an amount like `500m`, `2b` or `1t`.');

    if (sub === 'add' && parsed.value > MAX_COUNTED_PRIZE) return fail(interaction, 'You can add 30b at most.');
    if (sub === 'remove' && parsed.value > MAX_REMOVE) return fail(interaction, 'You can remove 1000t at most.');

    const total = adjustTotal(interaction.client, interaction.guildId, sub === 'add' ? parsed.value : -parsed.value);
    if (total === null) return fail(interaction, 'Run `/gw total` first to make the total channel.');

    return done(
      interaction,
      `${sub === 'add' ? 'Added' : 'Removed'} **${formatAmount(parsed.value)}**. Total given is now **${formatAmount(total)}**.`
    );
  },
};
