const crypto = require('crypto');

// Joke commands: v!aura, v!roast and so on. Each one returns the text to send.

const COOLDOWN_MS = 3000;
const lastUse = new Map();

const pick = (list) => list[crypto.randomInt(list.length)];
const NOBODY = '❌ I could not find that person.';

// Same score all day, so nobody can spam it until they get a good one.
function daily(name, ...ids) {
  const day = new Date().toISOString().slice(0, 10);
  const hash = crypto.createHash('sha256').update([name, day, ...ids.sort()].join(':')).digest();
  return hash.readUInt32BE(0) / 0x100000000;
}

const between = (roll, min, max) => min + Math.floor(roll * (max - min + 1));
const bar = (percent) => '█'.repeat(Math.round(percent / 10)) + '░'.repeat(10 - Math.round(percent / 10));
const tier = (score, tiers) => tiers.find(([min]) => score >= min)[1];

// A percent meter about one person.
const meter = (key, emoji, label, tiers) => async (message, args, { userOrSelf }) => {
  const user = await userOrSelf(message, args[0]);
  if (!user) return NOBODY;
  const score = between(daily(key, user.id), 0, 100);
  return `${emoji} ${user} is **${score}%** ${label}\n\`${bar(score)}\`\n-# ${tier(score, tiers)}`;
};

// A random 1 to 12 inches, new every time.
const inches = (emoji, line, tiers) => async (message, args, { userOrSelf }) => {
  const user = await userOrSelf(message, args[0]);
  if (!user) return NOBODY;
  const size = crypto.randomInt(1, 13);
  return `${emoji} ${line.replace('{user}', String(user)).replace('{size}', `**${size} inch**`)}\n-# ${tier(size, tiers)}`;
};

// One person does something to another.
const action = (emoji, lines, self) => async (message, args, { findUser }) => {
  const user = await findUser(message, args[0]);
  if (!user) return '❌ Ping someone.';
  if (user.id === message.author.id) return `${emoji} ${self}`;
  return `${emoji} ${pick(lines).replaceAll('{a}', String(message.author)).replaceAll('{b}', String(user))}`;
};

const EIGHT_BALL = ['Yeah', 'Nah', '100%', 'Not a chance', 'Ask me after I eat', 'Probably', 'Yes but you will regret it', 'Even I know that is a no', 'Maybe if you touch grass first', 'Trust, yes', 'I would not bet spawners on it', 'Who told you that was a good idea'];

const ROASTS = [
  '{b} dies to fall damage in creative.',
  '{b} would get scammed by a villager.',
  '{b} types /spawn and still gets lost.',
  '{b} brings a wooden hoe to a base raid.',
  '{b} has 3 FPS and blames their teammates.',
  '{b} would lose a 1v1 to an armor stand.',
  '{b} puts "good at PvP" on a staff application.',
  '{b} plays with the sound off and still gets jumpscared.',
  '{b} digs straight down and acts surprised.',
  "{b}'s base got raided by a pig.",
];

const COMMANDS = {
  async aura(message, args, { userOrSelf }) {
    const user = await userOrSelf(message, args[0]);
    if (!user) return NOBODY;
    const score = between(daily('aura', user.id), -1000, 1000) * 10;
    const note = tier(score, [[7000, 'Main character.'], [2000, 'Pretty solid.'], [-2000, 'Mid.'], [-7000, 'Lay low for a bit.'], [-Infinity, 'It is so over.']]);
    return `✨ ${user} has **${score > 0 ? '+' : ''}${score.toLocaleString('en-US')} aura** today\n-# ${note}`;
  },

  async iq(message, args, { userOrSelf }) {
    const user = await userOrSelf(message, args[0]);
    if (!user) return NOBODY;
    const score = between(daily('iq', user.id), 1, 200);
    const note = tier(score, [[160, 'Someone check for cheats.'], [110, 'Can do redstone.'], [70, 'Good enough.'], [30, 'Eats the crayons.'], [0, 'Outsmarted by a zombie.']]);
    return `🧠 ${user} has **${score} IQ** today\n-# ${note}`;
  },

  rizz: meter('rizz', '😎', 'rizz', [[80, 'Unreal.'], [50, 'Not bad.'], [20, 'Needs work.'], [0, 'Got left on read by a bot.']]),
  sus: meter('sus', '📮', 'sus', [[80, 'Vote them out.'], [50, 'Where were you?'], [20, 'Kinda clean.'], [0, 'Did their tasks.']]),
  skill: meter('skill', '🎮', 'skilled', [[80, 'Locked in.'], [50, 'Carries sometimes.'], [20, 'Gets carried.'], [0, 'Skill issue.']]),
  npc: meter('npc', '🤖', 'NPC', [[80, 'Only has 3 voice lines.'], [50, 'Stands around a lot.'], [20, 'Has some free will.'], [0, 'Real person.']]),
  cooked: meter('cooked', '🍳', 'cooked', [[80, 'Well done.'], [50, 'Medium.'], [20, 'Still raw.'], [0, 'They are the chef.']]),

  fish: inches('🎣', '{user} caught a {size} fish', [[12, 'Mount it on the wall.'], [8, 'Dinner is sorted.'], [4, 'Decent.'], [0, 'Throw it back.']]),
  sub: inches('🥪', '{user} got a {size} sub', [[12, 'Footlong secured.'], [8, 'Solid lunch.'], [4, 'Still hungry.'], [0, 'That is a crouton.']]),
  forehead: inches('📏', '{user} has a {size} forehead', [[12, 'Could land a plane on it.'], [8, 'Needs its own postcode.'], [4, 'Pretty normal.'], [0, 'Where did it go?']]),

  roast: action('🔥', ROASTS, 'You need my help for that?'),
  bonk: action('🔨', ['{a} bonked {b}.', '{a} bonked {b} into next week.', '{a} swung at {b} and missed. Embarrassing.'], 'You bonked yourself. Why?'),
  slap: action('🐟', ['{a} slapped {b} with a raw cod.', '{a} slapped {b}. It echoed.', '{b} dodged it and {a} fell over.'], 'You slapped yourself. Okay.'),
  hug: action('🫂', ['{a} hugged {b}.', '{a} gave {b} a massive hug.', '{a} went for a hug and {b} went for a handshake.'], 'Self hug. Respect.'),
  yeet: action('🚀', ['{a} yeeted {b} into the void.', '{a} yeeted {b}. They landed in lava.', '{a} tried to yeet {b} but skipped arm day.'], 'You jumped into the void by yourself.'),

  async duo(message, args, { findUser }) {
    const first = await findUser(message, args[0]);
    if (!first) return '❌ Ping someone.';
    const second = args[1] ? await findUser(message, args[1]) : message.author;
    if (!second) return NOBODY;
    if (first.id === second.id) return '👥 That is one person.';
    const score = between(daily('duo', first.id, second.id), 0, 100);
    const note = tier(score, [[80, 'Unstoppable.'], [50, 'Would win a few.'], [20, 'One of you is getting carried.'], [0, 'Team killing each other in a minute.']]);
    return `👥 ${first} and ${second} are a **${score}%** duo\n\`${bar(score)}\`\n-# ${note}`;
  },

  async '8ball'(message, args) {
    if (!args.length) return '❌ Ask me something, like `v!8ball will I win`';
    return `🎱 ${pick(EIGHT_BALL)}.`;
  },

  async flip() {
    return `🪙 **${pick(['Heads', 'Tails'])}**`;
  },

  async roll(message, args) {
    const max = args[0] ? Number(args[0]) : 6;
    if (!Number.isInteger(max) || max < 2 || max > 1000000) return '❌ Use it like this: `v!roll 100`';
    return `🎲 **${crypto.randomInt(1, max + 1).toLocaleString('en-US')}**\n-# 1 to ${max.toLocaleString('en-US')}`;
  },

  async choose(message, args) {
    const options = args.join(' ').split(',').map((o) => o.trim()).filter(Boolean);
    if (options.length < 2) return '❌ Use it like this: `v!choose pizza, burger, sushi`';
    return `🤔 **${pick(options).slice(0, 200)}**`;
  },
};

// Returns the command, or null. People on cooldown are ignored quietly.
function find(name) {
  if (!Object.hasOwn(COMMANDS, name)) return null;
  return async (message, args, tools) => {
    const now = Date.now();
    if (now - (lastUse.get(message.author.id) || 0) < COOLDOWN_MS) return null;
    lastUse.set(message.author.id, now);
    if (lastUse.size > 500) for (const [id, at] of lastUse) if (now - at > COOLDOWN_MS) lastUse.delete(id);
    return COMMANDS[name](message, args, tools);
  };
}

module.exports = { find, NAMES: Object.keys(COMMANDS) };
