const { SlashCommandBuilder } = require('discord.js');
const { isAdmin } = require('../utils/permissions');
const { fail, NO_PERMS } = require('../utils/reply');
const { PANELS } = require('../utils/panelPosters');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Post a panel in this channel')
    .setDMPermission(false)
    .addStringOption((o) =>
      o
        .setName('type')
        .setDescription('Which panel to post')
        .setRequired(true)
        .addChoices(
          { name: 'Tickets', value: 'tickets' },
          { name: 'Services', value: 'services' },
          { name: 'Spawners', value: 'spawners' },
          { name: 'Applications', value: 'applications' },
          { name: 'Paid ads', value: 'ads' },
          { name: 'Are we legit', value: 'legit' },
          { name: 'Schematics', value: 'schematics' }
        )
    ),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) return fail(interaction, NO_PERMS);

    const post = PANELS[interaction.options.getString('type')];
    if (!post) return fail(interaction, 'That panel does not exist.');

    return post(interaction);
  },
};
