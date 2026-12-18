const { EmbedBuilder } = require('discord.js');
const economy = require('./economy');
const { ACHIEVEMENT_REWARD, ACHIEVEMENT_CHANNEL_ID } = require('./economyConfig');

// stat: which counter unlocks it (msgs = chat messages, counts = numbers counted)
// [key, how many it takes, name]. Keys never change so anything already unlocked stays unlocked.
const MESSAGE_STEPS = [
  ['msgs_10', 10, 'Warming Up'],
  ['msgs_100', 25, 'Chatter'],
  ['msgs_200', 50, 'Regular'],
  ['msgs_300', 100, 'Talkative'],
  ['msgs_400', 200, 'Social Butterfly'],
  ['msgs_500', 350, 'Server Voice'],
  ['msgs_600', 500, 'Voice of the Void'],
];
const COUNT_STEPS = [
  ['counts_3', 3, 'Getting Started'],
  ['counts_10', 5, 'Counting Rookie'],
  ['counts_25', 10, 'Number Cruncher'],
  ['counts_50', 25, 'Counting Pro'],
  ['counts_100', 50, 'Half Century'],
  ['counts_250', 100, 'Century Counter'],
  ['counts_500', 250, 'Math Wizard'],
  ['counts_1000', 500, 'Counting Legend'],
];

const ACHIEVEMENTS = [
  { key: 'first_message', stat: 'msgs', need: 1, group: 'Chat', icon: '💬', name: 'First Words', desc: 'Send your first message in the server' },
  ...MESSAGE_STEPS.map(([key, need, name]) => ({
    key, stat: 'msgs', need, group: 'Chat', icon: '✉️', name, desc: `Send ${need} messages in the server`,
  })),
  { key: 'first_count', stat: 'counts', need: 1, group: 'Counting', icon: '🔢', name: 'First Count', desc: 'Count your first number in the counting channel' },
  ...COUNT_STEPS.map(([key, need, name]) => ({
    key, stat: 'counts', need, group: 'Counting', icon: '🔢', name, desc: `Count ${need} numbers in the counting channel`,
  })),
];

// Call after raising a counter. Pays out and returns the achievements just unlocked.
function unlock(userId, stat) {
  const u = economy.user(userId);
  const earned = [];

  for (const def of ACHIEVEMENTS) {
    if (def.stat !== stat || u.ach[def.key] || (u[stat] || 0) < def.need) continue;
    u.ach[def.key] = Date.now();
    earned.push(def);
  }

  if (earned.length) {
    const paid = economy.earn(userId, earned.length * ACHIEVEMENT_REWARD);
    require('./vbLog').reward(userId, `Achievement${earned.length === 1 ? '' : 's'}: ${earned.map((d) => d.name).join(', ')}`, paid, economy.peek(userId).vb);
  }
  return earned;
}

function unlockedEmbed(user, def) {
  const reward = economy.scaled(user.id, ACHIEVEMENT_REWARD);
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

// Posts one embed per achievement in the achievements channel (no ping, just the embed),
// then moves the leaderboard back to the bottom of that channel.
// `fallback` is only used if the achievements channel cannot be reached.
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

module.exports = { ACHIEVEMENTS, unlock, announce, unlockedEmbed };
