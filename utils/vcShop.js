const {
  SectionBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const economy = require('./economy');
const cfg = require('./voidscoveConfig');
const { protState, PROT, cooldownMs } = require('./voidscove');

const fmt = economy.fmt;
const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const line = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
const stamp = (ms) => `<t:${Math.floor(ms / 1000)}:D>`;
const days = (ms) => (ms <= 0 ? 'none' : `${Math.round(ms / 86400000)} day${Math.round(ms / 86400000) === 1 ? '' : 's'}`);

const item = (container, body, button) =>
  container.addSectionComponents(new SectionBuilder().addTextDisplayComponents(text(body)).setButtonAccessory(button));

const buyButton = (key, label, { disabled = false, style = ButtonStyle.Primary } = {}) =>
  new ButtonBuilder().setCustomId(`vcv_buy:${key}`).setLabel(label).setStyle(disabled ? ButtonStyle.Secondary : style).setDisabled(disabled);

function protItem(container, userId, type) {
  const p = PROT[type];
  const v = economy.peek(userId).vc;
  const state = protState(userId, type);
  const price = cfg.PRICES[`${type}_prot`];

  const what =
    type === 'bank' ? 'Nobody can hack your bank while it is on.' : 'Nobody can steal your cash while it is on.';
  const status =
    state === 'active' ? `\n-# On until ${stamp(v[p.field])}. It asks if you want to keep it when the month ends.` : state === 'pending' ? '\n-# Check your DMs, it is waiting for your answer.' : '';

  let label = v[p.used] ? 'Buy again' : 'Buy';
  if (state === 'active') label = 'Active';
  if (state === 'pending') label = 'Renewing';

  item(container, `${p.emoji}  **${p.name}**  ·  **${fmt(price)}** / month\n-# ${what}${status}`, buyButton(`${type}_prot`, label, { disabled: state !== 'none', style: ButtonStyle.Success }));
}

function body(container, userId) {
  const u = economy.peek(userId);
  const v = u.vc;
  const maxLevel = cfg.STEAL.cooldownDays;
  const wait = cooldownMs(userId);

  container.addTextDisplayComponents(
    text(
      [
        '### 🏦  VoidsCove',
        '-# Protect your VB, or go after someone else\'s with `/voidscove steal`. Everything here is paid from your cash.',
        `💵  **Cash** ${fmt(u.vb)}   ·   🏦  **Bank** ${fmt(v.bank)}`,
      ].join('\n')
    )
  );

  container.addSeparatorComponents(line());
  protItem(container, userId, 'bank');
  container.addSeparatorComponents(line());
  protItem(container, userId, 'cash');
  container.addSeparatorComponents(line());

  item(
    container,
    `🧰  **Bank Hack Kit**  ·  **${fmt(cfg.PRICES.hack_kit)}**\n-# You need one to hack a bank. Each kit is used up on a try. You have **${v.kits}**.`,
    buyButton('hack_kit', 'Buy', { style: ButtonStyle.Danger })
  );

  container.addSeparatorComponents(line());

  const maxed = v.cdLevel >= maxLevel;
  item(
    container,
    `⏱️  **Shorter Steal Cooldown**  ·  **${fmt(cfg.PRICES.cd_step)}** per day off\n-# Your cooldown is **${days(wait)}** right now. ${maxed ? 'You have no cooldown.' : 'Each upgrade takes 1 day off, for good.'}`,
    buyButton('cd_step', maxed ? 'Maxed' : 'Upgrade', { disabled: maxed })
  );

  container.addTextDisplayComponents(text('-# Open your bank with `/voidscove bank`.'));

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('vcv_bank').setLabel('My Bank').setEmoji('🏦').setStyle(ButtonStyle.Secondary)
    )
  );
}

// Returns the notice to show on top of the shop afterwards.
function buy(userId, key) {
  const v = economy.user(userId).vc;
  const price = cfg.PRICES[key];
  if (!price) return '❌ That item is not for sale.';

  if (key === 'bank_prot' || key === 'cash_prot') {
    const type = key === 'bank_prot' ? 'bank' : 'cash';
    const p = PROT[type];

    if (protState(userId, type) !== 'none') return `❌ **${p.name}** is already on.`;
    if (!economy.spendVb(userId, price)) return `❌ You need ${fmt(price - economy.peek(userId).vb)} more cash.`;

    v[p.field] = Date.now() + cfg.PROTECTION_MS;
    v[p.ask] = 0;
    v[p.used] = true;
    economy.touch();
    return `✅ **${p.name}** is on until ${stamp(v[p.field])}.`;
  }

  if (key === 'hack_kit') {
    if (!economy.spendVb(userId, price)) return `❌ You need ${fmt(price - economy.peek(userId).vb)} more cash.`;
    v.kits += 1;
    economy.touch();
    return `✅ Bought a **Bank Hack Kit**. You have ${v.kits}.`;
  }

  if (key === 'cd_step') {
    if (v.cdLevel >= cfg.STEAL.cooldownDays) return '❌ You already have no cooldown.';
    if (!economy.spendVb(userId, price)) return `❌ You need ${fmt(price - economy.peek(userId).vb)} more cash.`;
    v.cdLevel += 1;
    economy.touch();
    return `✅ Steal cooldown is now **${days(cooldownMs(userId))}**.`;
  }

  return '❌ That item is not for sale.';
}

module.exports = { body, buy };
