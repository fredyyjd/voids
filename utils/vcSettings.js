const fs = require('fs');
const path = require('path');
const { ITEMS } = require('./economyConfig');
const cfg = require('./voidscoveConfig');

const DATA_DIR = process.env.DATA_DIR || '/app/data';
const FILE = path.join(DATA_DIR, 'vc_settings.json');

const baseItems = {};
const baseVc = { ...cfg.PRICES };

let state = null;

const blank = () => ({
  theme: { preset: 'default', custom: null },
  log: { channelId: cfg.LOG_CHANNEL_ID, off: [] },
  prices: {},
  vcPrices: {},
});

function load() {
  if (state) return state;

  try {
    const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const base = blank();
    state = {
      theme: { ...base.theme, ...(raw.theme || {}) },
      log: { ...base.log, ...(raw.log || {}) },
      prices: { ...(raw.prices || {}) },
      vcPrices: { ...(raw.vcPrices || {}) },
    };
  } catch {
    state = blank();
  }

  return state;
}

function save() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(load(), null, 2));
    fs.renameSync(tmp, FILE);
  } catch (err) {
    console.error('[vcSettings] could not save:', err.message);
  }
}

const get = () => load();

function setTheme(preset, custom = null) {
  load().theme = { preset: preset || 'default', custom };
  save();
}

function setLogChannel(channelId) {
  load().log.channelId = channelId;
  save();
}

function setLogOff(list) {
  load().log.off = [...new Set(list)];
  save();
}

const logChannelId = () => load().log.channelId || cfg.LOG_CHANNEL_ID;
const logEnabled = (category) => !load().log.off.includes(category);

function baseOf(key) {
  if (baseItems[key] == null && ITEMS[key]) baseItems[key] = ITEMS[key].price;
  return baseItems[key];
}

function setPrice(key, price) {
  const item = ITEMS[key];
  if (!item) return false;

  baseOf(key);
  load().prices[key] = price;
  item.price = price;
  save();
  return true;
}

function resetPrice(key) {
  const item = ITEMS[key];
  const base = baseOf(key);
  delete load().prices[key];
  if (item && base != null) item.price = base;
  save();
}

function resetAllPrices() {
  for (const key of Object.keys(load().prices)) {
    if (ITEMS[key] && baseItems[key] != null) ITEMS[key].price = baseItems[key];
  }
  for (const key of Object.keys(load().vcPrices)) {
    if (baseVc[key] != null) cfg.PRICES[key] = baseVc[key];
  }
  load().prices = {};
  load().vcPrices = {};
  save();
}

function setVcPrice(key, price) {
  if (baseVc[key] == null) return false;
  load().vcPrices[key] = price;
  cfg.PRICES[key] = price;
  save();
  return true;
}

function resetVcPrice(key) {
  delete load().vcPrices[key];
  if (baseVc[key] != null) cfg.PRICES[key] = baseVc[key];
  save();
}

function applyPrices() {
  const { prices, vcPrices } = load();

  for (const [key, price] of Object.entries(prices)) {
    if (!ITEMS[key]) continue;
    baseOf(key);
    ITEMS[key].price = price;
  }

  for (const [key, price] of Object.entries(vcPrices)) {
    if (baseVc[key] != null) cfg.PRICES[key] = price;
  }
}

const isChanged = (key) => load().prices[key] != null;
const isVcChanged = (key) => load().vcPrices[key] != null;
const basePrice = (key) => baseOf(key);
const baseVcPrice = (key) => baseVc[key];
const changedCount = () => Object.keys(load().prices).length + Object.keys(load().vcPrices).length;

module.exports = {
  get,
  setTheme,
  setLogChannel,
  setLogOff,
  logChannelId,
  logEnabled,
  setPrice,
  resetPrice,
  resetAllPrices,
  setVcPrice,
  resetVcPrice,
  applyPrices,
  isChanged,
  isVcChanged,
  basePrice,
  baseVcPrice,
  changedCount,
};
