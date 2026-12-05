const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { profilePayload } = require('../utils/profile');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('voidscove')
    .setDescription("See your VoidsCove profile or someone else's")
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Whose profile to see (default you)')),

  async execute(interaction) {
    const target = interaction.options.getUser('user') || interaction.user;

    if (target.bot) {
      return interaction.reply({ content: 'Bots do not have a profile.', flags: MessageFlags.Ephemeral });
    }

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    return interaction.reply(profilePayload(target, member, interaction.user.id));
  },
};
