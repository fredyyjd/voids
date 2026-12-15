const {
  SectionBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const economy = require('./economy');
const cfg = require('./voidscoveConfig');
const vbLog = require('./vbLog');
const { vcPriceOf, saleLine } = require('./shopItems');
const { protState, PROT, cooldownMs } = require('./voidscove');

const MAX_QTY = 5000;

const fmt = economy.fmt;
const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const line = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
const stamp = (ms) => `<t:${Math.floor(ms / 1000)}:D>`;
const days = (ms) => (ms <= 0 ? 'none' : `${Math.round(ms / 86400000)} day${Math.round(ms / 86400000) === 1 ? '' : 's'}`);

const item = (container, body, button) =>
  container.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(body)).setButtonAccessory(button));

function buyButton(key, { label = 'Buy', emoji = '🛒', disabled = false } = {}) {
  const button = new ButtonBuilder()
    .setCustomId(`vcv_buy:${key}`)
    .setLabel(label)
    .setStyle(disabled ? ButtonStyle.Secondary : ButtonStyle.Success)
    .setDisabled(disabled);

  return emoji ? button.setEmoji(emoji) : button;
}

function priceTag(key, suffix = '') {
  const info = vcPriceOf(key);
  if (!info.percent) return `**${fmt(info.base)}**${suffix}`;
  return `~~${fmt(info.base)}~~ **${fmt(info.price)}**${suffix}  🏷️ **−${info.percent}%**`;
}

function protItem(container, userId, type) {
  const p = PROT[type];
  const v = economy.peek(userId).vc;
  const state = protState(userId, type);
  const key = `${type}_prot`;

  const what = type === 'bank' ? 'Nobody can hack your bank while it is on.' : 'Nobody can steal your cash while it is on.';
  const status =
    state === 'active'
      ? `\n-# 🟢 On until ${stamp(v[p.field])}. You are asked if you want to keep it when the month ends.`
      : state === 'pending'
        ? '\n-# 🟡 Check your DMs, it is waiting for your answer.'
        : '';

  const button =
    state === 'active'
      ? buyButton(key, { label: 'Active', emoji: '✔️', disabled: true })
      : state === 'pending'
        ? buyButton(key, { label: 'Renewing', emoji: '⏳', disabled: true })
        : buyButton(key);

  item(container, `${p.emoji}  **${p.name}**  ·  ${priceTag(key, ' / month')}\n-# ${what}${status}`, button);
}

function kitLimit(userId) {
  const price = vcPriceOf('hack_kit').price;
  const room = Math.floor((economy.peek(userId).vb + 1e-9) / price);
  return Math.max(0, Math.min(MAX_QTY, room));
}

function kitModal(userId) {
  const limit = kitLimit(userId);

  return new ModalBuilder()
    .setCustomId('vcv_bqs:hack_kit')
    .setTitle('Buy Bank Hack Kits')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('qty')
          .setLabel(`How many? 1 to ${limit.toLocaleString('en-US')}, or type max`.slice(0, 45))
          .setStyle(TextInputStyle.Short)
          .setPlaceholder('1')
          .setRequired(true)
          .setMaxLength(6)
      )
    );
}

function body(container, userId) {
  const u = economy.peek(userId);
  const v = u.vc;
  const maxLevel = cfg.STEAL.cooldownDays;
  const wait = cooldownMs(userId);
  const sales = economy.activeDiscounts().filter((d) => !d.special && (d.target === 'all' || d.target === 'cat:vc'));

  const head = [
    '### 🏦  VoidsCove',
    '-# Protect your VB, or go after someone else\'s with `/voidscove steal`. Everything here is paid from your cash.',
    `💵  **Cash** ${fmt(u.vb)}   ·   🏦  **Bank** ${fmt(v.bank)}`,
    ...sales.map((d) => `-# ${saleLine(d)}`),
  ];

  container.addTextDisplayComponents(text(head.join('\n')));

  container.addSeparatorComponents(line());
  protItem(container, userId, 'bank');
  container.addSeparatorComponents(line());
  protItem(container, userId, 'cash');
  container.addSeparatorComponents(line());

  item(
    container,
    `🧰  **Bank Hack Kit**  ·  ${priceTag('hack_kit')}\n-# You need one to hack a bank. Each kit is used up on a try. You have **${v.kits}**.`,
    buyButton('hack_kit')
  );

  container.addSeparatorComponents(line());

  const maxed = v.cdLevel >= maxLevel;
  item(
    container,
    `⏱️  **Shorter Steal Cooldown**  ·  ${priceTag('cd_step', ' per day off')}\n-# Your cooldown is **${days(wait)}** right now. ${maxed ? 'You have no cooldown.' : 'Each upgrade takes 1 day off, for good.'}`,
    maxed ? buyButton('cd_step', { label: 'Maxed', emoji: '🏁', disabled: true }) : buyButton('cd_step')
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('vcv_bank').setLabel('My Bank').setEmoji('🏦').setStyle(ButtonStyle.Secondary)
    )
  );
}

function buy(userId, key, qty = 1) {
  const v = economy.user(userId).vc;
  if (cfg.PRICES[key] == null) return '❌ That item is not for sale.';

  const price = vcPriceOf(key).price;
  const short = (cost) => `❌ You need ${fmt(cost - economy.peek(userId).vb)} more cash.`;

  if (key === 'bank_prot' || key === 'cash_prot') {
    const type = key === 'bank_prot' ? 'bank' : 'cash';
    const p = PROT[type];

    if (protState(userId, type) !== 'none') return `❌ **${p.name}** is already on.`;
    if (!economy.spendVb(userId, price)) return short(price);

    v[p.field] = Date.now() + cfg.PROTECTION_MS;
    v[p.ask] = 0;
    v[p.used] = true;
    economy.touch();

    vbLog.purchase(userId, [`${p.emoji} ${p.name} (30 days)`], price, economy.peek(userId).vb);
    return `✅ **${p.name}** is on until ${stamp(v[p.field])}.`;
  }

  if (key === 'hack_kit') {
    const count = Math.max(1, Math.min(MAX_QTY, Math.floor(qty)));
    const cost = price * count;
    if (!economy.spendVb(userId, cost)) return short(cost);

    v.kits += count;
    economy.touch();

    vbLog.purchase(userId, [`${count}× 🧰 Bank Hack Kit`], cost, economy.peek(userId).vb);
    return `✅ Bought **${count}× Bank Hack Kit**. You have ${v.kits}.`;
  }

  if (key === 'cd_step') {
    if (v.cdLevel >= cfg.STEAL.cooldownDays) return '❌ You already have no cooldown.';
    if (!economy.spendVb(userId, price)) return short(price);

    v.cdLevel += 1;
    economy.touch();

    vbLog.purchase(userId, ['⏱️ Shorter Steal Cooldown'], price, economy.peek(userId).vb);
    return `✅ Steal cooldown is now **${days(cooldownMs(userId))}**.`;
  }

  return '❌ That item is not for sale.';
}

function buyKits(userId, raw) {
  const limit = kitLimit(userId);
  const clean = String(raw).trim().toLowerCase().replace(/,/g, '');
  const want = clean === 'max' || clean === 'all' ? limit : Math.floor(Number(clean));

  if (!limit) return `❌ You can't afford a Bank Hack Kit yet. They cost ${fmt(vcPriceOf('hack_kit').price)} each.`;
  if (!Number.isFinite(want) || want < 1) return '❌ Type a number like 5, or max.';
  if (want > limit) return `❌ You can afford ${limit.toLocaleString('en-US')} at most. Pick a smaller number.`;

  return buy(userId, 'hack_kit', want);
}

module.exports = { MAX_QTY, body, buy, buyKits, kitModal, kitLimit };
