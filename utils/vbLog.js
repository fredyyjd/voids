const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  MessageFlags,
} = require('discord.js');
const economy = require('./economy');
const settings = require('./vcSettings');

const CATEGORIES = {
  shop: { name: 'Shop purchases', emoji: '🛒', color: 0x22c55e },
  pay: { name: 'Payments', emoji: '💸', color: 0x3b82f6 },
  bank: { name: 'Bank', emoji: '🏦', color: 0x14b8a6 },
  steal: { name: 'Steals and hacks', emoji: '🥷', color: 0xef4444 },
  gift: { name: 'Gifts and prizes', emoji: '🎁', color: 0xec4899 },
  reward: { name: 'Rewards', emoji: '🏆', color: 0xfacc15 },
  work: { name: 'Jobs', emoji: '🔧', color: 0xf97316 },
  games: { name: 'Gambling', emoji: '🎰', color: 0xa855f7 },
  staff: { name: 'Staff actions', emoji: '🛠️', color: 0x8b5cf6 },
};

let client = null;
let queue = Promise.resolve();

const init = (c) => {
  client = c;
};

const fmt = (n) => economy.fmt(n);
const signed = (n) => `${n >= 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
const stamp = () => `<t:${Math.floor(Date.now() / 1000)}:F>`;

async function resolveUser(who) {
  if (!who) return null;
  if (typeof who === 'object' && who.id) return who;
  if (!client) return null;
  return client.users.cache.get(String(who)) || (await client.users.fetch(String(who)).catch(() => null));
}

async function channel() {
  if (!client) return null;
  const id = settings.logChannelId();
  if (!id) return null;
  const found = client.channels.cache.get(id) || (await client.channels.fetch(id).catch(() => null));
  return found?.isTextBased?.() ? found : null;
}

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 1500));

function build(category, { title, user, target, lines = [], note = null, color = null }) {
  const cat = CATEGORIES[category] || CATEGORIES.staff;
  const who = user ? `<@${user.id}>  ·  \`${user.username || user.id}\`` : null;
  const to = target ? `<@${target.id}>  ·  \`${target.username || target.id}\`` : null;

  const head = [`## ${cat.emoji}  ${title}`];
  if (who) head.push(to ? `**From**  ·  ${who}\n**To**  ·  ${to}` : who);

  const container = new ContainerBuilder().setAccentColor(color == null ? cat.color : color);
  const headText = text(head.join('\n'));

  if (user?.displayAvatarURL) {
    container.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(headText).setThumbnailAccessory(new ThumbnailBuilder().setURL(user.displayAvatarURL({ size: 128 })))
    );
  } else {
    container.addTextDisplayComponents(headText);
  }

  if (lines.length) {
    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text(lines.join('\n')));
  }

  const foot = [`${cat.name}`, stamp()];
  if (user?.id) foot.push(`ID ${user.id}`);
  container.addTextDisplayComponents(text(`${note ? `${note}\n` : ''}-# ${foot.join('  ·  ')}`));

  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: { parse: [] } };
}

function log(category, details) {
  if (!CATEGORIES[category] || !settings.logEnabled(category)) return Promise.resolve();

  queue = queue
    .then(async () => {
      const target = await channel();
      if (!target) return;

      const user = await resolveUser(details.user);
      const other = await resolveUser(details.target);
      await target.send(build(category, { ...details, user, target: other }));
    })
    .catch((err) => console.error('[vbLog] could not log:', err.message));

  return queue;
}

const purchase = (user, items, paid, balance, extra = []) =>
  log('shop', {
    title: 'Purchase',
    user,
    lines: [
      ...items.map((line) => `🧾  ${line}`),
      `💸  **Paid**  ·  −${fmt(paid)}`,
      `💰  **Balance after**  ·  ${fmt(balance)}`,
      ...extra,
    ],
  });

const payment = (from, to, amount, balance) =>
  log('pay', {
    title: 'Payment',
    user: from,
    target: to,
    lines: [`💸  **Amount**  ·  ${fmt(amount)}`, `💰  **Sender cash after**  ·  ${fmt(balance)}`],
  });

const bank = (user, mode, amount, cash, inBank) =>
  log('bank', {
    title: mode === 'dep' ? 'Bank deposit' : 'Bank withdrawal',
    user,
    lines: [
      `${mode === 'dep' ? '📥' : '📤'}  **Amount**  ·  ${fmt(amount)}`,
      `💵  **Cash**  ·  ${fmt(cash)}`,
      `🏦  **Bank**  ·  ${fmt(inBank)}`,
    ],
  });

const gift = (by, to, what, via) =>
  log('gift', {
    title: 'Gift',
    user: by,
    target: to,
    lines: [`🎁  **Gave**  ·  ${what}`, via ? `📍  **Via**  ·  ${via}` : null].filter(Boolean),
  });

const prize = (to, what, via) =>
  log('gift', {
    title: 'Prize paid out',
    user: to,
    lines: [`🏅  **Prize**  ·  ${what}`, via ? `📍  **From**  ·  ${via}` : null].filter(Boolean),
  });

const reward = (user, what, amount, balance) =>
  log('reward', {
    title: 'Reward',
    user,
    lines: [`🏆  **${what}**`, amount ? `💰  **Got**  ·  +${fmt(amount)}` : null, balance != null ? `💵  **Cash after**  ·  ${fmt(balance)}` : null].filter(Boolean),
  });

const steal = (thief, victim, type, success, amount) =>
  log('steal', {
    title: `${type === 'bank' ? 'Hack' : 'Steal'} ${success ? 'success' : 'failed'}`,
    user: thief,
    target: victim,
    color: success ? 0xef4444 : 0x71717a,
    lines: [
      `🎯  **Target**  ·  ${type === 'bank' ? 'Bank' : 'Cash'}`,
      success ? `💰  **Taken**  ·  ${fmt(amount)}` : '🚫  **Result**  ·  Caught, nothing taken',
    ],
  });

const staff = (by, action, detail) =>
  log('staff', {
    title: action,
    user: by,
    lines: Array.isArray(detail) ? detail : [detail].filter(Boolean),
  });

module.exports = { CATEGORIES, init, log, purchase, payment, bank, gift, prize, reward, steal, staff, signed };
