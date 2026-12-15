const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const cfg = require('../utils/voidscoveConfig');
const economy = require('../utils/economy');
const { vbox } = require('../utils/box');
const voidscove = require('../utils/voidscove');
const vcWork = require('../utils/vcWork');
const vcGames = require('../utils/vcGames');
const { balancePayload } = require('../utils/vcBalance');
const { profilePayload } = require('../utils/profile');

// v!cove job, v!cove gamble, v!pay, v!bal, v!bank, v!profile and v!steal.
// Anything private (balance, bank, payments, steals) is answered in your DMs and the channel only says "check your DMs".

const PREFIX = 'v!';
const NO_PING = { parse: [], repliedUser: false };
const seen = new Set();

const idOf = (text) => (/^<@!?(\d{15,25})>$/.exec(text || '') || /^(\d{15,25})$/.exec(text || ''))?.[1] || null;

async function say(message, payload) {
  const sent = await message.reply({ ...payload, allowedMentions: NO_PING }).catch(() => null);
  return sent || message.channel.send({ ...payload, allowedMentions: { parse: [] } }).catch(() => null);
}

const fail = (message, text) => say(message, vbox(`❌  ${text}`));

async function notice(message, state) {
  if (state.noticed) return;
  state.noticed = true;
  await say(message, vbox(['## 📩  Check your DMs', 'To keep your info safe, I sent it to your DMs.']));
}

// Lets the slash-command code run from a normal message. Whatever it wants to show privately goes to DMs.
function adapter(message, { user = null, amount = null, type = null } = {}) {
  const state = { noticed: false };

  return {
    isPrefix: true,
    user: message.author,
    member: message.member,
    guild: message.guild,
    channel: message.channel,
    client: message.client,
    deferred: false,
    replied: false,
    options: {
      getUser: () => user,
      getNumber: () => amount,
      getString: () => type,
    },

    async reply(payload) {
      // The shared code already answers "Check your DMs" for payments, so only post that in the channel.
      if (JSON.stringify(payload).includes('Check your DMs')) return notice(message, state);

      const clean = { ...payload, flags: (payload.flags || 0) & ~MessageFlags.Ephemeral };
      const sent = await message.author.send(clean).then(() => true).catch(() => false);

      if (!sent) return say(message, vbox(['## ❌  I could not DM you', 'Open your DMs for this server and try again.']));
      return notice(message, state);
    },

    // A message cannot open a pop-up, so the PIN form comes with a button in your DMs.
    async showModal(modal) {
      const next = String(modal.data?.custom_id || 'vcv_pinset:bank').split(':')[1] || 'bank';
      const panel = vbox(['## 🔐  Set your bank PIN', 'You need a PIN before you can use the bank or pay people. Press the button to pick one. Nobody else sees it.'], {
        rows: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`vcv_setpin:${next}`).setLabel('Set my PIN').setEmoji('🔐').setStyle(ButtonStyle.Success))],
      });

      const sent = await message.author.send(panel).then(() => true).catch(() => false);
      if (!sent) return say(message, vbox(['## ❌  I could not DM you', 'Open your DMs for this server and try again.']));
      return notice(message, state);
    },

    // Used by startPay once the confirmation is in your DMs.
    prefixNotice: () => notice(message, state),
  };
}

async function sendPrivate(message, payload) {
  const state = { noticed: false };
  const sent = await message.author.send(payload).then(() => true).catch(() => false);
  if (!sent) return say(message, vbox(['## ❌  I could not DM you', 'Open your DMs for this server and try again.']));
  return notice(message, state);
}

/* ---------- commands ---------- */

const COMMANDS = {
  async bal(message) {
    return sendPrivate(message, balancePayload(message.author));
  },

  async bank(message) {
    return voidscove.openBank(adapter(message));
  },

  async pay(message, args) {
    const targetId = idOf(args[0]);
    const amount = Number(String(args[1] || '').replace(/,/g, ''));

    if (!targetId || !(amount > 0)) return fail(message, 'Use it like this: `v!pay @user 50`');

    const target = await message.client.users.fetch(targetId).catch(() => null);
    if (!target) return fail(message, 'I could not find that person.');

    return voidscove.startPay(adapter(message, { user: target, amount }));
  },

  async steal(message, args) {
    const targetId = idOf(args[0]);
    const type = String(args[1] || '').toLowerCase();

    if (!targetId || !['cash', 'bank'].includes(type)) return fail(message, 'Use it like this: `v!steal @user cash` or `v!steal @user bank`');

    const target = await message.client.users.fetch(targetId).catch(() => null);
    if (!target) return fail(message, 'I could not find that person.');

    return voidscove.steal(adapter(message, { user: target, type }));
  },

  async profile(message, args) {
    const targetId = idOf(args[0]) || message.author.id;
    const user = await message.client.users.fetch(targetId).catch(() => null);

    if (!user) return fail(message, 'I could not find that person.');
    if (user.bot) return fail(message, 'Bots do not have a profile.');

    const member = await message.guild.members.fetch(user.id).catch(() => null);
    return say(message, profilePayload(user, member, message.author.id));
  },

  async cove(message, args) {
    if (message.channelId !== cfg.JOBS_CHANNEL_ID) {
      const sent = await say(message, vbox(['## 🛖  Wrong channel', `Jobs and gambling only work in <#${cfg.JOBS_CHANNEL_ID}>.`]));
      setTimeout(() => {
        message.delete().catch(() => {});
        sent?.delete?.().catch(() => {});
      }, 8000).unref?.();
      return null;
    }

    const sub = String(args[0] || '').toLowerCase();
    const userId = message.author.id;

    if (['job', 'jobs', 'work'].includes(sub)) {
      if (!args[1]) return say(message, vcWork.jobsPanel(userId));

      const key = vcWork.findJob(args.slice(1).join(' '));
      if (!key) return fail(message, `I do not know that job. Run \`v!cove job\` to see them all.`);

      return say(message, vcWork.shift(userId, key).payload);
    }

    if (['gamble', 'bet', 'casino'].includes(sub)) {
      const { bet, error } = vcGames.parseBet(args[1], userId);
      if (error) return fail(message, error);
      return say(message, vcGames.gamblePanel(userId, bet));
    }

    return say(
      message,
      vbox([
        '## 🛖  Voidscove Jobs and Casino',
        [
          '`v!cove job`  ·  pick a job and work a shift (up to 50 VB, one a day)',
          '`v!cove job miner`  ·  start a job straight away',
          '`v!cove gamble 50`  ·  bet VB, then pick Blackjack, Coin Flip or Roulette',
        ].join('\n'),
        '-# Also: `v!bal`, `v!bank`, `v!pay @user 50`, `v!steal @user cash`, `v!profile`',
      ])
    );
  },
};

COMMANDS.balance = COMMANDS.bal;

async function handle(message) {
  if (!message.guild || !message.author || message.author.bot || message.webhookId || message.system) return;

  const raw = message.content || '';
  if (raw.slice(0, PREFIX.length).toLowerCase() !== PREFIX) return;

  const [name, ...args] = raw.slice(PREFIX.length).trim().split(/\s+/);
  const run = COMMANDS[String(name || '').toLowerCase()];
  if (!run) return;

  if (seen.has(message.id)) return;
  seen.add(message.id);
  setTimeout(() => seen.delete(message.id), 60000).unref?.();

  await run(message, args);
}

module.exports = {
  name: 'voidscovePrefix',

  register(client) {
    client.on('messageCreate', (message) => {
      handle(message).catch((err) => console.error('[voidscove prefix] error:', err));
    });
  },
};
