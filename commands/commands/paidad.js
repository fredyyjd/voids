const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, NO_PERMS } = require('../utils/reply');
const { homePayload } = require('../utils/paidAdsCenter');
const { priv } = require('../utils/box');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('paidad')
    .setDescription('Paid ads tools')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName('center').setDescription('Change prices, add packages and edit the paid ads panel')),

  async execute(interaction) {
    if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

    return interaction.reply(priv(homePayload(interaction.guild)));
  },
};
