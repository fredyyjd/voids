const { SlashCommandBuilder } = require('discord.js');
const { box } = require('../utils/box');
const { achievementBoard, vbBoard } = require('../utils/boards');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('achievements-lb')
    .setDescription('Leaderboards: most achievements and most VB')
    .setDMPermission(false),

  async execute(interaction) {
    return interaction.reply({
      ...box(['## 🏆  Leaderboards', achievementBoard(), vbBoard()]),
      allowedMentions: { parse: [] },
    });
  },
};
