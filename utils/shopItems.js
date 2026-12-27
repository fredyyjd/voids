const economy = require('./economy');
const discounts = require('./discounts');
const { ITEMS, BOX_PRIZES } = require('./economyConfig');

const OWNED_FIELD = { colour: 'colours', role: 'roles', feature: 'features', badge: 'badges', title: 'titles', theme: 'themes' };
const COUNTABLE = ['entry', 'pass', 'box'];

const giveableKeys = () => Object.keys(ITEMS).filter((key) => !ITEMS[key].soon && ITEMS[key].type !== 'discount');

const categoryOf = (item) => {
  if (item.type === 'colour') return 'colour';
  if (['entry', 'pass', 'box'].includes(item.type)) return 'perk';
  if (item.type === 'feature') return 'feature';
  if (item.type === 'discount') return 'discount';
  if (['badge', 'title', 'theme'].includes(item.type)) return 'profile';
  return 'role';
};

const CATEGORY_NAMES = { colour: 'name colours', perk: 'perks', feature: 'features', role: 'roles', profile: 'profile items', discount: 'discount codes', vc: 'the VoidsCove section' };

const targetName = (target) => {
  if (target === 'all') return 'everything in the shop';
  if (target.startsWith('cat:')) return CATEGORY_NAMES[target.slice(4)] || target;
  const item = ITEMS[target.slice(5)];
  return item ? `${item.emoji} ${item.name}` : target;
};

// Discord menus hold 25 options at most, so long item lists are split into several menus.
// Perks first, then roles and badges, then features, then colours.
const GROUP_ORDER = { perk: 0, discount: 0, role: 1, feature: 2, profile: 3, colour: 4 };
const menuChunks = (keys, size = 25) => {
  const sorted = [...keys].sort(
    (a, b) => (GROUP_ORDER[categoryOf(ITEMS[a])] ?? 9) - (GROUP_ORDER[categoryOf(ITEMS[b])] ?? 9)
  );
  const chunks = [];
  for (let i = 0; i < sorted.length; i += size) chunks.push(sorted.slice(i, i + size));
  return chunks;
};

function saleLine(d) {
  const lead = d.label ? `${d.emoji || '🏷️'} **${d.label}**  ·  ` : `${d.special ? '⭐' : '🏷️'} `;
  const what = d.special ? '' : ` ${targetName(d.target)}`;
  const tail = d.endsAt ? `  ·  ends <t:${Math.floor(d.endsAt / 1000)}:R>` : '';
  return `${lead}**${d.percent}% off**${what}${tail}`;
}

function vcPriceOf(key) {
  const cfg = require('./voidscoveConfig');
  const base = cfg.PRICES[key];

  const best = economy
    .activeDiscounts()
    .filter((d) => d.target === 'all' || d.target === 'cat:vc')
    .sort((a, b) => b.percent - a.percent)[0];

  if (!best) return { base, price: base, percent: 0 };
  return { base, price: Math.max(1, Math.round((base * (100 - best.percent)) / 100)), percent: best.percent };
}

const visibleKeys = () => Object.keys(ITEMS).filter((key) => !economy.isHidden(key));

function priceOf(key) {
  const item = ITEMS[key];
  const base = item.price;
  const category = categoryOf(item);

  const matching = economy
    .activeDiscounts()
    .filter((d) => d.target === 'all' || d.target === `cat:${category}` || d.target === `item:${key}`)
    .sort((a, b) => b.percent - a.percent || Number(Boolean(b.special)) - Number(Boolean(a.special)));

  const best = matching[0];
  if (!best) return { base, price: base, percent: 0, special: false, endsAt: null };

  return {
    base,
    price: Math.max(1, Math.round((base * (100 - best.percent)) / 100)),
    percent: best.percent,
    special: Boolean(best.special),
    endsAt: best.endsAt || null,
  };
}

function priceText(key) {
  const item = ITEMS[key];
  if (item.soon) return 'Coming soon';

  const info = priceOf(key);
  if (!info.percent) return economy.fmt(info.base);

  return `~~${economy.fmt(info.base)}~~ **${economy.fmt(info.price)}** (${info.percent}% off)`;
}

function itemLabel(key) {
  const item = ITEMS[key];
  if (!item) return key;
  if (item.type === 'colour') return `${item.emoji} ${item.name} colour`;
  if (item.type === 'role') return `${item.emoji} ${item.name} role`;
  return `${item.emoji} ${item.name}`;
}

function ownsItem(userId, key) {
  const item = ITEMS[key];
  const field = item && OWNED_FIELD[item.type];
  if (!field) return false;
  return (economy.peek(userId)[field] || []).includes(key);
}

// Picks a prize, gives it, and says what it was.
function rollBox(userId) {
  const total = BOX_PRIZES.reduce((sum, prize) => sum + prize.weight, 0);
  let roll = Math.random() * total;
  const prize = BOX_PRIZES.find((entry) => (roll -= entry.weight) < 0) || BOX_PRIZES[0];
  const u = economy.user(userId);

  if (prize.colour) {
    const free = Object.keys(ITEMS).filter((key) => ITEMS[key].type === 'colour' && !u.colours.includes(key));

    if (free.length) {
      const key = free[Math.floor(Math.random() * free.length)];
      u.colours.push(key);
      economy.touch();
      return { kind: 'colour', key };
    }

    economy.addVb(userId, 10);
    return { kind: 'vb', vb: 10 };
  }

  if (prize.entries) {
    economy.addExtra(userId, prize.entries);
    return { kind: 'entries', entries: prize.entries };
  }

  economy.addVb(userId, prize.vb);
  return { kind: 'vb', vb: prize.vb, jackpot: Boolean(prize.jackpot) };
}

function openBox(userId) {
  const r = rollBox(userId);

  if (r.kind === 'colour') return `the **${itemLabel(r.key)}**`;
  if (r.kind === 'entries') return `**${r.entries}× ${ITEMS.extra_entry.emoji} ${ITEMS.extra_entry.name}**`;
  return r.jackpot ? `**${economy.fmt(r.vb)}** (jackpot!)` : `**${economy.fmt(r.vb)}**`;
}

function grantItem(userId, key, amount = 1) {
  const item = ITEMS[key];
  if (!item || item.soon) return { ok: false };

  const u = economy.user(userId);

  if (item.type === 'entry') {
    economy.addExtra(userId, (item.amount || 1) * amount);
    return { ok: true };
  }

  if (item.type === 'discount') {
    const codes = [];

    for (let i = 0; i < amount; i += 1) {
      const entry = discounts.generate(item.percent, userId);
      discounts.giveTo(entry.code, userId);
      codes.push(entry);
    }

    return { ok: true, codes };
  }

  if (item.type === 'pass') {
    u.pass = (u.pass || 0) + amount;
    economy.touch();
    return { ok: true };
  }

  if (item.type === 'box') {
    const boxes = (item.amount || 1) * amount;
    u.boxes = (u.boxes || 0) + boxes;
    economy.touch();
    return { ok: true, boxes };
  }

  const field = OWNED_FIELD[item.type];

  if (field) {
    if (u[field].includes(key)) {
      economy.addVb(userId, item.price);
      return { ok: true, refunded: item.price };
    }

    u[field].push(key);
    economy.touch();
    return { ok: true, addRole: ['role', 'feature'].includes(item.type) ? item.roleId || null : null };
  }

  return { ok: false };
}

async function applyRole(guild, userId, roleId) {
  if (!guild || !roleId) return false;

  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return false;

  try {
    await member.roles.add(roleId, 'Void Bucks shop');
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  COUNTABLE,
  giveableKeys,
  menuChunks,
  visibleKeys,
  categoryOf,
  targetName,
  priceOf,
  vcPriceOf,
  saleLine,
  priceText,
  itemLabel,
  ownsItem,
  openBox,
  rollBox,
  grantItem,
  applyRole,
};
