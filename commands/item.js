const { SlashCommandBuilder } = require('discord.js');
const { panelPayload } = require('../utils/shopCart');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, done, NO_PERMS } = require('../utils/reply');
const { prizeChoices, buildModal } = require('../utils/shopGiveawayFlow');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('item')
    .setDescription('Spend your VB')
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName('shop').setDescription('Post the item shop in this channel (max perms)'))
    .addSubcommand((sub) =>
      sub
        .setName('giveaway')
        .setDescription('Giveaway VB or shop items')
        .addStringOption((o) =>
          o
            .setName('prize')
            .setDescription('What the winners get')
            .setRequired(true)
            .addChoices(...prizeChoices())
        )
    ),

  async execute(interaction) {
    if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

    if (interaction.options.getSubcommand() === 'giveaway') {
      return interaction.showModal(buildModal(interaction.options.getString('prize')));
    }

    await interaction.channel.send(panelPayload());
    return done(interaction, 'Posted the item shop.');
  },
};
