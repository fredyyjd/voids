const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const levels = require('../utils/levels');
const { card } = require('../utils/ui');

const MEDALS = ['🥇', '🥈', '🥉'];
const num = (n) => Number(n).toLocaleString('en-US');

function boardPayload(viewerId) {
  const list = levels.ranking();
  const top = list.slice(0, 10);

  if (!top.length) return card({ header: ['## 🏆  Level Leaderboard', '-# Nobody has any XP yet.'] });

  const podium = top.slice(0, 3).map((e, i) => `${MEDALS[i]}  <@${e.id}>\n-# Level ${e.level}  ·  ${num(e.xp)} XP`);
  const rest = top.slice(3).map((e, i) => `**${i + 4}.**  <@${e.id}>  ·  Level ${e.level}  ·  ${num(e.xp)} XP`);

  const mine = levels.rankOf(viewerId);
  const footer = mine.place && mine.place > 10 ? `You are #${mine.place} of ${num(mine.total)}` : null;

  return card({
    header: ['## 🏆  Level Leaderboard', '-# Top 10 by total XP'],
    blocks: [podium.join('\n\n'), rest.length ? rest.join('\n') : null],
    footer,
  });
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('level')
    .setDescription('Levels and XP')
    .setDMPermission(false)
    .addSubcommand((s) => s.setName('lb').setDescription('See the level leaderboard'))
    .addSubcommand((s) =>
      s
        .setName('see')
        .setDescription("See your level or someone else's")
        .addUserOption((o) => o.setName('user').setDescription('Whose level to see (default you)'))
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'lb') {
      return interaction.reply({ ...boardPayload(interaction.user.id), allowedMentions: { parse: [] } });
    }

    const target = interaction.options.getUser('user') || interaction.user;
    if (target.bot) return interaction.reply({ content: 'Bots do not earn XP.', flags: MessageFlags.Ephemeral });

    return interaction.reply({ ...levels.statsPayload(target), allowedMentions: { parse: [] } });
  },
};
