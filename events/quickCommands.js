const { MessageFlags } = require('discord.js');
const { box } = require('../utils/box');
const { isMod } = require('../utils/permissions');
const { remind } = require('../utils/ticketRemind');
const { setSlowmode } = require('../utils/slowmode');
const fun = require('../utils/funCommands');
const { avatarCard, userCard, serverCard } = require('../utils/infoCards');

// Short v! commands. Some also exist as slash commands, the ones in /prefix are v! only.
// The fun ones are in utils/funCommands.js.
const PREFIX = 'v!';
const NO_PING = { parse: [], repliedUser: false };

const idOf = (text) => (/^<@!?(\d{15,25})>$/.exec(text || '') || /^(\d{15,25})$/.exec(text || ''))?.[1] || null;

async function say(message, payload) {
  const body = typeof payload === 'string' ? { content: payload } : payload;
  const clean = { ...body, flags: (body.flags || 0) & ~MessageFlags.Ephemeral, allowedMentions: NO_PING };
  const sent = await message.reply(clean).catch(() => null);
  return sent || message.channel.send({ ...clean, allowedMentions: { parse: [] } }).catch(() => null);
}

const fail = (message, text) => say(message, box(`❌ ${text}`));
const show = (message, result) => say(message, box(`${result.ok ? '✅' : '❌'} ${result.text}`));

const ticket = require('../commands/ticket');
const mute = require('../prefix/mute');
const lockdown = require('../prefix/lockdown');
const level = require('../prefix/level');
const leaderboard = require('../prefix/leaderboard');

// Lets a slash command run from a normal message.
function run(message, command, { sub = null, user = null, text = null } = {}) {
  return command.execute({
    id: message.id,
    user: message.author,
    member: message.member,
    guild: message.guild,
    guildId: message.guildId,
    channel: message.channel,
    channelId: message.channelId,
    client: message.client,
    options: { getSubcommand: () => sub, getUser: () => user, getString: () => text },
    reply: (payload) => say(message, payload),
    editReply: (payload) => say(message, payload),
    deferReply: async () => null,
  });
}

async function findUser(message, text) {
  const id = idOf(text);
  return id ? message.client.users.fetch(id).catch(() => null) : null;
}

// The person who was pinged, or whoever typed it if nobody was.
async function userOrSelf(message, text) {
  return text ? findUser(message, text) : message.author;
}

const BOARDS = ['vouches', 'achievements', 'vb'];
const NOBODY = 'I could not find that person.';

const COMMANDS = {
  async remind(message, args) {
    const { guild, channel, member, client } = message;
    return show(message, await remind({ guild, channel, member, client, note: args.join(' ') || null }));
  },

  async add(message, args) {
    const user = await findUser(message, args[0]);
    if (!user) return fail(message, 'Use it like this: `v!add @user`');
    return run(message, ticket, { sub: 'add', user });
  },

  async rename(message, args) {
    if (!args.length) return fail(message, 'Use it like this: `v!rename new name`');
    return run(message, ticket, { sub: 'rename', text: args.join(' ') });
  },

  async mute(message, args) {
    const user = await findUser(message, args[0]);
    if (!user) return fail(message, 'Use it like this: `v!mute @user reason`');
    return run(message, mute, { user, text: args.slice(1).join(' ') || null });
  },

  lock: (message) => run(message, lockdown, { sub: 'lock' }),
  unlock: (message) => run(message, lockdown, { sub: 'unlock' }),

  async slowmode(message, args) {
    if (!isMod(message.member)) return fail(message, "You can't use this command.");
    const { guild, channel, author } = message;
    return show(message, await setSlowmode({ guild, channel, user: author, input: args[0] }));
  },

  async avatar(message, args) {
    const user = await userOrSelf(message, args[0]);
    if (!user) return fail(message, NOBODY);
    return say(message, avatarCard(user, await message.guild.members.fetch(user.id).catch(() => null)));
  },

  async userinfo(message, args) {
    const user = await userOrSelf(message, args[0]);
    if (!user) return fail(message, NOBODY);
    return say(message, userCard(user, await message.guild.members.fetch(user.id).catch(() => null)));
  },

  serverinfo: (message) => say(message, serverCard(message.guild)),

  async level(message, args) {
    if (args[0]?.toLowerCase() === 'lb') return run(message, level, { sub: 'lb' });
    const user = await userOrSelf(message, args[0]);
    if (!user) return fail(message, NOBODY);
    return run(message, level, { sub: 'see', user });
  },

  async lb(message, args) {
    const type = args[0]?.toLowerCase();
    if (type && !BOARDS.includes(type)) return fail(message, `Pick one of: ${BOARDS.map((b) => `\`${b}\``).join(', ')}`);
    return run(message, leaderboard, { text: type || null });
  },

  ping: (message) => say(message, box(`🏓 ${Math.max(0, Math.round(message.client.ws.ping))}ms`)),
};

COMMANDS.sm = COMMANDS.slowmode;
COMMANDS.av = COMMANDS.avatar;
COMMANDS.ui = COMMANDS.userinfo;
COMMANDS.si = COMMANDS.serverinfo;

async function handle(message) {
  if (!message.guild || !message.author || message.author.bot || message.webhookId || message.system) return;

  const raw = message.content || '';
  if (raw.slice(0, PREFIX.length).toLowerCase() !== PREFIX) return;

  const [name, ...args] = raw.slice(PREFIX.length).trim().split(/\s+/);
  const key = String(name || '').toLowerCase();
  const joke = fun.find(key);
  if (!joke && !Object.hasOwn(COMMANDS, key)) return;

  // message.member reads the member cache, so fetching fills it in.
  if (!message.member) await message.guild.members.fetch(message.author.id).catch(() => null);
  if (!message.member) return;

  try {
    if (joke) {
      const answer = await joke(message, args, { userOrSelf, findUser });
      if (answer) await say(message, box(answer));
      return;
    }
    await COMMANDS[key](message, args);
  } catch (err) {
    console.error(`[quick commands] ${key} failed:`, err);
    await fail(message, 'Something went wrong. Check my permissions here.');
  }
}

module.exports = {
  name: 'quickCommands',

  register(client) {
    client.on('messageCreate', (message) => {
      handle(message).catch((err) => console.error('[quick commands] error:', err));
    });
  },
};
