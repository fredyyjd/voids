const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, done, NO_PERMS } = require('../utils/reply');
const { postPanel } = require('../utils/paidAds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('adpanel')
    .setDescription('Post the paid ads panel in this channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),

  async execute(interaction) {
    if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

    try {
      await postPanel(interaction.channel);
    } catch (err) {
      console.error('[paid ads] could not post the panel:', err);
      return fail(interaction, "I couldn't post the panel here. Check I can send messages and attach files in this channel.");
    }

    return done(interaction, 'Paid ads panel posted. Use `/paidad center` to change prices and packages.');
  },
};
