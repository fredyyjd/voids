const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { remind } = require('../utils/ticketRemind');
const { box } = require('../utils/box');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('remind')
    .setDescription('DM the ticket owner a reminder')
    .setDMPermission(false)
    .addStringOption((o) => o.setName('note').setDescription('Anything to add').setMaxLength(500)),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guild, channel, member, client } = interaction;
    const result = await remind({ guild, channel, member, client, note: interaction.options.getString('note') });
    return interaction.editReply(box(`${result.ok ? '✅' : '❌'} ${result.text}`));
  },
};
