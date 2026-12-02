const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { box } = require('./box');
const { formatAmount } = require('./giveawayTotal');

const DATA_DIR = process.env.DATA_DIR || '/app/data';
const FILE = path.join(DATA_DIR, 'discount-codes.json');

const TICK = '<:green_tick_head:1573510507854303323>';
const CROSS = '<:red_x_head:1573510477215174869>';

const STAFF_ROLE_ID = '1573229460004675615';
const SERVICES_CHANNEL_ID = '1573235956339707944';
const PREFIX = 'VoidsCove-';
const MIN_PERCENT = 1;
const MAX_PERCENT = 70;

const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    return {};
  }
}

function save(data) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('[discounts] could not save:', err);
  }
}

const keyOf = (code) => String(code || '').trim().toLowerCase();

function makeCode(data) {
  for (let tries = 0; tries < 50; tries += 1) {
    let tail = '';
    for (let i = 0; i < 8; i += 1) tail += CHARS[crypto.randomInt(CHARS.length)];
    const code = `${PREFIX}${tail}`;
    if (!data[keyOf(code)]) return code;
  }
  throw new Error('could not make a unique code');
}

function generate(percent, createdBy) {
  const data = load();
  const code = makeCode(data);

  data[keyOf(code)] = {
    code,
    percent,
    createdBy,
    createdAt: Date.now(),
    ownerId: null,
    usedAt: null,
    usedBy: null,
    price: null,
    finalPrice: null,
  };

  save(data);
  return data[keyOf(code)];
}

const find = (code) => load()[keyOf(code)] || null;

function giveTo(code, userId) {
  const data = load();
  const entry = data[keyOf(code)];
  if (!entry) return null;

  entry.ownerId = userId;
  entry.givenAt = Date.now();
  save(data);
  return entry;
}

// Marks the code as used. Returns null when it is missing or already used.
function redeem(code, staffId, price, finalPrice) {
  const data = load();
  const entry = data[keyOf(code)];
  if (!entry || entry.usedAt) return null;

  entry.usedAt = Date.now();
  entry.usedBy = staffId;
  entry.price = price;
  entry.finalPrice = finalPrice;
  save(data);
  return entry;
}

// "10m", "2.5b", "1,500k" or a plain number.
function parsePrice(text) {
  const match = String(text || '')
    .trim()
    .match(/^\$?\s*(\d[\d,]*(?:\.\d+)?)\s*([kmbt])?$/i);

  if (!match) return null;

  const number = parseFloat(match[1].replace(/,/g, ''));
  const mult = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[(match[2] || '').toLowerCase()] || 1;
  const value = Math.round(number * mult);

  return Number.isFinite(value) && value > 0 ? value : null;
}

const money = (value) => formatAmount(value);

const canRedeem = (member) =>
  Boolean(member) && (member.permissions.has('Administrator') || member.roles.cache.has(STAFF_ROLE_ID));

/* ---------- messages ---------- */

const generatedBox = (entry) =>
  box([
    `## 🎟️ Discount code made`,
    `**Code:** \`${entry.code}\`\n**Discount:** ${entry.percent}% off\n**Uses:** 1`,
    '-# Give it to someone with `/disc give`.',
  ]);

const giftBox = (entry) =>
  box([
    '## 🎁 You got a discount!',
    `You got **${entry.percent}% off** the **Build services** (build, dig and tree gear).`,
    `**Your code:** \`${entry.code}\`\n**Uses:** 1`,
    `Open a ticket in <#${SERVICES_CHANNEL_ID}> (voidscove services) and give staff your code before you pay.`,
  ]);

const usedBox = (entry, price, finalPrice) =>
  box([
    `## ${TICK} Code used successfully`,
    `**Code:** \`${entry.code}\`\n**Discount:** ${entry.percent}% off`,
    `**Build price:** ${money(price)}\n**You save:** ${money(price - finalPrice)}\n**New price:** **${money(finalPrice)}**`,
  ]);

const usedDmBox = (entry, price, finalPrice) =>
  box([
    `## ${TICK} Your code was used`,
    `Your code \`${entry.code}\` (${entry.percent}% off) was just used on a build.`,
    `**Price:** ${money(price)} → **${money(finalPrice)}**`,
    '-# Codes only work once, so this one is finished.',
  ]);

function statusBox(code, entry) {
  if (!entry) return box(`${CROSS} **Invalid code.** That code doesn't exist.`);

  if (entry.usedAt) {
    return box([
      `${CROSS} **Already used**`,
      `\`${entry.code}\` was used <t:${Math.floor(entry.usedAt / 1000)}:R>.`,
    ]);
  }

  return box([
    `${TICK} **Valid, not used yet**`,
    `\`${entry.code}\`  ·  **${entry.percent}% off**  ·  1 use`,
  ]);
}

module.exports = {
  TICK,
  CROSS,
  STAFF_ROLE_ID,
  SERVICES_CHANNEL_ID,
  MIN_PERCENT,
  MAX_PERCENT,
  generate,
  find,
  giveTo,
  redeem,
  parsePrice,
  money,
  canRedeem,
  generatedBox,
  giftBox,
  usedBox,
  usedDmBox,
  statusBox,
};
