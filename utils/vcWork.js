const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const economy = require('./economy');
const cfg = require('./voidscoveConfig');
const vbLog = require('./vbLog');
const { vbox: vcBox, priv } = require('./box');

const fmt = economy.fmt;
const stamp = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const between = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Every job pays at most WORK.maxPay (50). The harder the job feels, the wider the range.
const JOBS = {
  miner: {
    name: 'Void Miner',
    emoji: '⛏️',
    min: 22,
    max: 45,
    blurb: 'Dig the dark for glowing ore.',
    shifts: [
      'You swung your pickaxe through the dark and cracked open a vein of glowing ore.',
      'Hours in the tunnels, one lucky crystal. The foreman paid up on the spot.',
      'A tunnel groaned behind you, but the ore in your cart was worth every step.',
    ],
  },
  fisher: {
    name: 'Deep Fisher',
    emoji: '🎣',
    min: 18,
    max: 40,
    blurb: 'Cast a line into the void lake.',
    shifts: [
      'Something huge tugged the line all morning. It turned out to be worth a lot at the market.',
      'The lake was quiet until sunset, then you pulled in a net full of silver fish.',
      'You reeled in an old chest instead of a fish. The dockmaster bought it off you.',
    ],
  },
  builder: {
    name: 'Master Builder',
    emoji: '🧱',
    min: 25,
    max: 50,
    blurb: 'Raise walls for the cove.',
    shifts: [
      'You finished a whole watchtower before lunch and the client tipped you for the speed.',
      'Blueprint, blocks, done. Nothing out of line and the owner noticed.',
      'You laid the last stone of a grand arch while the crowd watched.',
    ],
  },
  courier: {
    name: 'Cove Courier',
    emoji: '📦',
    min: 12,
    max: 34,
    blurb: 'Deliver parcels across the island.',
    shifts: [
      'Fourteen parcels, zero broken. The post office slid some extra your way.',
      'You took a shortcut over the rooftops and beat the delivery clock.',
      'A rush order came in at closing time. You made it with seconds to spare.',
    ],
  },
  chef: {
    name: 'Night Chef',
    emoji: '🍳',
    min: 15,
    max: 38,
    blurb: 'Cook for the late crowd.',
    shifts: [
      'The dinner rush hit all at once and you plated every order hot.',
      'Your secret sauce sold out in an hour. The owner asked for the recipe.',
      'A food critic walked in and left a tip with a smile.',
    ],
  },
  farmer: {
    name: 'Moon Farmer',
    emoji: '🌾',
    min: 14,
    max: 36,
    blurb: 'Tend crops that grow after dark.',
    shifts: [
      'The moonbloom crop came in early and the buyers fought over it.',
      'You harvested till the stars came out. A full cart, a full purse.',
      'Rain at the right moment doubled the yield this week.',
    ],
  },
  guard: {
    name: 'Night Guard',
    emoji: '🛡️',
    min: 16,
    max: 42,
    blurb: 'Keep watch while the cove sleeps.',
    shifts: [
      'You caught a thief on the docks before he reached the vault. The reward was generous.',
      'A long quiet night, then a fire. You put it out and got hazard pay.',
      'Nothing got past your lantern tonight. Easy money.',
    ],
  },
  scavenger: {
    name: 'Void Scavenger',
    emoji: '🕳️',
    min: 5,
    max: 50,
    blurb: 'High risk, high reward. Anything can wash up.',
    shifts: [
      'You sifted through the wreckage and found something a collector really wanted.',
      'Most of it was junk. One piece was not.',
      'The tide brought in a sealed crate. Lucky you were first on the beach.',
    ],
  },
};

const keys = Object.keys(JOBS);

function findJob(input) {
  const text = String(input || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!text) return null;
  return (
    keys.find((k) => k === text) ||
    keys.find((k) => JOBS[k].name.toLowerCase().replace(/[^a-z]/g, '').includes(text)) ||
    keys.find((k) => k.startsWith(text)) ||
    null
  );
}

const readyAt = (userId) => {
  const last = economy.peek(userId).vc.lastWork || 0;
  return last + cfg.WORK.cooldownMs;
};

function jobsPanel(userId, notice = null) {
  const at = readyAt(userId);
  const wait = at - Date.now();
  const v = economy.peek(userId).vc;

  const lines = keys.map((k) => `${JOBS[k].emoji}  **${JOBS[k].name}**  ·  ${JOBS[k].min}–${JOBS[k].max} VB\n-# ${JOBS[k].blurb}`);

  const parts = [
    `## 🛖  Voidscove Jobs\n-# Pick a job and work a shift. You can earn up to **${cfg.WORK.maxPay} VB** and get one shift every ${Math.round(cfg.WORK.cooldownMs / 3600000)} hours.`,
  ];

  if (notice) parts.push(`> ${notice}`);

  parts.push(wait > 0 ? `⏳  **Next shift** ${stamp(at)}` : '✅  **Your shift is ready.** Pick a job below.');
  parts.push(lines.join('\n\n'));
  parts.push(`-# 🛠️ ${v.worked || 0} shifts worked  ·  🔥 ${v.workStreak || 0} day streak  ·  Feeling lucky? Try \`v!cove gamble <amount>\``);

  const button = (key) =>
    new ButtonBuilder()
      .setCustomId(`vcv_w:${key}:${userId}`)
      .setLabel(JOBS[key].name)
      .setEmoji(JOBS[key].emoji)
      .setStyle(wait > 0 ? ButtonStyle.Secondary : ButtonStyle.Success);

  const rows = [];
  for (let i = 0; i < keys.length; i += 4) rows.push(new ActionRowBuilder().addComponents(...keys.slice(i, i + 4).map(button)));

  return vcBox(parts, { rows });
}

function shift(userId, key) {
  const job = JOBS[key];
  if (!job) return { ok: false, payload: vcBox('❌  That job does not exist.') };

  const at = readyAt(userId);
  if (at > Date.now()) {
    return {
      ok: false,
      payload: vcBox([`## ⏳  Your shift is over`, `You already worked today. Your next shift is ${stamp(at)}.\n-# Come back then and pick any job.`]),
    };
  }

  const u = economy.user(userId);
  const v = u.vc;
  const now = Date.now();
  const cooldown = cfg.WORK.cooldownMs;

  let pay = between(job.min, job.max);
  let tip = 0;

  if (Math.random() < 0.12 && pay < cfg.WORK.maxPay) {
    tip = Math.min(between(3, 10), cfg.WORK.maxPay - pay);
    pay += tip;
  }

  pay = Math.min(pay, cfg.WORK.maxPay);

  v.workStreak = v.lastWork && now - v.lastWork < cooldown * 2 ? (v.workStreak || 0) + 1 : 1;
  v.worked = (v.worked || 0) + 1;
  v.workEarned = Math.round(((v.workEarned || 0) + pay) * 10) / 10;
  v.lastWork = now;
  economy.addVb(userId, pay);

  const balance = economy.peek(userId).vb;

  vbLog.log('work', {
    title: `${job.name} shift`,
    user: userId,
    lines: [
      `${job.emoji}  **Job**  ·  ${job.name}`,
      `💰  **Earned**  ·  +${fmt(pay)}${tip ? `  (includes a ${fmt(tip)} tip)` : ''}`,
      `💵  **Cash after**  ·  ${fmt(balance)}`,
      `🔥  **Streak**  ·  ${v.workStreak} day${v.workStreak === 1 ? '' : 's'}  ·  🛠️ ${v.worked} shifts`,
    ],
  });

  return {
    ok: true,
    payload: vcBox([
      `## ${job.emoji}  ${job.name}  ·  shift complete`,
      `> ${pick(job.shifts)}`,
      [
        `💰  **Earned**  ·  +${fmt(pay)}${tip ? `  *(includes a ${fmt(tip)} tip)*` : ''}`,
        `👛  **Cash now**  ·  ${fmt(balance)}`,
        `🔥  **Streak**  ·  ${v.workStreak} day${v.workStreak === 1 ? '' : 's'}   ·   🛠️ **Shifts**  ·  ${v.worked}`,
      ].join('\n'),
      `-# Next shift ${stamp(now + cooldown)}`,
    ]),
  };
}

async function handle(interaction) {
  const [, key, ownerId] = interaction.customId.split(':');

  if (interaction.user.id !== ownerId) {
    return interaction.reply(priv(vcBox('❌  That job board is not yours. Run `v!cove job` to get your own.')));
  }

  const result = shift(interaction.user.id, key);
  return interaction.update(result.ok ? result.payload : jobsPanel(interaction.user.id, result.ok ? null : '⏳ You already worked today.'));
}

// The text stuck to the bottom of the jobs channel.
function stickyText() {
  return [
    '🛖 **Voidscove Jobs** 🔧',
    '',
    '**Commands**',
    '`v!cove job` · pick a job and work a shift (earn up to 50 VB, one shift a day)',
    '`v!cove job <name>` · jump straight into a job, for example `v!cove job miner`',
    '`v!cove gamble <amount>` · bet VB and pick Blackjack, Coin Flip or Roulette',
    '',
    `**Jobs:** ${keys.map((k) => `${JOBS[k].emoji} ${k}`).join('  ·  ')}`,
    '',
    '*Only works in this channel. Check your cash with `v!bal`, your bank with `v!bank` and pay people with `v!pay @user <amount>`.*',
  ].join('\n');
}

module.exports = { JOBS, findJob, jobsPanel, shift, handle, stickyText };
