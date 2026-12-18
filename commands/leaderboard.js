const { SlashCommandBuilder } = require('discord.js');
const { vbox: box } = require('../utils/box');
const { achievementBoard, vbBoard } = require('../utils/boards');
const vouchTracker = require('../utils/vouchTracker');

const MEDALS = ['🥇', '🥈', '🥉'];

function vouchBoard() {
  const top = vouchTracker.leaderboard().slice(0, 10);

  if (!top.length) return ['### 🤝  Vouches', '*Nobody has any vouches yet.*'].join('\n');

  const lines = top.map(
    (row, i) => `${MEDALS[i] || `**${i + 1}.**`}  <@${row.userId}>  ·  **${row.count}** vouch${row.count === 1 ? '' : 'es'}`
  );

  return ['### 🤝  Vouches', ...lines].join('\n');
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('See the leaderboards')
    .setDMPermission(false)
    .addStringOption((o) =>
      o
        .setName('type')
        .setDescription('Which leaderboard (default all of them)')
        .addChoices(
          { name: 'All', value: 'all' },
          { name: 'Vouches', value: 'vouches' },
          { name: 'Achievements', value: 'achievements' },
          { name: 'VB', value: 'vb' }
        )
    ),

  async execute(interaction) {
    const type = interaction.options.getString('type') || 'all';

    const parts = ['## 🏆  Leaderboards\n-# The best of VoidsCove, live.'];
    if (type === 'all' || type === 'vouches') parts.push(vouchBoard());
    if (type === 'all' || type === 'achievements') parts.push(achievementBoard());
    if (type === 'all' || type === 'vb') parts.push(vbBoard());

    return interaction.reply({ ...box(parts), allowedMentions: { parse: [] } });
  },
};
