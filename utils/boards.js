const economy = require('./economy');
const { ITEMS } = require('./economyConfig');

const MEDALS = ['🥇', '🥈', '🥉'];
const place = (i) => MEDALS[i] || `**${i + 1}.**`;

const badgesOf = (keys) =>
  (keys || [])
    .filter((k) => ITEMS[k])
    .map((k) => ITEMS[k].emoji)
    .slice(0, 6)
    .join('');

function achievementBoard() {
  const { ACHIEVEMENTS } = require('./achievements'); // loaded here to avoid a require loop
  const top = economy.topByAchievements(10);

  if (!top.length) return ['### 🏆  Achievements', '*Nobody has unlocked an achievement yet.*'].join('\n');

  const lines = top.map((e, i) => `${place(i)}  <@${e.id}>  ·  **${e.achievements}** / ${ACHIEVEMENTS.length}`);
  return ['### 🏆  Achievements', ...lines].join('\n');
}

function vbBoard() {
  const top = economy.topByVb(10);

  if (!top.length) return ['### 💰  Richest', '*Nobody has any VB yet.*'].join('\n');

  const lines = top.map((e, i) => {
    const badges = badgesOf(e.badges);
    return `${place(i)}  <@${e.id}>${badges ? `  ${badges}` : ''}  ·  **${economy.fmt(e.vb)}**`;
  });

  return ['### 💰  Richest  ·  cash + bank', ...lines, '-# See anyone\'s profile with `/voidscove profile`.'].join('\n');
}

module.exports = { achievementBoard, vbBoard };
