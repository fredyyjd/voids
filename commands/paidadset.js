// commands/paidadset.js — /paidadset
// Lang: Node.js / discord.js v14   Target: voids gaming-bot

const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { homePayload } = require('../utils/paidAdSet');

const ALLOWED_ROLE = '1556155185850753126';

module.exports = {
  data: new SlashCommandBuilder()
    .setName('paidadset')
    .setDescription('Manage paid ad channels')
    .setDMPermission(false),

  async execute(interaction) {
    if (!interaction.member.roles.cache.has(ALLOWED_ROLE)) {
      return interaction.reply({ content: "You don't have permission to use this.", flags: MessageFlags.Ephemeral });
    }

    return interaction.reply({
      ...homePayload(interaction.guild),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
  },
};
