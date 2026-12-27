const settings = require('./vcSettings');

const PRESETS = {
  default: { name: 'Void Blue', emoji: '🌀', color: 0x3b82f6, icon: '🛒', group: 'colour', greeting: null },
  halloween: { name: 'Halloween', emoji: '🎃', color: 0xf97316, icon: '🎃', group: 'holiday', greeting: '🎃  Happy Halloween from VoidsCove' },
  christmas: { name: 'Christmas', emoji: '🎄', color: 0xdc2626, icon: '🎄', group: 'holiday', greeting: '🎄  Merry Christmas from VoidsCove' },
  newyear: { name: 'New Year', emoji: '🎆', color: 0xfacc15, icon: '🎆', group: 'holiday', greeting: '🎆  Happy New Year from VoidsCove' },
  valentines: { name: "Valentine's Day", emoji: '💘', color: 0xec4899, icon: '💘', group: 'holiday', greeting: "💘  Happy Valentine's Day from VoidsCove" },
  easter: { name: 'Easter', emoji: '🐣', color: 0xa78bfa, icon: '🐣', group: 'holiday', greeting: '🐣  Happy Easter from VoidsCove' },
  stpatricks: { name: "St Patrick's Day", emoji: '🍀', color: 0x22c55e, icon: '🍀', group: 'holiday', greeting: "🍀  Happy St Patrick's Day from VoidsCove" },
  thanksgiving: { name: 'Thanksgiving', emoji: '🦃', color: 0xb45309, icon: '🦃', group: 'holiday', greeting: '🦃  Happy Thanksgiving from VoidsCove' },
  summer: { name: 'Summer', emoji: '🌴', color: 0x14b8a6, icon: '🌴', group: 'holiday', greeting: '🌴  Summer vibes at VoidsCove' },
  winter: { name: 'Winter', emoji: '❄️', color: 0x67e8f9, icon: '❄️', group: 'holiday', greeting: '❄️  Winter at VoidsCove' },
  blackfriday: { name: 'Black Friday', emoji: '🖤', color: 0x27272a, icon: '🛍️', group: 'holiday', greeting: '🖤  Black Friday at VoidsCove' },
  red: { name: 'Red', emoji: '🔴', color: 0xef4444, icon: '🛒', group: 'colour', greeting: null },
  orange: { name: 'Orange', emoji: '🟠', color: 0xf97316, icon: '🛒', group: 'colour', greeting: null },
  yellow: { name: 'Yellow', emoji: '🟡', color: 0xfacc15, icon: '🛒', group: 'colour', greeting: null },
  green: { name: 'Green', emoji: '🟢', color: 0x22c55e, icon: '🛒', group: 'colour', greeting: null },
  teal: { name: 'Teal', emoji: '🩵', color: 0x14b8a6, icon: '🛒', group: 'colour', greeting: null },
  cyan: { name: 'Cyan', emoji: '💧', color: 0x22d3ee, icon: '🛒', group: 'colour', greeting: null },
  indigo: { name: 'Indigo', emoji: '🔷', color: 0x6366f1, icon: '🛒', group: 'colour', greeting: null },
  purple: { name: 'Purple', emoji: '🟣', color: 0xa855f7, icon: '🛒', group: 'colour', greeting: null },
  pink: { name: 'Pink', emoji: '💗', color: 0xec4899, icon: '🛒', group: 'colour', greeting: null },
  white: { name: 'White', emoji: '⚪', color: 0xf4f4f5, icon: '🛒', group: 'colour', greeting: null },
};

const keysOf = (group) => Object.keys(PRESETS).filter((key) => PRESETS[key].group === group);

const HOLIDAYS = keysOf('holiday');
const COLOURS = keysOf('colour');

const hexOf = (color) => `#${Number(color).toString(16).padStart(6, '0').toUpperCase()}`;

function parseHex(input) {
  let raw = String(input || '').trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(raw)) raw = raw.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/.test(raw)) return null;
  return parseInt(raw, 16);
}

function current() {
  const theme = settings.get().theme;

  if (theme.custom != null) {
    return { key: 'custom', name: `Custom ${hexOf(theme.custom)}`, emoji: '🎨', color: theme.custom, icon: '🛒', group: 'custom', greeting: null };
  }

  const key = PRESETS[theme.preset] ? theme.preset : 'default';
  return { key, ...PRESETS[key] };
}

const color = () => current().color;
const icon = () => current().icon;
const greeting = () => current().greeting;

function set(key) {
  if (!PRESETS[key]) return false;
  settings.setTheme(key, null);
  return true;
}

function setCustom(color) {
  settings.setTheme('custom', color);
}

module.exports = { PRESETS, HOLIDAYS, COLOURS, hexOf, parseHex, current, color, icon, greeting, set, setCustom };
