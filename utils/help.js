const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const config = require('../config.json');
const { card } = require('./ui');
const { hasMaxPerms, isMod, isSupport } = require('./permissions');
const { COUNTING } = require('./economyConfig');

// One page per category. Each line: [command, what it does, who can use it].
// Leave the last one out if everyone can use it. The page sorts them by access.
const PAGES = {
  vb: {
    label: 'Void Bucks',
    emoji: '💰',
    blurb: 'Earn VB by chatting, counting, working and unlocking achievements. Farming or spamming it gets you punished.',
    lines: [
      ['/voidscove profile [user]  ·  v!profile', 'See a profile'],
      ['/voidscove bank  ·  v!bank', 'Deposit and withdraw'],
      ['/voidscove bal  ·  v!bal', 'Check your balance'],
      ['/voidscove pay <user> <amount>  ·  v!pay', 'Pay someone VB'],
      ['/voidscove steal <user> <cash|bank>  ·  v!steal', 'Try to steal VB, once every 2 days'],
      ['/vb balance [user]', 'Check a VB balance'],
      ['/inv', 'Your VB, colours and items'],
      ['/achievements [user]', 'See achievements'],
      ['v!level [@user]', 'Check a level'],
      ['v!level lb', 'Level leaderboard'],
      ['v!lb [vb | vouches | achievements]', 'All leaderboards'],
      ['v!cove job [name]', 'Work a shift, once a day'],
      ['v!cove gamble <amount>', 'Blackjack, Coin Flip or Roulette'],
      ['/item shop', 'Post the shop', 'Max perms'],
      ['/item giveaway', 'Give away VB or items', 'Max perms'],
      ['/voidscove center', 'Shop, prices, sales and logs', 'Max perms'],
      ['/2x vb', 'Turn 2x VB on or off', 'Max perms'],
      ['/vb strikes <user>', 'Check VB abuse strikes', 'Max perms'],
      ['/vb pardon <user>', 'Clear VB abuse strikes', 'Max perms'],
      ['/countset', 'Set the counting channel', 'Max perms'],
    ],
    note: `Counting pays ${COUNTING.reward} VB each time, ${COUNTING.cooldownMs / 3600000}h cooldown.`,
  },
  fun: {
    label: 'Fun and info',
    emoji: '🎮',
    lines: [
      ['/game <name>', 'Start a mini game'],
      ['/game stop', 'Stop the running game'],
      ['/rps <user>', 'Rock paper scissors'],
      ['/calc', 'Calculator'],
      ['v!avatar [@user]', "See someone's avatar"],
      ['v!userinfo [@user]', 'See info about someone'],
      ['v!serverinfo', 'See info about the server'],
      ['v!ping', "Check the bot's ping"],
      ['v!afk [reason]', 'Go AFK until you type again'],
      ['/vouch lb', 'Vouch leaderboard'],
      ['/vouch see <user>', 'See someone\'s vouches'],
      ['/poll', 'Make a poll', 'Staff'],
    ],
  },
  jokes: {
    label: 'Jokes',
    emoji: '😂',
    blurb: 'Ping someone, or no ping to check yourself. Scores change every day.',
    lines: [
      ['v!aura', 'Check your aura'],
      ['v!rizz', 'Check your rizz'],
      ['v!iq', 'Check your IQ'],
      ['v!skill', 'Skill issue or not'],
      ['v!sus', 'How sus you are'],
      ['v!npc', 'How much of an NPC you are'],
      ['v!cooked', 'How cooked you are'],
      ['v!fish  ·  v!sub  ·  v!forehead', 'Random 1 to 12 inches'],
      ['v!duo @user [@user]', 'Rate a duo'],
      ['v!roast @user', 'Roast someone'],
      ['v!bonk  ·  v!slap  ·  v!hug  ·  v!yeet', 'Do it to someone'],
      ['v!8ball <question>', 'Ask the 8 ball'],
      ['v!choose a, b, c', 'Let the bot pick'],
      ['v!flip  ·  v!roll [max]', 'Flip a coin or roll a dice'],
    ],
  },
  giveaways: {
    label: 'Giveaways',
    emoji: '🎉',
    lines: [
      ['/giveaway start', 'Start a giveaway or Split or Steal', 'Staff'],
      ['/giveaway end <id>', 'End one now', 'Staff'],
      ['/giveaway reroll <id>', 'Pick new winners', 'Staff'],
      ['/ign giveaway', 'Everyone spams their IGN, one gets picked', 'Staff'],
      ['/gw ping', 'Ping giveaways or drops', 'Staff'],
      ['/item giveaway', 'Give away VB or items', 'Max perms'],
      ['/gw total', 'Make the total given channel', 'Max perms'],
      ['/gwcount add | remove <amount>', 'Change the total given', 'Max perms'],
    ],
    note: 'Press **Join** again to use an extra entry (up to 3) or to leave.',
  },
  services: {
    label: 'Services and discounts',
    emoji: '🏗️',
    blurb: `Building and digging. Only pay **${config.payIgn}**.`,
    lines: [
      ['/disc check <code>', 'Check a code'],
      ['/disc use <code> <price>', 'Use a code on a build', 'Staff'],
      ['/tos', 'Post the services TOS', 'Admin'],
      ['/discount gen <percent>', 'Make a one-time code, up to 70% off', 'Max perms'],
      ['/disc give <code> <user>', 'DM someone a code', 'Max perms'],
    ],
  },
  tickets: {
    label: 'Tickets and panels',
    emoji: '🎫',
    lines: [
      ['/remind [note]  ·  v!remind', 'DM the owner about their ticket', 'Staff'],
      ['/ticket add <user>  ·  v!add @user', 'Add someone', 'Staff'],
      ['/ticket rename <name>  ·  v!rename', 'Rename the ticket', 'Staff'],
      ['/ticket close', 'Ask to close it', 'Staff'],
      ['/close', 'Close now or ask the owner', 'Staff'],
      ['/request ping', 'Request a ping', 'Staff'],
      ['/panel <type>', 'Post a panel', 'Admin'],
      ['/roles', 'Post the reaction roles', 'Admin'],
      ['/custom', 'Post a custom ticket panel', 'Admin'],
      ['/embed create', 'Post an embed', 'Staff'],
      ['/config edit', 'Edit the TOS or guides', 'High staff'],
      ['/embed change <message id>', 'Edit an embed the bot sent', 'Max perms'],
    ],
  },
  apps: {
    label: 'Applications',
    emoji: '📝',
    lines: [
      ['/app history <user>', 'See someone\'s applications', 'Staff'],
      ['/app close <app>', 'Close an application', 'Admin'],
      ['/app blacklist <user>', 'Stop someone applying', 'Admin'],
      ['/app unblacklist <user>', 'Let them apply again', 'Admin'],
      ['/app open <app>', 'Open an application', 'Max perms'],
    ],
  },
  mod: {
    label: 'Moderation',
    emoji: '🛡️',
    blurb: 'You can use a user ID instead of a ping. Kick, ban, timeout and warn take more than one person.',
    lines: [
      ['/warn  ·  v!warn @user reason', 'Warn someone', 'Staff'],
      ['v!unwarn @user', 'Remove their last warning', 'Staff'],
      ['/timeout  ·  v!to @user 10m reason', 'Time someone out', 'Staff'],
      ['v!mute @user', 'Mute or unmute', 'Staff'],
      ['/kick <user>', 'Kick someone', 'Staff'],
      ['v!kick @user reason', 'Kick someone', 'High staff'],
      ['v!lock  ·  v!unlock', 'Lock or unlock the channel', 'Staff'],
      ['v!slowmode 10s', 'Set slowmode', 'Staff'],
      ['v!snipe', 'See deleted messages', 'Staff'],
      ['v!purge 50', 'Delete up to 100 messages', 'High staff'],
      ['v!give role @user <role>', 'Give a role', 'High staff'],
      ['v!take role @user <role>', 'Take a role', 'High staff'],
      ['v!temp role @user <role> 12d', 'Give a role for a set time', 'High staff'],
      ['v!stick text  ·  v!unstick', 'Keep a message at the bottom', 'High staff'],
      ['/sticky set | remove', 'Keep a message at the bottom', 'Admin'],
      ['/ban  ·  v!ban @user 7d reason', 'Ban someone', 'Max perms'],
      ['v!csnipe', 'Clear deleted messages', 'Max perms'],
      ['/ping prot', 'Ping protection', 'Max perms'],
      ['/honeypot', 'Set up a honeypot', 'Admin'],
      ['/blacklist <user>', 'Ban someone for good', 'Owner'],
      ['/unblacklist <user>', 'Undo a blacklist', 'Owner'],
    ],
  },
  staff: {
    label: 'Staff',
    emoji: '👥',
    lines: [
      ['/staff center', 'Open the staff center', 'Staff'],
      ['/staff lb  ·  /staff all-time', 'Staff points', 'Staff'],
      ['/staff activity [user]', 'This week\'s activity', 'Staff'],
      ['/staff see <user>', 'Check warns and strikes', 'Staff'],
      ['/active check | view | reset', 'Activity checks', 'Staff'],
      ['/loa request', 'Ask for time off', 'Staff'],
      ['/st ping', 'Ping staff streams', 'Staff'],
      ['/support vc <user>', 'Make a private support VC', 'Staff'],
      ['v!close', 'Close a support VC', 'Staff'],
      ['/channelinfo <channel>', 'Channel info', 'Staff'],
      ['v!guide  ·  v!staff guide', 'Show a guide', 'High staff'],
      ['/staff announce', 'Announce something to staff', 'Max perms'],
      ['/staff review <option>', 'Weekly staff review', 'Max perms'],
      ['/server-management view', 'Server and staff overview', 'Max perms'],
      ['/vouch center', 'Manage vouches', 'Max perms'],
    ],
  },
};

const ACCESS = [null, 'Staff', 'High staff', 'Admin', 'Max perms', 'Owner'];

function menuRow(selected) {
  const option = (key, label, emoji) => ({ label, value: key, emoji, default: key === selected });

  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('help_menu')
      .setPlaceholder('Pick a category')
      .addOptions(
        option('start', 'Overview', '📖'),
        ...Object.entries(PAGES).map(([key, page]) => option(key, page.label, page.emoji))
      )
  );
}

function overview() {
  const list = Object.values(PAGES).map((p) => `${p.emoji}  **${p.label}**`);
  return [list.join('\n'), '-# `/` for slash commands, `v!` for prefix commands.'];
}

function pageBlocks(page) {
  const blocks = page.blurb ? [page.blurb] : [];

  for (const access of ACCESS) {
    const lines = page.lines.filter((line) => (line[2] || null) === access);
    if (!lines.length) continue;
    blocks.push([`**${access || 'Everyone'}**`, ...lines.map(([cmd, what]) => `\`${cmd}\`  ${what}`)].join('\n'));
  }

  if (page.note) blocks.push(`-# ${page.note}`);
  return blocks;
}

function helpPayload(key = 'start', member = null) {
  const page = PAGES[key];
  const tag = member && (hasMaxPerms(member) ? 'Max perms' : isMod(member) || isSupport(member) ? 'Staff' : null);

  return card({
    header: page ? `## ${page.emoji}  ${page.label}` : '## 📖  Help',
    blocks: page ? pageBlocks(page) : overview(),
    rows: [menuRow(page ? key : 'start')],
    footer: tag ? `Your access: ${tag}` : null,
  });
}

module.exports = { helpPayload, PAGES };
