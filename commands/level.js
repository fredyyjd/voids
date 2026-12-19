const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const economy = require('../utils/economy');
const levels = require('../utils/levels');
const { COLOR } = require('../utils/theme');

const MEDALS = ['🥇', '🥈', '🥉'];
const place = (i) => MEDALS[i] || `**${i + 1}.**`;
const num = (n) => Number(n).toLocaleString('en-US');

function seeEmbed(target) {
  const u = economy.peek(target.id);
  const xp = u.xp || 0;
  const { level, into, need } = levels.progressOf(xp);
  const { place: rank, total } = levels.rankOf(target.id);

  return new EmbedBuilder()
    .setColor(COLOR)
    .setAuthor({ name: `${target.displayName || target.username}'s Level`, iconURL: target.displayAvatarURL({ size: 64 }) })
    .setThumbnail(target.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `## Level ${level}`,
        `${levels.bar(into, need)}  **${num(into)}** / ${num(need)} XP`,
        '',
        `**Rank**  ·  ${rank ? `#${rank} of ${num(total)}` : 'Unranked'}`,
        `**Total XP**  ·  ${num(xp)}`,
        `**Next level**  ·  ${num(need - into)} XP to go`,
      ].join('\n')
    );
}

function boardEmbed(viewerId) {
  const list = levels.ranking();
  const top = list.slice(0, 10);

  const embed = new EmbedBuilder().setColor(COLOR).setTitle('🏆  Level Leaderboard');

  if (!top.length) return embed.setDescription('*Nobody has any XP yet.*');

  const lines = top.map((e, i) => `${place(i)}  <@${e.id}>  ·  Level **${e.level}**  ·  ${num(e.xp)} XP`);
  embed.setDescription(lines.join('\n'));

  const mine = levels.rankOf(viewerId);
  if (mine.place && mine.place > 10) embed.setFooter({ text: `You are #${mine.place} of ${num(mine.total)}` });

  return embed;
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
      return interaction.reply({ embeds: [boardEmbed(interaction.user.id)], allowedMentions: { parse: [] } });
    }

    const target = interaction.options.getUser('user') || interaction.user;
    if (target.bot) return interaction.reply({ content: 'Bots do not earn XP.', flags: MessageFlags.Ephemeral });

    return interaction.reply({ embeds: [seeEmbed(target)], allowedMentions: { parse: [] } });
  },
};
