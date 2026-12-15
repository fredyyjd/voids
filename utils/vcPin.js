const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const economy = require('./economy');
const cfg = require('./voidscoveConfig');
const { vbox: box, priv } = require('./box');
const vcTheme = require('./vcTheme');
const { isMod } = require('./permissions');

const fmt = economy.fmt;
const stamp = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const row = (...components) => new ActionRowBuilder().addComponents(...components);
const btn = (id, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style);

/* ---------- the two panels staff post in the PIN channel ---------- */

function forgotPanel() {
  const embed = new EmbedBuilder()
    .setColor(vcTheme.color())
    .setTitle('🔑  Forgot your bank PIN?')
    .setDescription(
      [
        'Locked out of your VoidsCove bank? Press **Reset here** and I will DM you a few quick questions.',
        '',
        'Staff look at your answers and either send your PIN to your DMs or reset it so you can pick a new one.',
        '',
        '-# Make sure your DMs are open. You can send one request a day.',
      ].join('\n')
    );

  return { embeds: [embed], components: [row(btn('vcv_fp_start', 'Reset here', '🔑', ButtonStyle.Primary))] };
}

function updatePanel() {
  const embed = new EmbedBuilder()
    .setColor(vcTheme.color())
    .setTitle('📰  New VoidsCove update')
    .setDescription(
      [
        'VoidsCove got a bank, payments, stealing and a few new things in the shop.',
        '',
        'Press **See the update** to read how it all works. Only you will see it.',
      ].join('\n')
    );

  return { embeds: [embed], components: [row(btn('vcv_upd', 'See the update', '📰', ButtonStyle.Success))] };
}

async function postPanels(client) {
  const channel = await client.channels.fetch(cfg.PIN_CHANNEL_ID).catch(() => null);
  if (!channel?.isTextBased?.()) return { ok: false, msg: `I can't find <#${cfg.PIN_CHANNEL_ID}>, or I can't post in it.` };

  try {
    await channel.send(forgotPanel());
    await channel.send(updatePanel());
    return { ok: true, msg: `Posted both messages in <#${cfg.PIN_CHANNEL_ID}>.` };
  } catch (err) {
    console.error('[voidscove] could not post the panels:', err.message);
    return { ok: false, msg: `I couldn't post in <#${cfg.PIN_CHANNEL_ID}>. Check that I can send messages and embeds there.` };
  }
}

/* ---------- "See the update" (only the person who pressed it sees it) ---------- */

function updateView() {
  const embed = new EmbedBuilder()
    .setColor(vcTheme.color())
    .setTitle('📰  VoidsCove update')
    .setDescription('Here is what changed and how to use it.')
    .addFields(
      {
        name: '🏦  Bank',
        value: [
          '`/voidscove bank` shows your cash and your bank.',
          'Cash is what you carry, and it can be stolen. VB in the bank is much safer.',
          'Use **Deposit** and **Withdraw** to move VB. The first time, you pick a 4-digit PIN.',
        ].join('\n'),
      },
      {
        name: '💸  Paying people',
        value: [
          '`/voidscove pay` then pick a person and an amount.',
          'I DM you to confirm. Press Yes and type your PIN. They get a DM saying you paid them.',
        ].join('\n'),
      },
      {
        name: '🥷  Stealing',
        value: [
          '`/voidscove steal` lets you go after someone\'s **cash** or **bank**.',
          `Most tries fail. If you win, cash takes up to ${Math.round(cfg.STEAL.cashMax * 100)}% and bank takes up to ${Math.round(cfg.STEAL.bankMax * 100)}%.`,
          `Hitting a bank needs a **Bank Hack Kit**. You can try once every ${cfg.STEAL.cooldownDays} days, and after someone gets robbed nobody can target them for ${cfg.STEAL.immuneMs / 86400000} days.`,
        ].join('\n'),
      },
      {
        name: '🛡️  The VoidsCove shop section',
        value: [
          `**Bank Protection** and **Cash Protection** are ${cfg.PRICES.bank_prot} VB a month each. While one is on, that part can't be touched.`,
          'At the end of the month I DM you and ask if you want another month.',
          `**Bank Hack Kit** is ${cfg.PRICES.hack_kit} VB. You can also pay ${cfg.PRICES.cd_step} VB to take a day off your steal cooldown.`,
        ].join('\n'),
      },
      {
        name: '📦  Buying and opening more',
        value: [
          'You can buy as many items as you can afford. In your cart, use **Set amount** to pick a number or type `max`.',
          'Mystery Boxes can be opened 10 or 50 at a time, or all at once.',
        ].join('\n'),
      },
      {
        name: '🔔  Alerts',
        value: `I DM you when someone pays you or tries to steal from you. You can mute that in your bank, but then you won't hear about it.\nForgot your PIN? Go to <#${cfg.PIN_CHANNEL_ID}> and press **Reset here**.`,
      }
    );

  return { embeds: [embed], flags: MessageFlags.Ephemeral };
}

/* ---------- forgot PIN: person side ---------- */

const field = (id, label, { long = false, required = true, max = 200, placeholder } = {}) => {
  const input = new TextInputBuilder()
    .setCustomId(id)
    .setLabel(label)
    .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(required)
    .setMaxLength(max);
  if (placeholder) input.setPlaceholder(placeholder);
  return new ActionRowBuilder().addComponents(input);
};

const questionsModal = () =>
  new ModalBuilder()
    .setCustomId('vcv_fp_modal')
    .setTitle('Forgot PIN: a few questions')
    .addComponents(
      field('guess', 'What do you think your PIN is?', { max: 8, placeholder: 'Your best guess' }),
      field('amount', 'About how much VB is in your bank?', { max: 20 }),
      field('since', 'Roughly when did you first use the bank?', { max: 60, placeholder: 'e.g. about 2 weeks ago' }),
      field('last', 'What did you last do with it?', { max: 100, placeholder: 'e.g. paid someone, deposited, bought a kit' }),
      field('extra', 'Anything else that shows it is you?', { long: true, required: false, max: 400 })
    );

async function start(interaction) {
  const userId = interaction.user.id;
  const v = economy.user(userId).vc;

  if (!v.pin) {
    return interaction.reply(priv(box('You have not set a PIN yet, so there is nothing to recover. Open `/voidscove bank` to set one.')));
  }

  if (v.fpOpen) return interaction.reply(priv(box('You already have a request waiting for staff. You will get a DM when they have looked at it.')));

  if (v.fpAt && v.fpAt + cfg.PIN_REQUEST_COOLDOWN_MS > Date.now()) {
    return interaction.reply(priv(box(`You can send another request ${stamp(v.fpAt + cfg.PIN_REQUEST_COOLDOWN_MS)}.`)));
  }

  try {
    await interaction.user.send(
      box(
        [
          '## 🔑  Forgot your PIN?',
          'Press the button below and answer a few quick questions. Staff will look at your answers and either send you your PIN or reset it.',
          '-# The more you can tell us, the faster this goes.',
        ],
        { rows: [row(btn('vcv_fp_q', 'Answer the questions', '📝', ButtonStyle.Primary))] }
      )
    );
  } catch {
    return interaction.reply(priv(box('❌ I could not DM you. Turn on DMs from server members and press **Reset here** again.')));
  }

  return interaction.reply(priv(box('📩 Check your DMs. I sent you the questions.')));
}

// How close a guess was: digits in the right place, and digits that are right but in the wrong place.
function closeness(guess, pin) {
  const g = String(guess).replace(/\D/g, '');
  const p = String(pin);
  if (!g) return { text: 'No digits given', exact: false };

  const exact = g === p;
  let place = 0;
  for (let i = 0; i < Math.min(g.length, p.length); i += 1) if (g[i] === p[i]) place += 1;

  const left = p.split('');
  let any = 0;
  for (const d of g) {
    const at = left.indexOf(d);
    if (at !== -1) {
      any += 1;
      left.splice(at, 1);
    }
  }

  if (exact) return { text: '✅ Exact match', exact };
  return { text: `${place}/${p.length} digits in the right place  ·  ${any}/${p.length} right digits overall`, exact };
}

function amountCloseness(said, actual) {
  const n = Number(String(said).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n) || String(said).replace(/[^0-9.]/g, '') === '') return 'could not read it';
  if (actual <= 0) return n === 0 ? 'both zero' : 'bank is empty';

  const off = Math.abs(n - actual) / actual;
  if (off < 0.05) return 'very close';
  if (off < 0.25) return 'fairly close';
  return 'far off';
}

async function submit(interaction) {
  const userId = interaction.user.id;
  const v = economy.user(userId).vc;

  if (!v.pin) return interaction.reply(priv(box('You do not have a PIN to recover.')));
  if (v.fpOpen) return interaction.reply(priv(box('You already have a request waiting for staff.')));

  const get = (id) => interaction.fields.getTextInputValue(id).trim();
  const answers = { guess: get('guess'), amount: get('amount'), since: get('since'), last: get('last'), extra: interaction.fields.getTextInputValue('extra').trim() };

  const channel = await interaction.client.channels.fetch(cfg.PIN_REVIEW_CHANNEL_ID).catch(() => null);
  if (!channel?.isTextBased?.()) {
    return interaction.reply(priv(box('❌ I could not reach staff right now. Try again in a bit.')));
  }

  const member = await channel.guild?.members.fetch(userId).catch(() => null);
  const close = closeness(answers.guess, v.pin);
  const money = economy.peek(userId);

  const embed = new EmbedBuilder()
    .setColor(close.exact ? 0x57f287 : vcTheme.color())
    .setTitle('🔑  Forgot PIN request')
    .setThumbnail(interaction.user.displayAvatarURL({ size: 128 }))
    .addFields(
      { name: 'Who', value: `<@${userId}>\n\`${userId}\``, inline: true },
      { name: 'Account made', value: `${stamp(interaction.user.createdTimestamp, 'D')}\n${stamp(interaction.user.createdTimestamp)}`, inline: true },
      { name: 'Joined the server', value: member?.joinedTimestamp ? `${stamp(member.joinedTimestamp, 'D')}\n${stamp(member.joinedTimestamp)}` : 'Not in the server', inline: true },
      { name: 'PIN guess', value: `\`${answers.guess || '-'}\`\n${close.text}`, inline: true },
      { name: 'Said in the bank', value: `${answers.amount}\nActual: ${fmt(v.bank)} (${amountCloseness(answers.amount, v.bank)})`, inline: true },
      { name: 'Cash', value: fmt(money.vb), inline: true },
      { name: 'First used the bank', value: answers.since || '-' },
      { name: 'Last thing they did', value: answers.last || '-' },
      { name: 'Anything else', value: answers.extra || '-' },
      { name: 'PIN on file', value: `||${v.pin}||` }
    )
    .setTimestamp();

  try {
    await channel.send({
      embeds: [embed],
      components: [row(btn(`vcv_fp_send:${userId}`, 'Send PIN', '📨', ButtonStyle.Success), btn(`vcv_fp_reset:${userId}`, 'Reset PIN', '🔄', ButtonStyle.Danger))],
      allowedMentions: { parse: [] },
    });
  } catch (err) {
    console.error('[voidscove] could not post the forgot-PIN request:', err.message);
    return interaction.reply(priv(box('❌ I could not reach staff right now. Try again in a bit.')));
  }

  v.fpOpen = true;
  v.fpAt = Date.now();
  economy.touch();

  const done = box(['## ✅  Sent to staff', 'They will look at your answers soon. You will get a DM when they have decided.']);
  return interaction.isFromMessage?.() ? interaction.update(done) : interaction.reply(priv(done));
}

/* ---------- forgot PIN: staff side ---------- */

async function review(interaction, action, targetId) {
  if (!isMod(interaction.member)) return interaction.reply(priv(box("❌ You can't use this.")));

  const v = economy.user(targetId).vc;

  if (!v.fpOpen) {
    return interaction.update({ components: [] }).catch(() => {});
  }

  let dmOk;

  if (action === 'send') {
    dmOk = await interaction.client.users
      .fetch(targetId)
      .then((u) => u.send(box(['## 📨  Your bank PIN', `Your VoidsCove bank PIN is ||${v.pin}||.\n-# Keep it to yourself. Staff will never ask you for it.`])))
      .then(() => true)
      .catch(() => false);
  } else {
    v.pin = null;
    v.pinFails = 0;
    v.lockUntil = 0;

    dmOk = await interaction.client.users
      .fetch(targetId)
      .then((u) => u.send(box(['## 🔄  Your bank PIN was reset', 'Open `/voidscove bank` and pick a new PIN. Your VB is safe.'])))
      .then(() => true)
      .catch(() => false);
  }

  v.fpOpen = false;
  economy.touch();

  const old = interaction.message.embeds[0];
  const embed = EmbedBuilder.from(old)
    .setColor(action === 'send' ? 0x57f287 : 0xfaa61a)
    .setFooter({ text: `${action === 'send' ? 'PIN sent' : 'PIN reset'} by ${interaction.user.username}${dmOk ? '' : '  ·  could not DM them'}` });

  // The PIN field is not needed once it is handled.
  const fields = (embed.data.fields || []).filter((f) => f.name !== 'PIN on file');
  embed.setFields(fields);

  return interaction.update({ embeds: [embed], components: [] });
}

module.exports = { postPanels, updateView, start, submit, review, questionsModal };
