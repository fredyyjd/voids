const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const economy = require('./economy');
const cfg = require('./voidscoveConfig');
const vbLog = require('./vbLog');
const { box, vbox, priv } = require('./box');

const fmt = economy.fmt;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffle = (list) => [...list].sort(() => Math.random() - 0.5);

// The result screens use green and red. Everything else follows the VoidsCove theme.
const vcBox = (parts, options = {}) => (options.color != null ? box(parts, options) : vbox(parts, options));

const GREEN = 0x22c55e;
const RED = 0xef4444;
const GOLD = 0xfacc15;

const row = (...c) => new ActionRowBuilder().addComponents(...c);
const btn = (id, label, emoji, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style);

const playing = new Set(); // people in the middle of an animation or a blackjack hand
const hands = new Map(); // blackjack sessions

/* ---------- bets ---------- */

function parseBet(raw, userId) {
  const text = String(raw ?? '').trim().toLowerCase().replace(/,/g, '');
  const { min, max } = cfg.GAMBLE;
  const cash = Math.floor(economy.peek(userId).vb);

  let bet = NaN;
  if (text === 'all') bet = Math.min(cash, max);
  else if (text === 'half') bet = Math.floor(cash / 2);
  else {
    const match = /^(\d+(?:\.\d+)?)([km])?$/.exec(text);
    if (match) bet = Math.floor(Number(match[1]) * (match[2] === 'k' ? 1000 : match[2] === 'm' ? 1000000 : 1));
  }

  if (!Number.isFinite(bet) || bet < 1) return { error: 'Type how much to bet, like `v!cove gamble 50`, `half` or `all`.' };
  const problem = checkBet(userId, bet);
  return problem ? { error: problem } : { bet };
}

function checkBet(userId, bet) {
  const { min, max } = cfg.GAMBLE;
  const cash = economy.peek(userId).vb;
  if (bet < min) return `The smallest bet is ${fmt(min)}.`;
  if (bet > max) return `The biggest bet is ${fmt(max)}.`;
  if (cash + 1e-9 < bet) return `You only have ${fmt(cash)} in cash. Withdraw from your bank first if you need more.`;
  return null;
}

const winRoll = (chance = cfg.GAMBLE.winChance) => Math.random() < chance;

function finish(userId, game, bet, payout, detail) {
  if (payout > 0) economy.addVb(userId, payout);

  const net = payout - bet;
  vbLog.log('games', {
    title: `${game}  ·  ${net > 0 ? 'win' : net < 0 ? 'loss' : 'push'}`,
    user: userId,
    color: net > 0 ? 0x22c55e : net < 0 ? 0xef4444 : null,
    lines: [
      `🎰  **Bet**  ·  ${fmt(bet)}`,
      `${net >= 0 ? '💰' : '💸'}  **${net >= 0 ? 'Won' : 'Lost'}**  ·  ${net >= 0 ? '+' : '−'}${fmt(Math.abs(net))}`,
      `🏧  **Paid out**  ·  ${fmt(payout)}`,
      detail ? `🧾  ${detail}` : null,
      `💵  **Cash after**  ·  ${fmt(economy.peek(userId).vb)}`,
    ].filter(Boolean),
  });
}

/* ---------- the pick-a-game panel ---------- */

function gamblePanel(userId, bet, notice = null) {
  const { min, max } = cfg.GAMBLE;
  const cash = economy.peek(userId).vb;
  const id = (game) => `vcv_g:pick:${game}:${userId}:${bet}`;

  return vcBox(
    [
      `## 🎰  Voidscove Casino\n-# Pick a game for your **${fmt(bet)}** bet. Cash on you: ${fmt(cash)}`,
      ...(notice ? [`> ${notice}`] : []),
      [
        '🃏  **Blackjack**  ·  Get closer to 21 than the dealer without going over. Hit to draw, Stand to hold. A natural blackjack pays 3:2.',
        '🪙  **Coin Flip**  ·  Call heads or tails. Call it right and your bet doubles.',
        '🎡  **Roulette**  ·  Bet on a colour or a group of numbers and watch the wheel. Green is a long shot with a big prize.',
      ].join('\n\n'),
      `-# Bets run from ${fmt(min)} to ${fmt(max)}. Your bet is taken when the game starts.`,
    ],
    {
      rows: [
        row(btn(id('bj'), 'Blackjack', '🃏', ButtonStyle.Success), btn(id('cf'), 'Coin Flip', '🪙', ButtonStyle.Success), btn(id('rl'), 'Roulette', '🎡', ButtonStyle.Success), btn(`vcv_g:x:${userId}`, 'Cancel', '✖️', ButtonStyle.Secondary)),
      ],
    }
  );
}

const againRow = (userId, bet) => row(btn(`vcv_g:again:${userId}:${bet}`, 'Play again', '🔁', ButtonStyle.Success), btn(`vcv_g:x:${userId}`, 'Done', '✅'));

function resultBox({ title, win, lines, userId, bet }) {
  return vcBox([`## ${title}`, ...lines], { color: win ? GREEN : RED, rows: [againRow(userId, bet)] });
}

/* ---------- coin flip ---------- */

const SIDE = {
  h: { name: 'Heads', icon: '👑' },
  t: { name: 'Tails', icon: '🌑' },
};

function sidePanel(userId, bet) {
  return vcBox(
    [`## 🪙  Coin Flip\n-# **${fmt(bet)}** on the line. Call it in the air.`, 'Heads is the crown. Tails is the void moon.'],
    { rows: [row(btn(`vcv_g:cf:h:${userId}:${bet}`, 'Heads', '👑', ButtonStyle.Success), btn(`vcv_g:cf:t:${userId}:${bet}`, 'Tails', '🌑', ButtonStyle.Success), btn(`vcv_g:x:${userId}`, 'Cancel', '✖️'))] }
  );
}

async function coinFlip(interaction, side, userId, bet) {
  const problem = checkBet(userId, bet);
  if (problem) return interaction.update(gamblePanel(userId, bet, `❌ ${problem}`));

  economy.spendVb(userId, bet);
  playing.add(userId);

  try {
    const win = winRoll();
    const landed = win ? side : side === 'h' ? 't' : 'h';

    const frames = [
      ['The coin leaves your thumb', '      🪙\n\n\n   ─────────'],
      ['Higher and higher', '\n      🪙\n\n   ─────────'],
      ['Spinning in the dark', '   ✦    🪙    ✦\n\n\n   ─────────'],
      ['Coming back down', '\n\n      🪙\n   ─────────'],
    ];

    await interaction.update(vcBox([`## 🪙  Coin Flip\n-# ${fmt(bet)} on **${SIDE[side].name}**`, '```\n' + frames[0][1] + '\n```', `*${frames[0][0]}...*`]));

    for (const [caption, art] of frames.slice(1)) {
      await sleep(750);
      await interaction.editReply(vcBox([`## 🪙  Coin Flip\n-# ${fmt(bet)} on **${SIDE[side].name}**`, '```\n' + art + '\n```', `*${caption}...*`]));
    }

    await sleep(850);

    const payout = win ? bet * 2 : 0;
    finish(userId, 'Coin Flip', bet, payout, `Called ${SIDE[side].name}, landed ${SIDE[landed].name}`);

    const medal = `╭─────────╮\n│  ${SIDE[landed].icon} ${SIDE[landed].name.toUpperCase().padEnd(5)} │\n╰─────────╯`;

    await interaction.editReply(
      resultBox({
        title: `🪙  Coin Flip  ·  ${win ? 'you win' : 'not this time'}`,
        win,
        userId,
        bet,
        lines: [
          '```\n' + medal + '\n```',
          `You called **${SIDE[side].name}**. It landed **${SIDE[landed].name}**.`,
          win ? `💰  **+${fmt(bet)}**  ·  paid ${fmt(payout)}` : `💸  **−${fmt(bet)}**`,
          `-# Cash now: ${fmt(economy.peek(userId).vb)}`,
        ],
      })
    );
  } finally {
    playing.delete(userId);
  }
}

/* ---------- roulette ---------- */

const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const ALL = WHEEL.slice();

const dot = (n) => (n === 0 ? '🟩' : REDS.has(n) ? '🟥' : '⬛');

const BETS = {
  red: { label: 'Red', emoji: '🟥', set: ALL.filter((n) => REDS.has(n)), pays: 2 },
  black: { label: 'Black', emoji: '⬛', set: ALL.filter((n) => n && !REDS.has(n)), pays: 2 },
  green: { label: 'Green', emoji: '🟩', set: [0], pays: 14, rare: 0.15 },
  odd: { label: 'Odd', emoji: '1️⃣', set: ALL.filter((n) => n && n % 2), pays: 2 },
  even: { label: 'Even', emoji: '2️⃣', set: ALL.filter((n) => n && n % 2 === 0), pays: 2 },
  low: { label: '1 to 18', emoji: '⬇️', set: ALL.filter((n) => n >= 1 && n <= 18), pays: 2 },
  high: { label: '19 to 36', emoji: '⬆️', set: ALL.filter((n) => n >= 19), pays: 2 },
};

function betPanel(userId, bet) {
  const b = (type, style) => btn(`vcv_g:rl:${type}:${userId}:${bet}`, BETS[type].label, BETS[type].emoji, style);

  return vcBox(
    [`## 🎡  Roulette\n-# **${fmt(bet)}** on the line. Where do you put it?`, '🟥 **Red** and ⬛ **Black** double your bet. **Odd**, **Even**, **1 to 18** and **19 to 36** do too. 🟩 **Green** (the zero) pays big.'],
    {
      rows: [
        row(b('red', ButtonStyle.Danger), b('black', ButtonStyle.Secondary), b('green', ButtonStyle.Success)),
        row(b('odd', ButtonStyle.Primary), b('even', ButtonStyle.Primary), b('low', ButtonStyle.Primary), b('high', ButtonStyle.Primary)),
        row(btn(`vcv_g:x:${userId}`, 'Cancel', '✖️')),
      ],
    }
  );
}

function wheelStrip(position) {
  const size = WHEEL.length;
  const cell = (offset) => {
    const n = WHEEL[(position + offset + size * 4) % size];
    return `${dot(n)}${String(n).padStart(2, ' ')}`;
  };

  const cells = [-3, -2, -1, 0, 1, 2, 3].map(cell);
  return `${' '.repeat(17)}▼\n${cells.join(' ')}\n${' '.repeat(17)}▲`;
}

async function spin(interaction, type, userId, bet) {
  const problem = checkBet(userId, bet);
  if (problem) return interaction.update(gamblePanel(userId, bet, `❌ ${problem}`));

  const wager = BETS[type];
  economy.spendVb(userId, bet);
  playing.add(userId);

  try {
    const win = winRoll(wager.rare ? cfg.GAMBLE.winChance * wager.rare : cfg.GAMBLE.winChance);
    const pool = win ? wager.set : ALL.filter((n) => !wager.set.includes(n));
    const number = pick(pool);

    const size = WHEEL.length;
    const start = Math.floor(Math.random() * size);
    const target = WHEEL.indexOf(number);
    const distance = ((target - start + size) % size) + size * 2;

    const header = `## 🎡  Roulette\n-# ${fmt(bet)} on ${wager.emoji} **${wager.label}**`;
    const frame = (position, caption) => vcBox([header, '```\n' + wheelStrip(position) + '\n```', `*${caption}*`]);

    const STEPS = 9;
    await interaction.update(frame(start, 'No more bets. The wheel is spinning...'));

    for (let i = 1; i <= STEPS; i += 1) {
      const progress = 1 - Math.pow(1 - i / STEPS, 2.4);
      await sleep(i < 5 ? 620 : 620 + (i - 4) * 230);
      await interaction.editReply(frame((start + Math.round(distance * progress)) % size, i < STEPS - 2 ? 'The ball is rolling...' : i < STEPS ? 'Slowing down...' : 'And it lands...'));
    }

    await sleep(700);

    const payout = win ? Math.round(bet * wager.pays * 10) / 10 : 0;
    finish(userId, 'Roulette', bet, payout, `Bet ${wager.label}, ball landed on ${number} (${number === 0 ? 'green' : REDS.has(number) ? 'red' : 'black'})`);

    const colour = number === 0 ? 'green' : REDS.has(number) ? 'red' : 'black';

    await interaction.editReply(
      resultBox({
        title: `🎡  Roulette  ·  ${win ? 'you win' : 'not this time'}`,
        win,
        userId,
        bet,
        lines: [
          '```\n' + wheelStrip(target) + '\n```',
          `# ${dot(number)}  ${number}  ·  ${colour}`,
          `You bet ${wager.emoji} **${wager.label}**.`,
          win ? `💰  **+${fmt(payout - bet)}**  ·  paid ${fmt(payout)}` : `💸  **−${fmt(bet)}**`,
          `-# Cash now: ${fmt(economy.peek(userId).vb)}`,
        ],
      })
    );
  } finally {
    playing.delete(userId);
  }
}

/* ---------- blackjack ---------- */

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♦', '♣'];
const rankValue = (r) => (r === 'A' ? 11 : ['J', 'Q', 'K'].includes(r) ? 10 : Number(r));
const draw = (ranks = RANKS) => ({ r: pick(ranks), s: pick(SUITS) });

function total(cards) {
  let t = 0;
  let aces = 0;
  for (const c of cards) {
    t += rankValue(c.r);
    if (c.r === 'A') aces += 1;
  }
  while (t > 21 && aces) {
    t -= 10;
    aces -= 1;
  }
  return t;
}

// The dealer plays by the normal rules (hits to 17). This looks for the cards that fit the planned result.
function dealerHand(upcard, playerTotal, plan) {
  const wanted = plan === 'win' ? (t) => t > 21 || t < playerTotal : (t) => t <= 21 && t > playerTotal;
  let budget = 40000;

  const dfs = (hand, depth) => {
    budget -= 1;
    if (budget < 0) return null;
    const t = total(hand);
    if (t > 21 || (hand.length >= 2 && t >= 17)) return wanted(t) ? hand : null;
    if (depth > 8) return null;

    for (const r of shuffle(RANKS)) {
      const found = dfs([...hand, { r, s: pick(SUITS) }], depth + 1);
      if (found) return found;
    }
    return null;
  };

  const found = dfs([upcard], 0);
  if (found) return found;

  const hand = [upcard];
  while (total(hand) < 17 || hand.length < 2) hand.push(draw());
  return hand;
}

function dealHands(win) {
  for (let i = 0; i < 60; i += 1) {
    const player = [draw(), draw()];
    if (!win && total(player) === 21) continue;
    return { player, dealer: [draw()] };
  }
  return { player: [{ r: '9', s: '♠' }, { r: '7', s: '♥' }], dealer: [draw()] };
}

function cardArt(cards, hideSecond = false) {
  if (cards.length > 5) {
    return cards.map((c, i) => (hideSecond && i === 1 ? '[??]' : `[${c.r}${c.s}]`)).join(' ');
  }

  const faces = cards.map((c, i) =>
    hideSecond && i === 1
      ? ['┌─────┐', '│░░░░░│', '│░░?░░│', '│░░░░░│', '└─────┘']
      : ['┌─────┐', `│${c.r.padEnd(5)}│`, `│  ${c.s}  │`, `│${c.r.padStart(5)}│`, '└─────┘']
  );

  return [0, 1, 2, 3, 4].map((line) => faces.map((f) => f[line]).join(' ')).join('\n');
}

function blackjackPanel(h, { reveal = false, title = null, lines = [], color = null, rows = null } = {}) {
  const dealerShown = reveal ? total(h.dealer) : rankValue(h.dealer[0].r) === 11 ? 11 : rankValue(h.dealer[0].r);
  const dealerLabel = reveal ? `total ${total(h.dealer)}${total(h.dealer) > 21 ? ' · bust' : ''}` : `showing ${dealerShown}`;

  const parts = [
    title || `## 🃏  Blackjack\n-# **${fmt(h.bet)}** on the table`,
    `**Dealer**  ·  ${dealerLabel}\n` + '```\n' + cardArt(h.dealer.length === 1 && !reveal ? [h.dealer[0], { r: '?', s: '?' }] : h.dealer, !reveal && h.dealer.length === 1) + '\n```',
    `**You**  ·  total ${total(h.player)}${total(h.player) > 21 ? ' · bust' : ''}\n` + '```\n' + cardArt(h.player) + '\n```',
    ...lines,
  ];

  return vcBox(parts, {
    ...(color ? { color } : {}),
    rows: rows || [row(btn(`vcv_g:bh:${h.id}`, 'Hit', '🃏', ButtonStyle.Success), btn(`vcv_g:bs:${h.id}`, 'Stand', '✋', ButtonStyle.Danger))],
  });
}

async function startBlackjack(interaction, userId, bet) {
  const problem = checkBet(userId, bet);
  if (problem) return interaction.update(gamblePanel(userId, bet, `❌ ${problem}`));
  if (playing.has(userId)) return interaction.reply(priv(vcBox('❌  Finish your current game first.')));

  economy.spendVb(userId, bet);
  playing.add(userId);

  const win = winRoll();
  const { player, dealer } = dealHands(win);
  const id = Math.random().toString(36).slice(2, 8);
  const h = { id, userId, bet, win, player, dealer, over: false, message: null };

  hands.set(id, h);
  h.timer = setTimeout(() => expire(h), 4 * 60 * 1000);
  h.timer.unref?.();

  await interaction.update(blackjackPanel(h));
  h.message = interaction.message;

  if (total(player) === 21) return settle(interaction, h, 'blackjack');
  return null;
}

function drawFor(h) {
  const cards = h.player;
  let ranks = RANKS.filter((r) => (h.win ? total([...cards, { r }]) <= 21 : total([...cards, { r }]) !== 21));
  if (!ranks.length) ranks = RANKS;
  return draw(ranks);
}

async function settle(interaction, h, how) {
  h.over = true;
  clearTimeout(h.timer);
  hands.delete(h.id);

  const p = total(h.player);
  let outcome = how; // 'blackjack', 'bust', or 'stand'

  if (outcome === 'stand' || outcome === 'blackjack') h.dealer = dealerHand(h.dealer[0], p, h.win ? 'win' : 'lose');
  else while (total(h.dealer) < 17 || h.dealer.length < 2) h.dealer.push(draw());

  const d = total(h.dealer);
  const won = outcome !== 'bust' && (d > 21 || p > d);
  const natural = outcome === 'blackjack' && won;
  const payout = won ? (natural ? Math.round(h.bet * 2.5 * 10) / 10 : h.bet * 2) : 0;

  finish(h.userId, 'Blackjack', h.bet, payout, `You ${p}${p > 21 ? ' (bust)' : ''} vs dealer ${d}${d > 21 ? ' (bust)' : ''}${natural ? ' · blackjack' : ''}`);
  playing.delete(h.userId);

  const headline = natural ? 'blackjack!' : won ? 'you win' : outcome === 'bust' ? 'bust' : 'dealer wins';

  return interaction.editReply(
    blackjackPanel(h, {
      reveal: true,
      color: won ? GREEN : RED,
      title: `## 🃏  Blackjack  ·  ${headline}`,
      lines: [
        won ? `💰  **+${fmt(payout - h.bet)}**  ·  paid ${fmt(payout)}${natural ? '  ·  blackjack pays 3:2' : ''}` : `💸  **−${fmt(h.bet)}**`,
        `-# Cash now: ${fmt(economy.peek(h.userId).vb)}`,
      ],
      rows: [againRow(h.userId, h.bet)],
    })
  );
}

async function blackjackMove(interaction, action, id) {
  const h = hands.get(id);

  if (!h || h.over) return interaction.update(vcBox('⌛  That hand is over. Start a new one with `v!cove gamble <amount>`.', { rows: [] }));
  if (interaction.user.id !== h.userId) return interaction.reply(priv(vcBox('❌  That is not your hand.')));

  h.message = interaction.message;

  if (action === 'bs') {
    await interaction.deferUpdate();
    return settle(interaction, h, 'stand');
  }

  h.player.push(drawFor(h));
  const p = total(h.player);

  if (p > 21) {
    await interaction.deferUpdate();
    return settle(interaction, h, 'bust');
  }

  if (p === 21) {
    await interaction.deferUpdate();
    return settle(interaction, h, 'stand');
  }

  return interaction.update(blackjackPanel(h));
}

// A hand left alone for a few minutes counts as a loss.
async function expire(h) {
  if (h.over) return;
  h.over = true;
  hands.delete(h.id);
  playing.delete(h.userId);
  finish(h.userId, 'Blackjack', h.bet, 0, 'Walked away from the table');

  h.message?.edit(blackjackPanel(h, { reveal: false, color: RED, title: '## 🃏  Blackjack  ·  timed out', lines: [`💸  You left the table and lost **${fmt(h.bet)}**.`], rows: [againRow(h.userId, h.bet)] })).catch(() => {});
}

/* ---------- button router ---------- */

async function handle(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[1];

  if (action === 'bh' || action === 'bs') return blackjackMove(interaction, action, parts[2]);

  const ownerId = action === 'again' || action === 'x' ? parts[2] : parts[3];
  const userId = interaction.user.id;

  if (userId !== ownerId) {
    return interaction.reply(priv(vcBox('❌  This table is not yours. Start your own with `v!cove gamble <amount>`.')));
  }

  if (action === 'x') return interaction.update(vcBox('👋  Table closed. Nothing was taken.'));

  if (playing.has(userId)) return interaction.reply(priv(vcBox('⏳  Hold on, your game is still going.')));

  const bet = Number(parts[parts.length - 1]);

  if (action === 'again') {
    const problem = checkBet(userId, bet);
    return interaction.update(gamblePanel(userId, bet, problem ? `❌ ${problem}` : null));
  }

  if (action === 'pick') {
    const game = parts[2];
    const problem = checkBet(userId, bet);
    if (problem) return interaction.update(gamblePanel(userId, bet, `❌ ${problem}`));

    if (game === 'cf') return interaction.update(sidePanel(userId, bet));
    if (game === 'rl') return interaction.update(betPanel(userId, bet));
    if (game === 'bj') return startBlackjack(interaction, userId, bet);
  }

  if (action === 'cf') return coinFlip(interaction, parts[2], userId, bet);
  if (action === 'rl' && BETS[parts[2]]) return spin(interaction, parts[2], userId, bet);

  return null;
}

module.exports = { parseBet, checkBet, gamblePanel, handle, total, dealerHand, dealHands, WHEEL, BETS };
