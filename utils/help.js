const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { card } = require('./ui');
const { COLOR } = require('./theme');
const { hasMaxPerms, isMod, isSupport } = require('./permissions');
const { COUNTING } = require('./economyConfig');

// One page per category. Each line: [command, what it does].
// Add new commands here and they show up in /help and v!help.
const PAGES = {
  start: {
    label: 'Overview',
    emoji: '📖',
    blurb: 'Pick a category from the menu below to see its commands.',
  },
  vb: {
    label: 'Void Bucks',
    emoji: '💰',
    blurb:
      '**VB = Void Bucks.** Earn VB by chatting, counting and unlocking achievements, then spend it in the item shop. Spamming or farming VB gets your VB reset, your earn rate cut by 35% and then timeouts, a kick and a ban.',
    lines: [
      ['/item shop', 'Post the VoidsCove shop in the channel. Press Open Shop to browse and buy'],
      ['/inv', 'See your VB, colours, items and badges, and wear a colour'],
      ['/vb balance [user]', 'Check your VB or someone else\'s'],
      ['/achievements [user] [category]', 'See your achievements or someone else\'s. Harder ones pay more VB'],
      ['/level see [user]', 'See your level, XP and rank or someone else\'s'],
      ['/level lb', 'The level leaderboard'],
      ['/leaderboard [type]', 'Leaderboards: vouches, achievements and VB (or all of them)'],
      ['/voidscove profile [user]', 'See a profile with badges, title, stats and bio'],
      ['/voidscove bank', 'Your cash and bank. Deposit and withdraw with your PIN'],
      ['/voidscove pay <user> <amount>', 'Pay someone VB. You confirm in your DMs with your PIN'],
      ['/voidscove bal  ·  v!bal', 'Your cash, bank and net worth. Only you see it'],
      ['v!bank  ·  v!pay @user <amount>  ·  v!steal @user <cash|bank>  ·  v!profile [@user]', 'The same as the /voidscove commands. Private answers come to your DMs'],
      ['v!cove job [name]  ·  v!cove gamble <amount>', 'Work a shift (up to 50 VB, once a day) or play Blackjack, Coin Flip and Roulette. Only in the jobs channel'],
      ['/voidscove steal <user> <cash|bank>', 'Try to steal VB (10% chance, 2 day cooldown). Bank needs a Bank Hack Kit'],
      ['/item giveaway', 'Giveaway VB, any shop item or a winner\'s choice from the shop  ·  *max perms*'],
      ['/voidscove center', 'Control panel: theme, prices, sales, logs, give items, look up profiles and banks, cut VB, PIN panels  ·  *max perms*'],
      ['/2x vb', 'Turn 2x VB on or off and announce it  ·  *max perms*'],
      ['/vb strikes <user>', 'See someone\'s VB abuse strikes  ·  *max perms*'],
      ['/vb pardon <user>', 'Clear someone\'s VB abuse strikes  ·  *max perms*'],
      ['/countset', 'Set the counting channel  ·  *max perms*'],
    ],
    note: `Counting: type the next number in the counting channel. Right number = ✅ and ${COUNTING.reward} VB, once every ${COUNTING.cooldownMs / 3600000} hours each. Levels: chat in any channel to earn XP, one message a minute counts.`,
  },
  fun: {
    label: 'Fun and Games',
    emoji: '🎮',
    lines: [
      ['/game <name>', 'Start a mini game (trivia, dice, roulette, typing race and more)'],
      ['/game stop', 'Stop the game running in this channel'],
      ['/rps <user>', 'Challenge someone to rock paper scissors'],
      ['/calc', 'Calculator: pick Normal (type a sum) or Cool (button keypad). Only you can press the buttons'],
      ['/afk [reason]  ·  v!afk', 'Go afk until you type again'],
      ['/vouch lb', 'Who has the most vouches'],
      ['/poll', 'Make a poll with a title, question and up to 10 options  ·  *staff*'],
      ['/vouch see <user>', 'See someone\'s vouches'],
      ['/loa request', 'Ask for a leave of absence (staff)'],
    ],
  },
  mod: {
    label: 'Moderation',
    emoji: '🛡️',
    lines: [
      ['/warn <user> <reason>  ·  v!warn', 'Warn a member  ·  *staff*'],
      ['v!unwarn @user', 'Remove their latest warning  ·  *staff*'],
      ['/timeout  ·  v!to @user 10m', 'Time a member out  ·  *staff*'],
      ['/mute <user>', 'Mute or unmute a member  ·  *staff*'],
      ['/kick <user>  ·  v!kick', 'Kick a member  ·  *staff*'],
      ['/ban <user>  ·  v!ban @user 7d', 'Ban a member  ·  *max perms*'],
      ['v!purge 50', 'Delete 1 to 100 messages  ·  *high staff*'],
      ['v!give role @user <role>', 'Give a role. Type its name, part of it, its ID or ping it  ·  *high staff*'],
      ['v!take role @user <role>', 'Take a role off someone  ·  *high staff*'],
      ['v!temp role @user <role> 12d', 'Give a role that comes off by itself after the time (m, h, d or w)  ·  *high staff*'],
      ['/lockdown lock | unlock', 'Lock or unlock the channel  ·  *staff*'],
      ['/sticky set | remove  ·  v!stick  ·  v!unstick', 'Pin a message to the bottom of a channel'],
      ['/ping prot', 'Ping protect roles or people  ·  *max perms*'],
      ['/honeypot', 'Set up a honeypot channel'],
      ['/blacklist <user> [reason]', 'Ban someone and ban them again if they ever join back. Matches the account, not an IP  ·  *bot owner and server owner*'],
      ['/unblacklist <user>', 'Take someone off the blacklist and unban them  ·  *bot owner and server owner*'],
    ],
  },
  giveaways: {
    label: 'Giveaways',
    emoji: '🎉',
    lines: [
      ['/giveaway start', 'Start a giveaway or Split or Steal  ·  *staff*'],
      ['/giveaway end <id>', 'End a giveaway now  ·  *staff*'],
      ['/giveaway reroll <id>', 'Pick new winners  ·  *staff*'],
      ['/item giveaway', 'Giveaway VB or shop items, given out automatically  ·  *max perms*'],
      ['/ign giveaway', 'IGN giveaway: lock, unlock and pick one  ·  *staff*'],
      ['/gw ping', 'Ping the giveaway or drop role  ·  *staff*'],
      ['/gw total', 'Make the total given channel  ·  *max perms*'],
      ['/gwcount add | remove <amount>', 'Change the total given (add 30b max, remove 1000t max)  ·  *max perms*'],
    ],
    note: 'Joined a giveaway already? Press **Join** again to use an extra entry (up to 3 per giveaway) or leave.',
  },
  discounts: {
    label: 'Discounts',
    emoji: '🎟️',
    lines: [
      ['/discount gen <percent>', 'Make a one-time code, 1% to 70% off, sent to your DMs  ·  *max perms*'],
      ['/disc give <code> <user>', 'DM someone a code for the Build services  ·  *max perms*'],
      ['/disc check <code>', 'See if a code is valid, used or invalid'],
      ['/disc use <code> <price>', 'Use a code on a build and show the new price  ·  *staff*'],
    ],
  },
  tickets: {
    label: 'Tickets and Panels',
    emoji: '🎫',
    lines: [
      ['/ticket add <user>', 'Add someone to this ticket'],
      ['/ticket rename <name>', 'Rename this ticket'],
      ['/ticket close', 'Ask to close this ticket'],
      ['/close', 'Close this ticket now or ask the owner'],
      ['/panel <type>', 'Post a panel: tickets, services, spawners, applications, paid ads, are we legit or schematics  ·  *admin*'],
      ['/tos', 'Post the services Terms of Service  ·  *admin*'],
      ['/config edit', 'Change the TOS message (*max perms*), guide or staff guide (*high staff*)'],
      ['/custom', 'Post a custom ticket panel'],
      ['/request ping', 'Request a ping'],
      ['/roles', 'Post the reaction roles panel'],
      ['/embed create', 'Post an embed'],
      ['/embed change <message id>', 'Open a form to change the text of an embed the bot sent  ·  *max perms*'],
    ],
  },
  apps: {
    label: 'Applications',
    emoji: '📝',
    blurb: 'Control which applications people can make. Post the panel with `/panel` (Applications).',
    lines: [
      ['/app close <app>', 'Close an application. It leaves the dropdown and shows a 🔒 on the panel  ·  *admin*'],
      ['/app open <app>', 'Open a closed application again  ·  *max perms*'],
      ['/app history <user>', 'See every application someone has done: accepted, denied and pending  ·  *staff*'],
      ['/app blacklist <user>', 'Stop someone from making applications  ·  *admin*'],
      ['/app unblacklist <user>', 'Let them apply again  ·  *admin*'],
    ],
  },
  staff: {
    label: 'Staff',
    emoji: '👥',
    lines: [
      ['/staff center', 'Open the staff center'],
      ['/staff lb  ·  /staff all-time', 'Staff points leaderboards'],
      ['/staff activity [user]', 'See this week\'s tracked activity'],
      ['/staff see <user>', 'See a member\'s staff warns and strikes'],
      ['/staff announce', 'Ping @staff with an announcement  ·  *max perms*'],
      ['/staff review status | preview | run | resend', 'The weekly staff review  ·  *max perms*'],
      ['/active check | view | reset', 'Staff activity checks'],
      ['/server-management view', 'Server protection and staff progress  ·  *max perms*'],
      ['/support vc <user> [access]', 'Make a private support voice channel, for staff or management  ·  *staff*'],
      ['/channelinfo <channel>', 'See the info about a channel  ·  *staff*'],
      ['/vouch center', 'Open the vouch center  ·  *max perms*'],
      ['/st ping', 'Ping the Staff Streams role, 1 hour cooldown  ·  *staff*'],
      ['v!guide  ·  v!staff guide', 'Show the guide or staff guide  ·  *high staff*'],
      ['v!snipe', 'Browse messages deleted in the last 24h  ·  *staff*'],
      ['v!csnipe', 'Clear deleted messages (one, a page or all)  ·  *max perms*'],
    ],
  },
  prefix: {
    label: 'Prefix Commands',
    emoji: '⌨️',
    blurb: 'These work with the **v!** prefix. You can use a user ID instead of a ping.',
    lines: [
      ['v!help', 'This list'],
      ['v!guide', 'Show the guide  ·  *high staff*'],
      ['v!staff guide', 'Show the staff guide  ·  *high staff*'],
      ['v!snipe', 'Browse messages deleted in the last 24h  ·  *staff*'],
      ['v!csnipe', 'Clear deleted messages  ·  *max perms*'],
      ['v!afk [reason]', 'Go afk  ·  *everyone*'],
      ['v!close', 'Typed in a support vc chat: asks if it can be closed. It does nothing anywhere else  ·  *staff*'],
      ['v!to @user 10s reason', 'Time out (s, m, h, d, w, max 28d)  ·  *staff*'],
      ['v!warn @user reason', 'Warn a member  ·  *staff*'],
      ['v!unwarn @user reason', 'Remove their latest warning  ·  *staff*'],
      ['v!kick @user reason', 'Kick  ·  *high staff*'],
      ['v!purge 50', 'Delete 1 to 100 messages  ·  *high staff*'],
      ['v!give role @user <role>', 'Give a role. Type its name, part of it, its ID or ping it  ·  *high staff*'],
      ['v!take role @user <role>', 'Take a role off someone  ·  *high staff*'],
      ['v!temp role @user <role> 12d', 'Give a role that comes off by itself after the time (m, h, d or w)  ·  *high staff*'],
      ['v!stick text', 'Stick a message to the bottom of the channel  ·  *high staff*'],
      ['v!unstick', 'Remove the sticky  ·  *high staff*'],
      ['v!ban @user 7d reason', 'Ban (leave the time out or use perm for permanent)  ·  *max perms*'],
    ],
    note: 'Kick, ban, timeout and warn take more than one person.',
  },
};

const ORDER = ['start', 'vb', 'fun', 'mod', 'giveaways', 'discounts', 'tickets', 'apps', 'staff', 'prefix'];

function menuRow(selected) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('help_menu')
      .setPlaceholder('Choose a category…')
      .addOptions(
        ORDER.map((key) => ({
          label: PAGES[key].label,
          value: key,
          emoji: PAGES[key].emoji,
          default: key === selected,
        }))
      )
  );
}

function overview() {
  return [
    'Everything the bot can do, split into categories.',
    '',
    ...ORDER.filter((k) => k !== 'start').map((k) => `${PAGES[k].emoji}  **${PAGES[k].label}**`),
    '',
    '-# Slash commands start with `/`, prefix commands start with `v!`. Use the menu to open a category.',
  ].join('\n');
}

function helpPayload(key = 'start', member = null) {
  const page = PAGES[key] || PAGES.start;
  const pageKey = PAGES[key] ? key : 'start';

  const title = `${page.emoji}  ${pageKey === 'start' ? 'Help' : page.label}`;
  const tag = member && (hasMaxPerms(member) ? 'Max perms' : isMod(member) || isSupport(member) ? 'Staff' : null);

  const blocks = [];

  if (pageKey === 'start') {
    blocks.push(overview());
  } else {
    if (page.blurb) blocks.push(`-# ${page.blurb}`);

    const lines = page.lines.map(([cmd, what]) => `**\`${cmd}\`**\n-# ${what}`);
    for (let i = 0; i < lines.length; i += 4) blocks.push(lines.slice(i, i + 4).join('\n\n'));

    if (page.note) blocks.push(`-# ${page.note}`);
  }

  return card({
    header: `## ${title}`,
    blocks,
    rows: [menuRow(pageKey)],
    footer: tag ? `Your access: ${tag}` : null,
  });
}

module.exports = { helpPayload, PAGES };
