const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const economy = require('./economy');
const { card } = require('./ui');

const LEVEL_CHANNEL_ID = '1583653288719548466';

const XP_MIN = 15;
const XP_MAX = 25;
const COOLDOWN_MS = 60 * 1000;
const MIN_CHARS = 3;
const PREFIX = 'v!';

const needFor = (level) => 5 * level * level + 50 * level + 100;

const totalFor = (level) => {
  if (level <= 0) return 0;
  const l = level;
  return (5 * (l - 1) * l * (2 * l - 1)) / 6 + (50 * l * (l - 1)) / 2 + 100 * l;
};

function progressOf(xp) {
  let level = 0;
  let left = Math.max(0, Math.floor(xp));
  while (left >= needFor(level)) {
    left -= needFor(level);
    level += 1;
  }
  return { level, into: left, need: needFor(level) };
}

const cleanText = (text) =>
  String(text || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/<(?:@[!&]?|#)\d+>/g, ' ')
    .replace(/<a?:\w+:\d+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const bar = (value, total, size = 12) => {
  const filled = Math.round((Math.min(value, total) / Math.max(total, 1)) * size);
  return `${'▰'.repeat(filled)}${'▱'.repeat(size - filled)}`;
};

function ranking() {
  return economy
    .allUsers()
    .map(([id, u]) => ({ id, xp: u.xp || 0, level: u.level || 0 }))
    .filter((e) => e.xp > 0)
    .sort((a, b) => b.xp - a.xp);
}

function rankOf(id) {
  const list = ranking();
  const index = list.findIndex((e) => e.id === id);
  return { place: index === -1 ? null : index + 1, total: list.length };
}

const num = (n) => Math.floor(Number(n) || 0).toLocaleString('en-US');
const INFO_PREFIX = 'lvl_info:';

function statsPayload(user, { ephemeral = false, detailed = false } = {}) {
  const u = economy.peek(user.id);
  const xp = u.xp || 0;
  const { level, into, need } = progressOf(xp);
  const { place, total } = rankOf(user.id);
  const percent = Math.floor((into / need) * 100);
  const name = user.displayName || user.username;

  const blocks = [
    [`### Level ${level}`, `${bar(into, need, 14)}  **${percent}%**`, `-# ${num(into)} / ${num(need)} XP this level`],
    [
      `**Rank**  ·  ${place ? `#${place} of ${num(total)}` : 'Unranked'}`,
      `**Total XP**  ·  ${num(xp)}`,
      `**To level ${level + 1}**  ·  ${num(need - into)} XP`,
    ],
  ];

  if (detailed) {
    blocks.push([
      `**This level**  ·  ${num(into)} of ${num(need)} XP`,
      `**Level ${level + 1} starts at**  ·  ${num(totalFor(level + 1))} total XP`,
      `**Messages sent**  ·  ${num(u.msgs)}`,
      `**XP per message**  ·  ${XP_MIN} to ${XP_MAX}, once a minute`,
      `**About**  ·  ${num(Math.ceil((need - into) / ((XP_MIN + XP_MAX) / 2)))} more messages to level up`,
    ]);
  }

  return card({
    header: [`## ⭐  ${name}`, `-# Level and XP`],
    thumb: user.displayAvatarURL({ size: 128 }),
    blocks,
    ephemeral,
  });
}

function levelUpPayload(user, previous, level) {
  return card({
    top: `<@${user.id}>`,
    header: [`## 🎉  Level up!`, `<@${user.id}> you have reached **level ${level}**`],
    thumb: user.displayAvatarURL({ size: 128 }),
    blocks: [[`### Level ${previous}  ➜  Level ${level}`, '**GG**']],
    rows: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${INFO_PREFIX}${user.id}`).setLabel('More Info').setEmoji('ℹ️').setStyle(ButtonStyle.Primary)
      ),
    ],
  });
}

async function announceLevel(client, user, previous, level) {
  const fetched = await client.channels.fetch(LEVEL_CHANNEL_ID).catch(() => null);
  if (!fetched?.isTextBased?.()) return;

  await fetched
    .send({ ...levelUpPayload(user, previous, level), allowedMentions: { users: [user.id] } })
    .catch((err) => console.error('[levels] could not announce level up:', err.message));
}

async function handleMessage(message) {
  if (!message.guild || !message.author || message.author.bot || message.webhookId || message.system) return;
  if (message.type !== 0 && message.type !== 19) return;
  if ((message.content || '').toLowerCase().startsWith(PREFIX)) return;

  const text = cleanText(message.content);
  if (text.length < MIN_CHARS) return;

  const u = economy.user(message.author.id);
  const now = Date.now();
  const normalized = text.toLowerCase().slice(0, 60);

  u.xp = u.xp || 0;
  u.level = u.level || 0;

  if (now - (u.xpAt || 0) < COOLDOWN_MS) return;
  if (u.xpLast === normalized) return;

  u.xpAt = now;
  u.xpLast = normalized;
  u.xp += XP_MIN + Math.floor(Math.random() * (XP_MAX - XP_MIN + 1));
  economy.touch();

  const achievements = require('./achievements');
  let unlocked = achievements.unlock(message.author.id, 'wealth');

  const reached = progressOf(u.xp).level;
  if (reached > u.level) {
    const previous = u.level;
    u.level = reached;
    economy.touch();
    await announceLevel(message.client, message.author, previous, reached);
    unlocked = unlocked.concat(achievements.unlock(message.author.id, 'level'));
  }

  if (unlocked.length) await achievements.announce(message.channel, message.author, unlocked);
}

module.exports = { INFO_PREFIX, statsPayload, LEVEL_CHANNEL_ID, needFor, totalFor, progressOf, ranking, rankOf, bar, handleMessage };
