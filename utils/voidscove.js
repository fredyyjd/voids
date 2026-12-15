const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const economy = require('./economy');
const cfg = require('./voidscoveConfig');
const { vbox: box, priv } = require('./box');
const vbLog = require('./vbLog');

const fmt = economy.fmt;
const round1 = (n) => Math.round(n * 10) / 10;
const rand = (min, max) => min + Math.random() * (max - min);
const stamp = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const NO_PINGS = { parse: [] };

const PROT = {
  bank: { field: 'protBank', ask: 'askBank', used: 'usedBank', name: 'Bank Protection', emoji: '🛡️' },
  cash: { field: 'protCash', ask: 'askCash', used: 'usedCash', name: 'Cash Protection', emoji: '💵' },
};

const vcOf = (id) => economy.user(id).vc; // creates the record, use when writing
const vcPeek = (id) => economy.peek(id).vc; // read only

const row = (...components) => new ActionRowBuilder().addComponents(...components);
const btn = (id, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style);

const FORGOT = `Forgot it? Go to <#${cfg.PIN_CHANNEL_ID}> and press **Reset here**.`;

const bad = (text) => priv(box(`❌ ${text}`));

/* ---------- protection state ---------- */

// 'active', 'pending' (waiting for the monthly yes / no) or 'none'.
function protState(id, type) {
  const v = vcPeek(id);
  const p = PROT[type];
  const ends = v[p.field];
  if (!ends) return 'none';
  if (ends > Date.now()) return 'active';
  return v[p.ask] ? 'pending' : 'none';
}

const cooldownMs = (id) => Math.max(0, cfg.STEAL.cooldownDays - vcPeek(id).cdLevel) * 24 * 60 * 60 * 1000;

/* ---------- PIN ---------- */

function checkPin(id, input) {
  const v = vcOf(id);

  if (v.lockUntil > Date.now()) {
    return { ok: false, msg: `🔒 Too many wrong PINs. Try again ${stamp(v.lockUntil)}.\n-# ${FORGOT}` };
  }

  if (v.pin && String(input).trim() === String(v.pin)) {
    if (v.pinFails) {
      v.pinFails = 0;
      economy.touch();
    }
    return { ok: true };
  }

  v.pinFails += 1;

  if (v.pinFails >= cfg.MAX_PIN_TRIES) {
    v.pinFails = 0;
    v.lockUntil = Date.now() + cfg.LOCK_MS;
    economy.touch();
    return { ok: false, msg: `🔒 Wrong PIN too many times. Locked until ${stamp(v.lockUntil)}.\n-# ${FORGOT}` };
  }

  economy.touch();
  return { ok: false, msg: `Wrong PIN. ${cfg.MAX_PIN_TRIES - v.pinFails} ${cfg.MAX_PIN_TRIES - v.pinFails === 1 ? 'try' : 'tries'} left.\n-# ${FORGOT}` };
}

const pinRow = (id, label) =>
  new ActionRowBuilder().addComponents(
    new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label)
      .setStyle(TextInputStyle.Short)
      .setMinLength(cfg.PIN_LENGTH)
      .setMaxLength(cfg.PIN_LENGTH)
      .setPlaceholder('1234')
      .setRequired(true)
  );

const pinSetupModal = (next) =>
  new ModalBuilder()
    .setCustomId(`vcv_pinset:${next}`)
    .setTitle('Set your bank PIN')
    .addComponents(pinRow('pin', `Choose a ${cfg.PIN_LENGTH}-digit PIN`), pinRow('pin2', 'Type it again to confirm'));

const moneyModal = (mode) =>
  new ModalBuilder()
    .setCustomId(`vcv_m:${mode}`)
    .setTitle(mode === 'dep' ? 'Deposit into your bank' : 'Withdraw from your bank')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('amount').setLabel('Amount (or type all)').setStyle(TextInputStyle.Short).setPlaceholder('50').setRequired(true).setMaxLength(12)
      ),
      pinRow('pin', 'Your PIN')
    );

const payPinModal = (payId) =>
  new ModalBuilder().setCustomId(`vcv_paypin:${payId}`).setTitle('Confirm with your PIN').addComponents(pinRow('pin', 'Your PIN'));

function parseAmount(raw, max) {
  const clean = String(raw).trim().toLowerCase().replace(/,/g, '');
  if (clean === 'all') return round1(max);
  const n = Number(clean);
  if (!Number.isFinite(n) || n <= 0) return null;
  return round1(n);
}

/* ---------- alerts ---------- */

async function dm(client, userId, payload) {
  try {
    const user = await client.users.fetch(userId);
    await user.send(payload);
    return true;
  } catch {
    return false;
  }
}

// Warnings and "you got paid" messages. Skipped when the person muted alerts.
async function alert(client, userId, lines) {
  if (vcPeek(userId).muted) return;
  await dm(client, userId, box(lines, { rows: [row(btn('vcv_mute', 'Mute alerts', '🔕'))] }));
}

/* ---------- bank panel ---------- */

function protLine(userId, type) {
  const p = PROT[type];
  const state = protState(userId, type);
  const ends = vcPeek(userId)[p.field];

  if (state === 'active') return `${p.emoji}  **${p.name}**  ·  on, until ${stamp(ends, 'D')}`;
  if (state === 'pending') return `${p.emoji}  **${p.name}**  ·  waiting for you to renew in your DMs`;
  return `${p.emoji}  **${p.name}**  ·  off`;
}

function bankPayload(userId, notice = null) {
  const u = economy.peek(userId);
  const v = u.vc;

  const parts = ['## 🏦  VoidsCove Bank\n-# Your VB is safest in the bank. Deposits and withdrawals need your PIN.'];

  if (notice) parts.push(`> ${notice}`);

  parts.push(
    [
      `💵  **Cash**  ·  **${fmt(u.vb)}**`,
      `-# On you. A thief who wins can take up to ${Math.round(cfg.STEAL.cashMax * 100)}% of it.`,
      '',
      `🏦  **Bank**  ·  **${fmt(v.bank)}**`,
      `-# Needs a Bank Hack Kit to hit, and they only get up to ${Math.round(cfg.STEAL.bankMax * 100)}%.`,
      '',
      `✨  **Total**  ·  **${fmt(u.vb + v.bank)}**`,
    ].join('\n'),
    ['### 🛡️  Protection', protLine(userId, 'bank'), protLine(userId, 'cash'), `🔔  **Alerts**  ·  ${v.muted ? 'muted' : 'on'}`].join('\n'),
    `-# Forgot your PIN? Go to <#${cfg.PIN_CHANNEL_ID}> and press Reset here.`
  );

  return box(parts, {
    rows: [
      row(
        btn('vcv_dep', 'Deposit', '📥', ButtonStyle.Success),
        btn('vcv_wd', 'Withdraw', '📤', ButtonStyle.Primary),
        btn('vcv_refresh', 'Refresh', '🔄'),
        v.muted ? btn('vcv_unmute', 'Unmute', '🔔') : btn('vcv_mute', 'Mute alerts', '🔕'),
        btn('vcv_shop', 'Shop', '🛒', ButtonStyle.Success)
      ),
    ],
  });
}

/* ---------- /voidscove bank ---------- */

async function openBank(interaction) {
  if (!vcPeek(interaction.user.id).pin) return interaction.showModal(pinSetupModal('bank'));
  return interaction.reply(priv(bankPayload(interaction.user.id)));
}

/* ---------- /voidscove pay ---------- */

const pending = new Map(); // payment id -> { from, to, amount, until, channelId }

function sweepPending() {
  const now = Date.now();
  for (const [id, p] of pending) if (p.until < now) pending.delete(id);
}

async function startPay(interaction) {
  const target = interaction.options.getUser('user');
  const amount = round1(interaction.options.getNumber('amount'));
  const me = interaction.user;

  if (!vcPeek(me.id).pin) return interaction.showModal(pinSetupModal('pay'));

  if (target.bot) return interaction.reply(bad('You cannot pay a bot.'));
  if (target.id === me.id) return interaction.reply(bad('You cannot pay yourself.'));
  if (!(amount >= 1)) return interaction.reply(bad('The smallest payment is 1 VB.'));

  const cash = economy.peek(me.id).vb;
  if (cash + 1e-9 < amount) return interaction.reply(bad(`You only have ${fmt(cash)} in cash. Withdraw from your bank first if you need more.`));

  sweepPending();

  const payId = Math.random().toString(36).slice(2, 8);
  pending.set(payId, { from: me.id, to: target.id, amount, until: Date.now() + cfg.PAY_CONFIRM_MS });

  const sent = await dm(
    interaction.client,
    me.id,
    box(
      [
        '## 💸  Confirm payment',
        `You are about to send\n## ${fmt(amount)}\nto <@${target.id}>.`,
        `-# Press Yes, then enter your PIN. This expires ${stamp(Date.now() + cfg.PAY_CONFIRM_MS)}.`,
      ],
      { rows: [row(btn(`vcv_py:${payId}`, 'Yes', '✅', ButtonStyle.Success), btn(`vcv_pn:${payId}`, 'No', '✖️', ButtonStyle.Danger))] }
    )
  );

  if (!sent) {
    pending.delete(payId);
    return interaction.reply(bad('I could not DM you. Open your DMs for this server and try again.'));
  }

  return interaction.reply(priv(box(['## 📩  Check your DMs', `To keep your info safe, I sent the payment confirmation for <@${target.id}> (**${fmt(amount)}**) to your DMs.`])));
}

async function finishPay(interaction, payId) {
  const p = pending.get(payId);

  const answer = (payload) => (interaction.isFromMessage?.() ? interaction.update(payload) : interaction.reply(payload));

  if (!p || p.from !== interaction.user.id || p.until < Date.now()) {
    pending.delete(payId);
    return answer(box('⌛  That payment expired. Run `/voidscove pay` again.'));
  }

  const pin = checkPin(p.from, interaction.fields.getTextInputValue('pin'));
  if (!pin.ok) return interaction.reply(bad(pin.msg));

  const me = economy.user(p.from);
  if (me.vb + 1e-9 < p.amount) {
    pending.delete(payId);
    return answer(box(`❌  You no longer have ${fmt(p.amount)} in cash.`));
  }

  pending.delete(payId);
  economy.spendVb(p.from, p.amount);
  economy.addVb(p.to, p.amount);

  await answer(
    box([
      '## ✅  Payment sent',
      `**${fmt(p.amount)}**  →  <@${p.to}>`,
      `-# Cash left: ${fmt(economy.peek(p.from).vb)}`,
    ])
  );

  vbLog.payment(interaction.user, p.to, p.amount, economy.peek(p.from).vb);

  await alert(interaction.client, p.to, ['## 💸  You got paid', `<@${p.from}> sent you\n## ${fmt(p.amount)}`, '-# It was added to your cash.']);
}

/* ---------- /voidscove steal ---------- */

async function steal(interaction) {
  const target = interaction.options.getUser('user');
  const type = interaction.options.getString('type');
  const me = interaction.user;
  const S = cfg.STEAL;

  if (target.bot) return interaction.reply(bad('Bots have nothing to steal.'));
  if (target.id === me.id) return interaction.reply(bad('You cannot steal from yourself.'));

  const mine = vcOf(me.id);
  const wait = cooldownMs(me.id);

  if (wait && mine.lastSteal + wait > Date.now()) {
    return interaction.reply(bad(`You are still laying low. You can try again ${stamp(mine.lastSteal + wait)}.\n-# Buy a shorter cooldown in the VoidsCove section of the shop.`));
  }

  const theirs = vcPeek(target.id);

  if (theirs.immuneUntil > Date.now()) {
    return interaction.reply(bad(`<@${target.id}> was robbed recently, so nobody can target them until ${stamp(theirs.immuneUntil)}.`));
  }

  if (protState(target.id, type) !== 'none') {
    return interaction.reply(bad(`<@${target.id}> has **${PROT[type].name}** on. You cannot take their ${type}.`));
  }

  if (type === 'bank' && mine.kits < 1) {
    return interaction.reply(bad('You need a **Bank Hack Kit** to hit a bank. Buy one in the VoidsCove section of the shop.'));
  }

  const pool = type === 'cash' ? economy.peek(target.id).vb : theirs.bank;
  if (pool < S.minTarget) {
    return interaction.reply(bad(`<@${target.id}> does not have enough in their ${type} to be worth it.`));
  }

  // The attempt is used up either way.
  mine.lastSteal = Date.now();
  if (type === 'bank') mine.kits -= 1;
  economy.touch();

  const what = type === 'cash' ? 'steal their cash' : 'hack their bank';

  if (Math.random() >= S.chance) {
    await alert(interaction.client, target.id, [
      `## 🚨  ${type === 'cash' ? 'Steal' : 'Hack'} attempt`,
      `<@${me.id}> tried to ${what} and **failed**.\n-# Nothing was taken.`,
    ]);

    vbLog.steal(me, target, type, false, 0);

    return interaction.reply(
      priv(box([`## 🚨  You got caught`, `You tried to ${what} and failed.${type === 'bank' ? '\n-# Your hack kit is used up.' : ''}`, `-# Try again ${wait ? stamp(Date.now() + wait) : 'any time'}.`]))
    );
  }

  const pct = type === 'cash' ? rand(S.cashMin, S.cashMax) : rand(S.bankMin, S.bankMax);
  const stolen = Math.max(0.1, round1(pool * pct));

  const victim = economy.user(target.id);
  if (type === 'cash') victim.vb = round1(Math.max(0, victim.vb - stolen));
  else victim.vc.bank = round1(Math.max(0, victim.vc.bank - stolen));
  victim.vc.immuneUntil = Date.now() + S.immuneMs;

  economy.addVb(me.id, stolen);
  economy.touch();

  await alert(interaction.client, target.id, [
    `## 🚨  You were ${type === 'cash' ? 'robbed' : 'hacked'}`,
    `<@${me.id}> took **${fmt(stolen)}** from your ${type}.\n-# Nobody else can target you until ${stamp(victim.vc.immuneUntil)}.`,
  ]);

  vbLog.steal(me, target, type, true, stolen);

  return interaction.reply(
    priv(
      box([
        `## 🥷  It worked`,
        `You ${what} and got away with\n## ${fmt(stolen)}`,
        `-# It was added to your cash. Cash now: ${fmt(economy.peek(me.id).vb)}`,
      ])
    )
  );
}

/* ---------- monthly protection renewals (called on a timer) ---------- */

async function renewalSweep(client) {
  const now = Date.now();

  for (const [id, u] of economy.allUsers()) {
    for (const [type, p] of Object.entries(PROT)) {
      const ends = u.vc?.[p.field];
      if (!ends || ends > now) continue;

      const asked = u.vc[p.ask];

      // Gave them time to answer, nothing came back: it ends.
      if (asked && now - asked > cfg.RENEW_GRACE_MS) {
        u.vc[p.field] = 0;
        u.vc[p.ask] = 0;
        economy.touch();
        await dm(client, id, box([`## ${p.emoji}  ${p.name} ended`, 'You did not answer in time. You can buy it again in the VoidsCove section of the shop.']));
        continue;
      }

      if (asked) continue;

      const price = cfg.PRICES[`${type}_prot`];

      if (u.vb + 1e-9 < price) {
        u.vc[p.field] = 0;
        economy.touch();
        await dm(client, id, box([`## ${p.emoji}  ${p.name} ended`, `You need ${fmt(price)} in cash to keep it going. You can buy it again in the VoidsCove section of the shop.`]));
        continue;
      }

      u.vc[p.ask] = now;
      economy.touch();

      const sent = await dm(
        client,
        id,
        box(
          [`## ${p.emoji}  Keep ${p.name}?`, `Your month is up. Keep it for another month for **${fmt(price)}**?\n-# It stays on while you decide, for up to 12 hours.`],
          { rows: [row(btn(`vcv_rn:${type}:y`, 'Yes, keep it', '✅', ButtonStyle.Success), btn(`vcv_rn:${type}:n`, 'No', '✖️', ButtonStyle.Danger))] }
        )
      );

      if (!sent) {
        u.vc[p.field] = 0;
        u.vc[p.ask] = 0;
        economy.touch();
      }
    }
  }
}

function answerRenewal(interaction, type, yes) {
  const p = PROT[type];
  if (!p) return null;

  const userId = interaction.user.id;
  const v = vcOf(userId);

  if (!v[p.ask]) return interaction.update(box('That question is over.'));

  const price = cfg.PRICES[`${type}_prot`];

  if (!yes) {
    v[p.field] = 0;
    v[p.ask] = 0;
    economy.touch();
    return interaction.update(box([`## ${p.emoji}  ${p.name} ended`, 'You can buy it again any time in the VoidsCove section of the shop.']));
  }

  if (!economy.spendVb(userId, price)) {
    v[p.field] = 0;
    v[p.ask] = 0;
    economy.touch();
    return interaction.update(box([`## ${p.emoji}  ${p.name} ended`, `You need ${fmt(price)} in cash to keep it. You can buy it again in the shop when you have it.`]));
  }

  v[p.field] = Date.now() + cfg.PROTECTION_MS;
  v[p.ask] = 0;
  economy.touch();
  vbLog.purchase(interaction.user, [`${p.emoji} ${p.name} renewal (30 days)`], price, economy.peek(userId).vb);
  return interaction.update(box([`## ✅  ${p.name} renewed`, `Paid **${fmt(price)}**. It is on until ${stamp(v[p.field], 'D')}.`]));
}

/* ---------- button / modal router ---------- */

async function handle(interaction) {
  const id = interaction.customId;
  const userId = interaction.user.id;

  if (interaction.isButton()) {
    if (id === 'vcv_bank' || id === 'vcv_refresh') {
      if (!vcPeek(userId).pin) return interaction.showModal(pinSetupModal('bank'));
      return id === 'vcv_refresh' ? interaction.update(bankPayload(userId)) : interaction.reply(priv(bankPayload(userId)));
    }

    if (id === 'vcv_dep' || id === 'vcv_wd') {
      if (!vcPeek(userId).pin) return interaction.showModal(pinSetupModal('bank'));
      return interaction.showModal(moneyModal(id === 'vcv_dep' ? 'dep' : 'wd'));
    }

    if (id === 'vcv_mute') {
      return interaction.reply(
        priv(
          box(['## 🔕  Mute alerts?', '⚠️  Muting alerts means you will **not** be told about steal or hack attempts on you, bank warnings, or when someone pays you.'], {
            rows: [row(btn('vcv_muteyes', 'Mute anyway', '🔕', ButtonStyle.Danger), btn('vcv_muteno', 'Keep alerts on', '🔔', ButtonStyle.Secondary))],
          })
        )
      );
    }

    if (id === 'vcv_muteyes') {
      vcOf(userId).muted = true;
      economy.touch();
      return interaction.update(box(['## 🔕  Alerts muted', 'Turn them back on any time in `/voidscove bank`.']));
    }

    if (id === 'vcv_muteno') return interaction.update(box(['## 🔔  Alerts stay on']));

    if (id === 'vcv_unmute') {
      vcOf(userId).muted = false;
      economy.touch();
      return interaction.update(bankPayload(userId, '🔔 Alerts are back on.'));
    }

    if (id.startsWith('vcv_py:')) {
      const p = pending.get(id.slice(7));
      if (!p || p.from !== userId || p.until < Date.now()) return interaction.update(box('⌛  That payment expired. Run `/voidscove pay` again.'));
      return interaction.showModal(payPinModal(id.slice(7)));
    }

    if (id.startsWith('vcv_pn:')) {
      pending.delete(id.slice(7));
      return interaction.update(box('✖️  Payment cancelled. Nothing was sent.'));
    }

    if (id.startsWith('vcv_rn:')) {
      const [, type, answer] = id.split(':');
      return answerRenewal(interaction, type, answer === 'y');
    }
  }

  if (interaction.isModalSubmit()) {
    if (id.startsWith('vcv_pinset:')) {
      const next = id.slice(11);
      const v = vcOf(userId);

      if (v.pin) return interaction.reply(bad('You already have a PIN.'));

      const pin = interaction.fields.getTextInputValue('pin').trim();
      const again = interaction.fields.getTextInputValue('pin2').trim();
      const re = new RegExp(`^\\d{${cfg.PIN_LENGTH}}$`);

      if (!re.test(pin)) return interaction.reply(bad(`Your PIN must be exactly ${cfg.PIN_LENGTH} numbers.`));
      if (pin !== again) return interaction.reply(bad('The two PINs did not match. Try again.'));

      v.pin = pin;
      economy.touch();

      if (next === 'bank') return interaction.reply(priv(bankPayload(userId, '✅ PIN saved. Do not share it with anyone.')));
      return interaction.reply(priv(box(['## 🔐  PIN saved', 'Do not share it with anyone.\nNow run `/voidscove pay` again to send your payment.'])));
    }

    if (id.startsWith('vcv_m:')) {
      const mode = id.slice(6);
      const u = economy.peek(userId);
      const max = mode === 'dep' ? u.vb : u.vc.bank;
      const amount = parseAmount(interaction.fields.getTextInputValue('amount'), max);
      const answer = (notice) => (interaction.isFromMessage?.() ? interaction.update(bankPayload(userId, notice)) : interaction.reply(priv(bankPayload(userId, notice))));

      if (!amount) return answer('❌ Type a number like 50, or all.');
      if (amount > max + 1e-9) return answer(`❌ You only have ${fmt(max)} ${mode === 'dep' ? 'in cash' : 'in the bank'}.`);

      const pin = checkPin(userId, interaction.fields.getTextInputValue('pin'));
      if (!pin.ok) return answer(`❌ ${pin.msg}`);

      const me = economy.user(userId);
      me.vb = round1(me.vb + (mode === 'dep' ? -amount : amount));
      me.vc.bank = round1(me.vc.bank + (mode === 'dep' ? amount : -amount));
      economy.touch();

      vbLog.bank(interaction.user, mode, amount, me.vb, me.vc.bank);

      return answer(mode === 'dep' ? `✅ Deposited ${fmt(amount)} into your bank.` : `✅ Withdrew ${fmt(amount)} to your cash.`);
    }

    if (id.startsWith('vcv_paypin:')) return finishPay(interaction, id.slice(11));
  }

  return null;
}

module.exports = {
  PROT,
  protState,
  cooldownMs,
  bankPayload,
  openBank,
  startPay,
  steal,
  handle,
  renewalSweep,
  pinSetupModal,
  NO_PINGS,
};
