// Everything you might want to tune for Void Bucks (VB) lives here.

const EXTRA_ENTRY_LIMITS = {
  '1480382650551111844': 7,
};

const DEFAULT_EXTRA_LIMIT = 3;

const maxExtraFor = (userId) => EXTRA_ENTRY_LIMITS[userId] || DEFAULT_EXTRA_LIMIT;
const hasExtraOverride = (userId) => Boolean(EXTRA_ENTRY_LIMITS[userId]);

module.exports = {
  maxExtraFor,
  hasExtraOverride,
  CURRENCY: 'VB',
  FOOTER: 'VB = Void Bucks',

  // Colour roles are created just above this role so the colour shows.
  MEMBER_ROLE_ID: '1496446108279242762',

  // Custom emojis (fall back to plain ones if the bot cannot use them).
  EMOJI: {
    tick: '<:green_tick_head:1573510507854303323>',
    cross: '<:red_x_head:1573510477215174869>',
    loading: '<:blue_loading_head:1573510444889546942>',
  },

  COUNTING: {
    reward: 5, // VB for every correct count
    cooldownMs: 60 * 60 * 1000, // each person can count once every hour
  },

  // Every achievement pays the same.
  ACHIEVEMENT_REWARD: 10,

  // Achievement messages all go here, with the achievement leaderboard stuck at the bottom.
  ACHIEVEMENT_CHANNEL_ID: '1573931945686208554',

  // VB for chatting: every `everyMessages` real messages pays `reward`.
  ACTIVITY: {
    everyMessages: 8,
    reward: 4,
    minGapMs: 20 * 1000, // messages sent faster than this do not count
    minChars: 4, // after links, mentions and emojis are removed
    dailyCapVb: 80, // most VB a person can earn from chatting per day
    recentSize: 8, // how many recent messages are checked for repeats
  },

  // Catching people who farm VB. Points add up inside the window, and reaching the limit is a strike.
  ABUSE: {
    windowMs: 10 * 60 * 1000,
    pointLimit: 12,
    rateDrop: 0.35, // every strike cuts their earn rate by this much
    minRate: 0.05,
    burstMs: 3000, // messages closer together than this count as a burst
    macroSpreadMs: 1500, // 6 counted messages all spaced almost the same = a macro
    ladder: [
      { action: 'warn' },
      { action: 'timeout', ms: 10 * 60 * 60 * 1000 },
      { action: 'timeout', ms: 24 * 60 * 60 * 1000 },
      { action: 'timeout', ms: 3 * 24 * 60 * 60 * 1000 },
      { action: 'timeout', ms: 7 * 24 * 60 * 60 * 1000 },
      { action: 'kick' },
      { action: 'ban' },
    ],
  },

  // /2x vb posts here and pings this role.
  BOOST_CHANNEL_ID: '1492832115006509127',
  BOOST_ROLE_ID: '1540984622165393428',

  MAX_SHOP_PRICE: 250,
  MAX_CUSTOM_ITEMS: 5,

  EXTRA_ENTRY_PRICE: 20,
  MAX_EXTRA_PER_GIVEAWAY: DEFAULT_EXTRA_LIMIT,

  // What a Mystery Box can open into. Higher weight = more common.
  BOX_PRIZES: [
    { weight: 35, vb: 10 },
    { weight: 25, vb: 20 },
    { weight: 15, vb: 35 },
    { weight: 10, entries: 1 },
    { weight: 7, colour: true },
    { weight: 2, vb: 100, jackpot: true },
  ],

  // Shop items. Everything costs 250 VB or less, except the biggest discount codes (5 VB per 1% off).
  ITEMS: {
    colour_red: { type: 'colour', name: 'Red', emoji: '🔴', price: 20, color: 0xed4245, roleId: '1573906214935461999', buttonStyle: 'Danger', desc: 'A bold red name' },
    colour_blue: { type: 'colour', name: 'Blue', emoji: '🔵', price: 20, color: 0x3b82f6, roleId: '1573906272980308118', buttonStyle: 'Primary', desc: 'A cool blue name' },
    colour_green: { type: 'colour', name: 'Green', emoji: '🟢', price: 20, color: 0x57f287, roleId: '1573906328760615052', buttonStyle: 'Success', desc: 'A fresh green name' },
    colour_gold: { type: 'colour', name: 'Gold', emoji: '🟡', price: 20, color: 0xfacc15, roleId: '1574275907860955247', desc: 'A shiny gold name' },
    colour_pink: { type: 'colour', name: 'Pink', emoji: '💗', price: 20, color: 0xec4899, roleId: '1574275991637991515', desc: 'A bright pink name' },
    colour_orange: { type: 'colour', name: 'Orange', emoji: '🟠', price: 20, color: 0xf97316, roleId: '1574276351723180135', desc: 'A warm orange name' },
    colour_cyan: { type: 'colour', name: 'Cyan', emoji: '💧', price: 20, color: 0x22d3ee, desc: 'An icy cyan name' },
    colour_mix: {
      type: 'colour',
      name: 'Neon',
      buttonStyle: 'Secondary',
      emoji: '🟣',
      roleId: '1573906385106894959',
      price: 45,
      color: 0xa855f7,
      gradient: [0xa855f7, 0xec4899, 0x3b82f6],
      desc: 'Purple, pink, blue blend',
    },
    colour_sunset: {
      type: 'colour',
      name: 'Sunset',
      emoji: '🌅',
      price: 45,
      roleId: '1574276875289759916',
      color: 0xf97316,
      gradient: [0xf97316, 0xec4899, 0xa855f7],
      desc: 'Orange, pink, purple blend',
    },
    colour_ocean: {
      type: 'colour',
      name: 'Ocean',
      emoji: '🌊',
      price: 45,
      roleId: '1574277034773839922',
      color: 0x3b82f6,
      gradient: [0x22d3ee, 0x3b82f6, 0x6366f1],
      desc: 'Cyan, blue, indigo blend',
    },
    colour_neon_red: { type: 'colour', name: 'Neon Red', emoji: '🟥', price: 45, color: 0xff1744, roleId: '1576844816346513508', buttonStyle: 'Danger', desc: 'A glowing neon red name' },

    extra_entry: {
      type: 'entry',
      name: 'Extra Giveaway Entry',
      emoji: '🎟️',
      price: 20,
      buttonStyle: 'Primary',
      desc: '+1 entry in a giveaway',
    },
    extra_entry3: {
      type: 'entry',
      name: 'Entry Bundle',
      emoji: '🎫',
      price: 50,
      amount: 3,
      buttonStyle: 'Primary',
      desc: '3 entries, cheaper in bulk',
    },
    mystery_box: {
      type: 'box',
      name: 'Mystery Box',
      emoji: '🎁',
      price: 15,
      buttonStyle: 'Success',
      desc: 'Random prize, up to 100 VB',
    },
    mystery_box3: {
      type: 'box',
      name: 'Mystery Box Bundle',
      emoji: '🧰',
      price: 40,
      amount: 3,
      buttonStyle: 'Success',
      desc: '3 Mystery Boxes, cheaper in bulk',
    },
    feature_images: {
      type: 'feature',
      name: 'Image / GIF Perms',
      emoji: '📸',
      price: 150,
      roleId: '1581928947657211999',
      buttonStyle: 'Primary',
      desc: 'Send images and GIFs in chat',
    },
    feature_links: {
      type: 'feature',
      name: 'Link Perms',
      emoji: '🔗',
      price: 80,
      roleId: '1581928985074335755',
      buttonStyle: 'Primary',
      desc: 'Send links with embeds',
    },
    feature_sound: {
      type: 'feature',
      name: 'Soundboard Perms',
      emoji: '🔊',
      price: 100,
      roleId: '1581929189718884392',
      buttonStyle: 'Primary',
      desc: 'Use the soundboard in voice',
    },
    role_legend: {
      type: 'role',
      name: 'Legend',
      emoji: '👑',
      price: 125,
      roleId: '1574191353124880544',
      buttonStyle: 'Secondary',
      desc: 'The Legend role, for good',
    },
    badge_star: {
      type: 'badge',
      name: 'Fallen Star',
      emoji: '⭐',
      price: 30,
      desc: 'Worn by those who shine even in the void',
    },
    badge_flame: {
      type: 'badge',
      name: 'Eternal Flame',
      emoji: '🔥',
      price: 30,
      desc: 'Burns long after everyone else has gone offline',
    },
    badge_bolt: { type: 'badge', name: 'Static', emoji: '⚡', price: 30, desc: 'Always first to react' },
    badge_clover: { type: 'badge', name: 'Cursed Luck', emoji: '🍀', price: 30, desc: 'Wins giveaways with suspicious frequency' },
    badge_moon: { type: 'badge', name: 'Midnight Shift', emoji: '🌙', price: 30, desc: 'Never sleeps, always typing' },
    badge_rocket: { type: 'badge', name: 'Escape Velocity', emoji: '🚀', price: 30, desc: 'Going places, fast' },
    badge_heart: { type: 'badge', name: 'Genuine', emoji: '❤️', price: 30, desc: 'Actually reads the messages' },
    badge_skull: { type: 'badge', name: 'No Chill', emoji: '💀', price: 30, desc: 'Survived the void and came back meaner' },
    badge_dragon: { type: 'badge', name: 'Elder', emoji: '🐉', price: 50, desc: 'Old enough to know where the bodies are buried' },
    badge_diamond: { type: 'badge', name: 'Flawless', emoji: '💎', price: 60, desc: 'Rarest badge in the shop — flex it' },
    title_walker: { type: 'title', name: 'Void Walker', titleText: 'void walker', emoji: '🌑', price: 40, desc: 'Shows "void walker" on your profile' },
    title_owl: { type: 'title', name: 'Night Owl', titleText: 'up at 3am', emoji: '🦉', price: 40, desc: 'Shows "up at 3am" on your profile' },
    title_grinder: { type: 'title', name: 'The Grind', titleText: 'always grinding', emoji: '⚙️', price: 40, desc: 'Shows "always grinding" on your profile' },
    title_lucky: { type: 'title', name: 'Lucky Charm', titleText: 'unnaturally lucky', emoji: '🎰', price: 40, desc: 'Shows "unnaturally lucky" on your profile' },
    title_gamer: { type: 'title', name: 'Pro Gamer', titleText: 'it\'s giving pro', emoji: '🎮', price: 40, desc: 'Shows "it\'s giving pro" on your profile' },
    title_voidborn: { type: 'title', name: 'Voidborn', titleText: 'born in the void', emoji: '🕳️', price: 60, desc: 'Shows "born in the void" on your profile' },
    title_legend: { type: 'title', name: 'Living Legend', titleText: 'living legend', emoji: '🏛️', price: 75, desc: 'Shows "living legend" on your profile' },
    title_champ: { type: 'title', name: 'Champion', titleText: 'actual menace', emoji: '🥇', price: 75, desc: 'Shows "actual menace" on your profile' },
    theme_midnight: { type: 'theme', name: 'Midnight Theme', emoji: '🌃', price: 35, color: 0x4f46e5, desc: 'Colours your profile midnight' },
    theme_crimson: { type: 'theme', name: 'Crimson Theme', emoji: '🩸', price: 35, color: 0xdc2626, desc: 'Colours your profile crimson' },
    theme_emerald: { type: 'theme', name: 'Emerald Theme', emoji: '💚', price: 35, color: 0x10b981, desc: 'Colours your profile emerald' },
    theme_gold: { type: 'theme', name: 'Gold Theme', emoji: '🌟', price: 35, color: 0xfacc15, desc: 'Colours your profile gold' },
    theme_pink: { type: 'theme', name: 'Bubblegum Theme', emoji: '🍬', price: 35, color: 0xec4899, desc: 'Colours your profile bubblegum' },
    theme_ice: { type: 'theme', name: 'Ice Theme', emoji: '❄️', price: 35, color: 0x67e8f9, desc: 'Colours your profile ice' },
    theme_sunset: { type: 'theme', name: 'Ember Theme', emoji: '🔶', price: 35, color: 0xf97316, desc: 'Colours your profile ember' },
    theme_violet: { type: 'theme', name: 'Violet Theme', emoji: '🟪', price: 35, color: 0x8b5cf6, desc: 'Colours your profile violet' },
    disc_5: { type: 'discount', name: '5% Off Code', emoji: '🎟️', percent: 5, price: 25, buttonStyle: 'Primary', desc: 'One-time 5% off code for build, dig and tree gear services' },
    disc_10: { type: 'discount', name: '10% Off Code', emoji: '🎟️', percent: 10, price: 50, buttonStyle: 'Primary', desc: 'One-time 10% off code for build, dig and tree gear services' },
    disc_15: { type: 'discount', name: '15% Off Code', emoji: '🎟️', percent: 15, price: 75, buttonStyle: 'Primary', desc: 'One-time 15% off code for build, dig and tree gear services' },
    disc_20: { type: 'discount', name: '20% Off Code', emoji: '🎟️', percent: 20, price: 100, buttonStyle: 'Primary', desc: 'One-time 20% off code for build, dig and tree gear services' },
    disc_25: { type: 'discount', name: '25% Off Code', emoji: '🎟️', percent: 25, price: 125, buttonStyle: 'Primary', desc: 'One-time 25% off code for build, dig and tree gear services' },
    disc_30: { type: 'discount', name: '30% Off Code', emoji: '🎟️', percent: 30, price: 150, buttonStyle: 'Primary', desc: 'One-time 30% off code for build, dig and tree gear services' },
    disc_40: { type: 'discount', name: '40% Off Code', emoji: '🎟️', percent: 40, price: 200, buttonStyle: 'Primary', desc: 'One-time 40% off code for build, dig and tree gear services' },
    disc_50: { type: 'discount', name: '50% Off Code', emoji: '🎟️', percent: 50, price: 250, buttonStyle: 'Primary', desc: 'One-time 50% off code for build, dig and tree gear services' },
    disc_60: { type: 'discount', name: '60% Off Code', emoji: '🎟️', percent: 60, price: 300, buttonStyle: 'Primary', desc: 'One-time 60% off code for build, dig and tree gear services' },
    disc_70: { type: 'discount', name: '70% Off Code', emoji: '🎟️', percent: 70, price: 350, buttonStyle: 'Primary', desc: 'One-time 70% off code for build, dig and tree gear services' },
    custom_role: {
      type: 'custom',
      name: 'Custom Role',
      emoji: '✨',
      price: 250,
      soon: true,
      desc: 'Your own role. Coming soon',
    },
  },
};
