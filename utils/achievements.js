const { EmbedBuilder } = require('discord.js');
const economy = require('./economy');
const { ACHIEVEMENT_REWARD, ACHIEVEMENT_CHANNEL_ID } = require('./economyConfig');

const MESSAGE_STEPS = [
  ['msgs_10', 10, 'Warming Up', 10],
  ['msgs_100', 25, 'Chatter', 10],
  ['msgs_200', 50, 'Regular', 10],
  ['msgs_300', 100, 'Talkative', 15],
  ['msgs_400', 200, 'Social Butterfly', 20],
  ['msgs_500', 350, 'Server Voice', 25],
  ['msgs_600', 500, 'Voice of the Void', 30],
  ['msgs_700', 1000, 'Unstoppable', 40],
  ['msgs_800', 2500, 'Chat Addict', 75],
  ['msgs_900', 5000, 'No Life', 150],
  ['msgs_1000', 10000, 'Touch Grass', 300],
  ['msgs_1100', 25000, 'Part of the Furniture', 600],
];

const COUNT_STEPS = [
  ['counts_3', 3, 'Getting Started', 10],
  ['counts_10', 5, 'Counting Rookie', 10],
  ['counts_25', 10, 'Number Cruncher', 10],
  ['counts_50', 25, 'Counting Pro', 15],
  ['counts_100', 50, 'Half Century', 20],
  ['counts_250', 100, 'Century Counter', 30],
  ['counts_500', 250, 'Math Wizard', 50],
  ['counts_1000', 500, 'Counting Legend', 100],
  ['counts_2000', 1000, 'Number Overlord', 200],
  ['counts_3000', 2500, 'Beyond Infinity', 400],
];

const LEVEL_STEPS = [
  ['level_5', 5, 'Fresh Blood', 15],
  ['level_10', 10, 'Getting Somewhere', 25],
  ['level_15', 15, 'Established', 35],
  ['level_20', 20, 'Veteran', 50],
  ['level_30', 30, 'Elite', 100],
  ['level_40', 40, 'Hardcore', 175],
  ['level_50', 50, 'Void Master', 300],
  ['level_75', 75, 'Mythic', 600],
  ['level_100', 100, 'Ascended', 1000],
];

const WEALTH_STEPS = [
  ['wealth_100', 100, 'Pocket Change', 10],
  ['wealth_500', 500, 'Saver', 25],
  ['wealth_1000', 1000, 'Stacked', 50],
  ['wealth_2500', 2500, 'High Roller', 100],
  ['wealth_5000', 5000, 'Void Baron', 200],
  ['wealth_10000', 10000, 'Untouchable', 400],
];

const BASE = [
  { key: 'first_message', stat: 'msgs', need: 1, group: 'Chat', icon: '💬', name: 'First Words', desc: 'Send your first message in the server', reward: ACHIEVEMENT_REWARD },
  ...MESSAGE_STEPS.map(([key, need, name, reward]) => ({
    key, stat: 'msgs', need, group: 'Chat', icon: '✉️', name, desc: `Send ${need.toLocaleString('en-US')} messages in the server`, reward,
  })),
  { key: 'first_count', stat: 'counts', need: 1, group: 'Counting', icon: '🔢', name: 'First Count', desc: 'Count your first number in the counting channel', reward: ACHIEVEMENT_REWARD },
  ...COUNT_STEPS.map(([key, need, name, reward]) => ({
    key, stat: 'counts', need, group: 'Counting', icon: '🔢', name, desc: `Count ${need.toLocaleString('en-US')} numbers in the counting channel`, reward,
  })),
  ...LEVEL_STEPS.map(([key, need, name, reward]) => ({
    key, stat: 'level', need, group: 'Levels', icon: '⭐', name, desc: `Reach level ${need}`, reward,
  })),
  ...WEALTH_STEPS.map(([key, need, name, reward]) => ({
    key, stat: 'wealth', need, group: 'Wealth', icon: '💰', name, desc: `Hold ${need.toLocaleString('en-US')} VB between your cash and bank`, reward,
  })),
];

const META = [
  { key: 'ach_10', need: 10, name: 'Collector', reward: 50 },
  { key: 'ach_20', need: 20, name: 'Trophy Hunter', reward: 100 },
  { key: 'ach_30', need: 30, name: 'Hall of Famer', reward: 200 },
  { key: 'ach_all', need: BASE.length, name: 'Completionist', reward: 1000 },
];

const ACHIEVEMENTS = [
  ...BASE,
  ...META.map((m) => ({
    key: m.key,
    stat: 'ach',
    need: m.need,
    group: 'Collection',
    icon: '🏅',
    name: m.name,
    desc: m.need === BASE.length ? 'Unlock every other achievement' : `Unlock ${m.need} other achievements`,
    reward: m.reward,
  })),
];

function statValue(u, stat) {
  if (stat === 'ach') return ACHIEVEMENTS.filter((a) => a.stat !== 'ach' && u.ach[a.key]).length;
  if (stat === 'level') return u.level || 0;
  if (stat === 'wealth') return economy.worthOf(u);
  return u[stat] || 0;
}

function unlock(userId, stat) {
  const u = economy.user(userId);
  const earned = [];

  const sweep = (name) => {
    for (const def of ACHIEVEMENTS) {
      if (def.stat !== name || u.ach[def.key] || statValue(u, name) < def.need) continue;
      u.ach[def.key] = Date.now();
      earned.push(def);
    }
  };

  sweep(stat);
  if (earned.length) sweep('ach');

  if (earned.length) {
    const total = earned.reduce((sum, def) => sum + def.reward, 0);
    const paid = economy.earn(userId, total);
    require('./vbLog').reward(userId, `Achievement${earned.length === 1 ? '' : 's'}: ${earned.map((d) => d.name).join(', ')}`, paid, economy.peek(userId).vb);
  }
  return earned;
}

function unlockedEmbed(user, def) {
  const reward = economy.scaled(user.id, def.reward);
  const u = economy.peek(user.id);
  const done = Object.keys(u.ach || {}).filter((k) => ACHIEVEMENTS.some((a) => a.key === k)).length;

  return new EmbedBuilder()
    .setColor(0xfacc15)
    .setAuthor({ name: 'Achievement Unlocked', iconURL: user.displayAvatarURL({ size: 64 }) })
    .setThumbnail(user.displayAvatarURL({ size: 256 }))
    .setDescription(
      [
        `## ${def.icon}  ${def.name}`,
        `<@${user.id}> ${def.desc.charAt(0).toLowerCase()}${def.desc.slice(1)}.`,
        '',
        `**Reward**  ·  +${economy.fmt(reward)}`,
        `**Progress**  ·  ${done} of ${ACHIEVEMENTS.length} unlocked`,
      ].join('\n')
    )
    .setTimestamp();
}

async function announce(fallback, user, defs) {
  const client = fallback.client;
  const fetched = await client.channels.fetch(ACHIEVEMENT_CHANNEL_ID).catch(() => null);
  const channel = fetched?.isTextBased?.() ? fetched : fallback;

  for (const def of defs) {
    await channel
      .send({
        embeds: [unlockedEmbed(user, def)],
        allowedMentions: { parse: [] },
      })
      .catch((err) => console.error('[achievements] could not announce:', err.message));
  }

  require('./achBoard').schedule(client);
}

module.exports = { ACHIEVEMENTS, statValue, unlock, announce, unlockedEmbed };
