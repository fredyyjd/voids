const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { box, priv } = require('./box');
const config = require('../config.json');
const { isMod } = require('./permissions');
const { hasBypassRole } = require('./staffBypass');
const {
  loadGiveaways,
  saveGiveaways,
  announceWinners,
} = require('./giveawayManager');
const { addGiveawayPrize } = require('./giveawayTotal');
const gamesLock = require('./gamesLock');

/* =========================================================
   Shared helpers for the mini games
========================================================= */

// channelId -> { name, typing }. One game per channel at a time.
const active = new Map();

// Thrown when /game stop is used; run() swallows it.
class GameStopped extends Error {}

const isStopped = (channelId) => Boolean(active.get(channelId)?.stopped);

function assertRunning(channelId) {
  if (isStopped(channelId)) throw new GameStopped('stopped');
}

// Registers a collector with the running game so /game stop can end it at once.
function track(channelId, col) {
  const entry = active.get(channelId);
  if (entry) {
    entry.collectors.add(col);
    col.once('end', () => entry.collectors.delete(col));
    if (entry.stopped) col.stop('stopped');
  }
  return col;
}

/* ---------- looks ---------- */

const ICONS = {
  'last to stop typing': '⌨️',
  'closest to the number': '🎯',
  'elimination roulette': '🔫',
  'boat race': '🚣',
  'rock paper scissors tournament': '✂️',
  'hot potato': '🥔',
  'typing race': '⚡',
  'trivia knockout': '🧠',
  'highest dice roll': '🎲',
  'pick the winning chest': '🧰',
  "don't press the button": '🔴',
  'number elimination': '🔢',
  'guess the number': '🔮',
  'word scramble': '🔤',
  'math race': '➗',
  'reaction test': '⚡',
  'defuse the bomb': '💣',
  'heads or tails': '🪙',
  'memory match': '🧩',
  'emoji hunt': '🔎',
};

const titleCase = (s) => String(s).replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase());

// "## 🥔 Hot Potato"
const head = (t) => `## ${ICONS[t] || '🎮'} ${titleCase(t)}`;

// Capitalises the first letter of a sentence.
const cap = (s) => (typeof s === 'string' && s ? s[0].toUpperCase() + s.slice(1) : s);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const nm = (id) => `<@${id}>`;
const uid = () => Math.random().toString(36).slice(2, 8);

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- games channel ---------- */

function gamesChannelId() {
  const id = config.gamesChannelId;
  return id && !String(id).startsWith('PUT_') ? String(id) : null;
}

function typingActive(channelId) {
  return Boolean(active.get(channelId)?.typing);
}

// Games channel rule: if no typing game is running, delete whatever gets typed.
async function enforceGamesChannel(message) {
  const id = gamesChannelId();
  if (!id || message.channelId !== id) return false;
  if (typingActive(id)) return false;

  // max perms can always type here
  if (message.member?.permissions?.has('Administrator')) return false;
  if (hasBypassRole(message.member)) return false;

  if (
    config.gamesChannelStaffBypass &&
    message.member?.permissions?.has('ManageMessages')
  ) {
    return false;
  }

  await message.delete().catch(() => {});
  return true;
}

/* ---------- sending ---------- */

// Plain flat box. `users` = who is allowed to be pinged by it.
function say(channel, parts, { rows = [], users = [] } = {}) {
  assertRunning(channel.id);
  return channel.send({
    ...box(parts, { rows }),
    allowedMentions: { parse: [], users },
  });
}

const edit = (msg, parts, rows = []) => {
  assertRunning(msg.channelId);
  return msg.edit(box(parts, { rows })).catch(() => {});
};

async function winnerBox(channel, title, ids) {
  const entry = active.get(channel.id);

  // With a prize, one claim card is the winner announcement.
  if (entry?.prize && ids.length && !entry.awarded) return awardPrize(channel, ids, titleCase(title));

  const many = ids.length > 1;
  const list = ids.map((id) => `### 👑  ${nm(id)}`).join('\n');

  await say(
    channel,
    [`# 🏆  ${many ? 'Winners' : 'Winner'}`, `-# ${titleCase(title)}`, list || 'Nobody'],
    { users: ids }
  );
}

// If the game has a prize: record it like a giveaway (so the existing
// Claim Prize button + ticket flow works), add it to the total given away,
// and send the claim card, the "check your DMs" ping and the DMs.
async function awardPrize(channel, ids, title = null) {
  const entry = active.get(channel.id);
  if (!entry?.prize || !ids.length || entry.awarded) return;
  entry.awarded = true;

  const key = `game_${uid()}${uid()}`;
  const giveaways = loadGiveaways();

  giveaways[key] = {
    game: true,
    gameTitle: title,
    guildId: channel.guildId,
    channelId: channel.id,
    prize: entry.prize,
    hostId: entry.hostId,
    winners: ids,
    winnerCount: ids.length,
    claimed: [],
    entrants: ids,
    ended: true,
    endedAt: Date.now(),
  };
  saveGiveaways(giveaways);

  await announceWinners(channel.client, channel, key);

  // one prize per winner
  for (let i = 0; i < ids.length; i++) {
    addGiveawayPrize(channel.client, channel.guildId, entry.prize);
  }
}

/* ---------- lock countdown ---------- */

const LOCK_SECONDS = 7;

// Locks the channel for a few seconds so nobody can pre-type, then unlocks
// it so everybody starts typing at the same moment.
async function legacyLockFor(channel, seconds = LOCK_SECONDS) {
  const everyone = channel.guild.roles.everyone;
  const prev = channel.permissionOverwrites.cache.get(everyone.id);
  const original = prev?.deny?.has('SendMessages') ? false : prev?.allow?.has('SendMessages') ? true : null;
  const opens = Math.floor(Date.now() / 1000) + seconds;

  const note = await say(channel, `🔒 **Channel locked** · opens <t:${opens}:R>`).catch(() => null);

  const locked = await channel.permissionOverwrites
    .edit(everyone, { SendMessages: false }, { reason: 'typing game starting' })
    .then(() => true)
    .catch(() => false);

  if (!locked && note) await edit(note, '⏳ Get ready · starting soon');

  let unlocked = false;
  const unlock = async () => {
    if (!locked || unlocked) return;
    unlocked = true;
    await channel.permissionOverwrites
      .edit(everyone, { SendMessages: original }, { reason: 'typing game started' })
      .catch((err) => console.error('[games] could not unlock channel:', err.message));
  };

  const entry = active.get(channel.id);
  if (entry) entry.unlock = unlock;

  try {
    await sleep(seconds * 1000);
  } finally {
    await unlock();
  }

  if (note) await edit(note, '🔓 **GO!**');
  return locked;
}

async function lockFor(channel, seconds = LOCK_SECONDS) {
  if (!gamesLock.isGamesChannel(channel.id)) return legacyLockFor(channel, seconds);

  const opens = Math.floor(Date.now() / 1000) + seconds;
  const note = await say(channel, `🔒 **Channel locked** · opens <t:${opens}:R>`).catch(() => null);

  const locked = await gamesLock.lockAfterGame(channel, 'typing game starting');
  if (!locked && note) await edit(note, '⏳ Get ready · starting soon');

  const entry = active.get(channel.id);
  let unlocked = false;
  const unlock = async () => {
    if (unlocked) return;
    unlocked = true;
    await gamesLock.openForGame(channel, entry?.name || 'game');
  };
  if (entry) entry.unlock = unlock;

  await sleep(seconds * 1000);
  if (isStopped(channel.id)) return locked;

  await unlock();
  if (note) await edit(note, '🔓 **GO!**');
  return locked;
}

/* ---------- /game stop ---------- */

async function stopGame(interaction) {
  const entry = active.get(interaction.channelId);

  if (!entry) {
    return interaction.reply(priv(box('❌ No game is running in this channel.')));
  }

  const allowed =
    entry.hostId === interaction.user.id ||
    isMod(interaction.member) ||
    interaction.memberPermissions?.has('Administrator') ||
    interaction.memberPermissions?.has('ManageGuild');

  if (!allowed) {
    return interaction.reply(priv(box('❌ Only the host or staff can stop this game.')));
  }

  entry.stopped = true;
  for (const col of [...entry.collectors]) col.stop('stopped');

  await interaction.reply({
    ...box(`🛑 ${nm(interaction.user.id)} stopped the ${entry.name} game${entry.prize && !entry.awarded ? ' · no prize was given' : ''}`),
    allowedMentions: { parse: [] },
  });
}

/* ---------- running a game ---------- */

// Checks channel rules, registers the game, always cleans up.
async function run(interaction, name, typing, fn) {
  const only = gamesChannelId();

  if (only && interaction.channelId !== only) {
    return interaction.reply(priv(box(`❌ Games are played in <#${only}>.`)));
  }

  if (active.has(interaction.channelId)) {
    return interaction.reply(priv(box('❌ A game is already running in this channel.')));
  }

  const prize = interaction.options?.getString?.('prize')?.trim() || null;

  // same people who can run /giveaway start, plus max perms and Manage Server
  const canPrize =
    isMod(interaction.member) ||
    interaction.memberPermissions?.has('Administrator') ||
    interaction.memberPermissions?.has('ManageGuild');

  if (prize && !canPrize) {
    return interaction.reply(priv(box("❌ You can't add a prize.")));
  }

  active.set(interaction.channelId, {
    name,
    typing,
    prize,
    hostId: interaction.user.id,
    stopped: false,
    collectors: new Set(),
    unlock: null,
  });

  try {
    if (prize) await say(interaction.channel, `🎁 **Prize:** ${prize}`);
    await fn();
  } catch (err) {
    if (err instanceof GameStopped) return;
    console.error(`[games] ${name} crashed:`, err);
    await say(interaction.channel, '❌ The game crashed.').catch(() => {});
  } finally {
    active.delete(interaction.channelId);
    if (typing) await gamesLock.lockAfterGame(interaction.channel, 'message entry game ended').catch(() => {});
  }
}

// Message collector as a promise (resolves when it ends).
function collectMessages(channel, { filter, time, max, onCollect }) {
  return new Promise((resolve) => {
    const col = track(channel.id, channel.createMessageCollector({ filter, time, max }));
    col.on('collect', (m) => onCollect && onCollect(m, col));
    col.on('end', () => resolve());
  });
}

/* ---------- lobby ---------- */

function lobbyRow(id, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`g:join:${id}`).setLabel('Join').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId(`g:start:${id}`).setLabel('Start').setEmoji('▶️').setStyle(ButtonStyle.Primary).setDisabled(disabled)
  );
}

// Everyone joins with a button. Host can start early. Returns { players, msg } or null.
async function lobby(interaction, { title, rules, seconds = 30, min = 2, max = 40 }) {
  const id = interaction.id;
  const players = new Map([[interaction.user.id, interaction.user]]);
  const endTs = Math.floor(Date.now() / 1000) + seconds;

  const view = (off) =>
    box(
      [
        head(title),
        `> ${cap(rules)}`,
        `**👥 Players (${players.size})**\n${[...players.keys()].map(nm).join(' ')}`,
        off ? '-# 🎮 Game starting!' : `-# ⏳ Starts <t:${endTs}:R> · the host can press Start`,
      ],
      { rows: off ? [] : [lobbyRow(id)] }
    );

  await interaction.reply({ ...view(false), allowedMentions: { parse: [] } });
  const msg = await interaction.fetchReply();

  await new Promise((resolve) => {
    const col = track(msg.channelId, msg.createMessageComponentCollector({ time: seconds * 1000 }));

    col.on('collect', async (i) => {
      try {
        if (i.customId === `g:join:${id}`) {
          if (players.has(i.user.id)) {
            return i.reply(priv(box("You're already in."))).catch(() => {});
          }
          if (players.size >= max) {
            return i.reply(priv(box('The lobby is full.'))).catch(() => {});
          }
          players.set(i.user.id, i.user);
          return i.update(view(false)).catch(() => {});
        }

        if (i.customId === `g:start:${id}`) {
          if (i.user.id !== interaction.user.id) {
            return i.reply(priv(box('Only the host can start.'))).catch(() => {});
          }
          await i.deferUpdate().catch(() => {});
          col.stop('start');
        }
      } catch (err) {
        console.error('[games] lobby:', err);
      }
    });

    col.on('end', () => resolve());
  });

  if (isStopped(interaction.channelId)) {
    await msg.edit(box([head(title), '🛑 Stopped'])).catch(() => {});
    throw new GameStopped('stopped');
  }

  if (players.size < min) {
    await edit(msg, [head(title), `❌ Needs at least **${min}** players`]);
    return null;
  }

  await msg.edit(view(true)).catch(() => {});
  return { players: [...players.values()], msg };
}

/* =========================================================
   Rock paper scissors (shared by /rps and the tournament)
========================================================= */

const RPS_EMOJI = { rock: '🪨', paper: '📄', scissors: '✂️' };
const RPS_BEATS = { rock: 'scissors', paper: 'rock', scissors: 'paper' };

function rpsRow(id) {
  return new ActionRowBuilder().addComponents(
    ...Object.keys(RPS_EMOJI).map((c) =>
      new ButtonBuilder()
        .setCustomId(`g:rps:${id}:${c}`)
        .setEmoji(RPS_EMOJI[c])
        .setLabel(c)
        .setStyle(ButtonStyle.Secondary)
    )
  );
}

// Plays one match between two users. Returns { winner, tie }.
// replayTies: keep going until somebody wins (tournament).
async function rpsMatch(channel, a, b, { seconds = 30, replayTies = false, header = '' } = {}) {
  for (;;) {
    const id = uid();
    const picks = new Map();

    const msg = await channel.send({
      ...box([`${header}${nm(a.id)} vs ${nm(b.id)}`, `-# pick below · ${seconds}s`], { rows: [rpsRow(id)] }),
      allowedMentions: { parse: [], users: [a.id, b.id] },
    });

    await new Promise((resolve) => {
      const col = track(msg.channelId, msg.createMessageComponentCollector({ time: seconds * 1000 }));

      col.on('collect', async (i) => {
        try {
          if (i.user.id !== a.id && i.user.id !== b.id) {
            return i.reply(priv(box("This isn't your match."))).catch(() => {});
          }
          if (picks.has(i.user.id)) {
            return i.reply(priv(box('You already picked.'))).catch(() => {});
          }

          const choice = i.customId.split(':')[3];
          picks.set(i.user.id, choice);
          await i.reply(priv(box(`You picked ${RPS_EMOJI[choice]}`))).catch(() => {});

          if (picks.size === 2) col.stop('done');
        } catch (err) {
          console.error('[games] rps:', err);
        }
      });

      col.on('end', () => resolve());
    });

    const pa = picks.get(a.id);
    const pb = picks.get(b.id);

    let winner = null;
    let tie = false;
    let note = '';

    if (!pa && !pb) {
      winner = replayTies ? pick([a, b]) : null;
      note = replayTies ? 'nobody picked, coin flip' : 'nobody picked';
    } else if (!pa) {
      winner = b;
      note = 'no pick = forfeit';
    } else if (!pb) {
      winner = a;
      note = 'no pick = forfeit';
    } else if (pa === pb) {
      tie = true;
    } else {
      winner = RPS_BEATS[pa] === pb ? a : b;
    }

    const shown = (p) => (p ? RPS_EMOJI[p] : '💤');
    const result = winner
      ? `**winner:** ${nm(winner.id)}`
      : tie
        ? "**it's a tie**"
        : '**no winner**';

    await edit(msg, [
      `${header}${nm(a.id)} ${shown(pa)}  vs  ${shown(pb)} ${nm(b.id)}`,
      result,
      note ? `-# ${note}` : null,
    ]);

    if (winner || !replayTies) return { winner, tie };

    await say(channel, '🤝 Tie, go again');
    await sleep(1000);
  }
}

module.exports = {
  active,
  sleep,
  rand,
  pick,
  nm,
  uid,
  shuffle,
  gamesChannelId,
  typingActive,
  enforceGamesChannel,
  say,
  edit,
  winnerBox,
  awardPrize,
  stopGame,
  track,
  assertRunning,
  lockFor,
  LOCK_SECONDS,
  run,
  collectMessages,
  lobby,
  rpsMatch,
  RPS_EMOJI,
  head,
  cap,
  titleCase,
  ICONS,
};
