const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const bl = require('../utils/blacklistStore');
const { fail } = require('../utils/reply');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unblacklist')
    .setDescription('Take someone off the blacklist and unban them')
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Who to unblacklist').setRequired(true)),

  async execute(interaction) {
    if (!bl.canUse(interaction.user.id, interaction.guild)) return fail(interaction, "You can't use this command.");

    const user = interaction.options.getUser('user');
    const had = bl.remove(user.id);

    await interaction.guild.members.unban(user.id, 'Removed from the blacklist').catch(() => {});

    return interaction.reply({
      content: had ? `✅ <@${user.id}> is off the blacklist and unbanned.` : `❌ <@${user.id}> wasn't blacklisted.`,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  },
};
