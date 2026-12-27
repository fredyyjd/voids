const config = require('../config.json');

// The text for v!guide and v!staff guide.
// Every string in `body` is its own block. Start one with ### to give it a heading.

const lines = (...list) => list.join('\n');

const SERVER = {
  title: 'VoidsCove Guide',
  credit: 'Guide made by <@1487179897725124711>',
  intro: 'New here? Pick a topic below, or press **Next** to read it from the start.',
  sections: [
    {
      key: 'home',
      emoji: '🏠',
      label: 'Start here',
      hint: 'Rules, roles and voting',
      body: [
        lines('### Do these first', '1. Read the **guidelines**', '2. Pick your pings in **reaction roles**', '3. Say hi in **general**'),
        lines('### Are we legit', 'Vote yes or no. If you vote no you have **24 hours** to open a ticket with proof, or you get banned. Misclicked? Just take your reaction off.'),
        lines('### Also in this category', '**Boosts**  ·  who boosted the server', '**Achievements**  ·  top players and new unlocks'),
      ],
    },
    {
      key: 'tickets',
      emoji: '🎫',
      label: 'Tickets',
      hint: 'How to get help from staff',
      body: [
        lines('### Open one', '1. Go to <#1526923660823232553>', '2. Press the button that fits', '3. Tell us what you need', '4. Wait for staff in your private thread'),
        lines('### What they are for', '- Questions and support', '- Claiming or sponsoring a giveaway', '- Partnerships', '- A missed gamble (have your clip ready)'),
        '-# You can have 2 open at once. Troll tickets get punished.',
      ],
    },
    {
      key: 'giveaways',
      emoji: '🎉',
      label: 'Giveaways',
      hint: 'How to join and claim',
      body: [
        lines('### Join', 'Press **Join** on any giveaway. Press it again to use an extra entry or to leave.'),
        lines('### If you win', '1. Press **Claim Prize** before the timer runs out', '2. Type your IGN', '3. The host pays you in game'),
        lines('### Where', '**Giveaways**  ·  <#1526932749061980180>', '**Quickdrops**  ·  <#1526932819996180510>', '**More**  ·  <#1532002698101002372>  <#1573488648559534222>  <#1563392820885061692>', '**Full rules**  ·  <#1526933001362210836>'),
      ],
    },
    {
      key: 'services',
      emoji: '🏗️',
      label: 'Building and digging',
      hint: 'Order a base or a hole',
      body: [
        lines('### Order', '1. Read <#1573235956339707944>', '2. Pick a schematic (channels below)', '3. Open a service ticket and send it', '4. Agree on a price with your builder', `5. Pay **${config.payIgn}** and send a screenshot`),
        `⚠️ Only pay **${config.payIgn}**, never staff.`,
        lines('### Schematics', '**Stashes**  ·  <#1565869443861708910>', '**Gamble bases**  ·  <#1565869764633436241>', '**Regear bases**  ·  <#1565870049372410057>', '**Rgear**  ·  <#1565870328134107156>', '**Traps**  ·  <#1565870447252349038>', '**Search them all**  ·  <#1567859007589449789>'),
        '-# All done? Vouch your builder and rate us in <#1577493609110962276>.',
      ],
    },
    {
      key: 'spawners',
      emoji: '💀',
      label: 'Spawners',
      hint: 'Buy or sell spawners',
      body: [
        lines('### Buy or sell', '1. Check prices in <#1526932906486927441>', '2. Press **Buy spawners** or **Sell spawners**', '3. Say which type and how many'),
        lines('### Stay safe', '- Minimum 5 spawners', '- We never go first', '- We never trade in DMs', '- Each staff rank has a trade limit, listed on the panel'),
      ],
    },
    {
      key: 'vb',
      emoji: '💰',
      label: 'Void Bucks',
      hint: 'Earn and spend VB',
      body: [
        "Void Bucks (VB) is the server's own currency.",
        lines('### Earn', '- Chat and level up', '- Count in the counting channel', '- Unlock achievements', '- Work a shift in <#1582027778667188356> with `v!cove job`'),
        lines('### Spend', 'Name colours, image perms, badges and more in the item shop.'),
        lines('### Handy commands', '`v!bal`  your balance', '`v!bank`  deposit and withdraw', '`v!pay @user 50`  pay someone', '`/inv`  everything you own'),
        '-# Keep VB in your bank. People can steal your cash. Farming VB gets you punished.',
      ],
    },
    {
      key: 'applications',
      emoji: '📝',
      label: 'Applications',
      hint: 'Join the team',
      body: [
        lines('### Where to apply', '**Staff and builder**  ·  <#1526923899386728580>', '**Trial partner manager**  ·  <#1583104495426994318>'),
        lines('### Rules', '- No AI. You get blacklisted if we catch it', '- No `@everyone` or `@here` in your answers', '- No one word answers', '- Do not ask staff about your application'),
        '-# Denied? You can try again after 1 week.',
      ],
    },
    {
      key: 'partnerships',
      emoji: '🤝',
      label: 'Partnerships and ads',
      hint: 'Promote your server',
      body: [
        lines('### Partner with us', '1. Check the requirements in <#1526940927392747661>', '2. Open a **Partnership** ticket', '3. We post yours, you post ours, with matching pings'),
        lines('### Buy an ad', '1. Look at the packages in <#1576528221154054316>', '2. Open a ticket there', '3. Tell us the package, the ping and how long'),
        lines('### Links', '**Past ads**  ·  <#1576528296622035104>', '**Rate our ads**  ·  <#1577210717893828759>', '**Blacklisted people**  ·  <#1545969801158205581>'),
      ],
    },
    {
      key: 'channels',
      emoji: '🗺️',
      label: 'Channel map',
      hint: 'What each channel is for',
      body: [
        lines('### 📌 Important', '**Announcements**  ·  news and updates', '**Role info**  ·  what each role does', '**Pearl prices**  ·  current pearl price', '**Streams**  ·  when Voidplier or staff go live', '**Uploads**  ·  new Voidplier videos', '**Polls**  ·  vote on ideas', '**Donut updates**  ·  DonutSMP changes'),
        lines('### 💬 Lounge', '**General**  ·  chat', '**Media**  ·  photos and videos', '**Commands**  ·  use the bot', '**IGN for money**  ·  drop your IGN when it runs', '**Vouches**  ·  vouch for people', '**Counting**  ·  count together'),
        lines('### 📦 Resources', 'Mods and texture packs we use: <#1526940119976640582>  <#1526940223055986728>  <#1563762142266523678>'),
      ],
    },
  ],
};

const STAFF = {
  title: 'VoidsCove Staff Guide',
  credit: null,
  intro: 'Welcome to the team. Pick a topic below, or press **Next** to read it from the start.',
  sections: [
    {
      key: 'tickets',
      emoji: '🎫',
      label: 'Tickets',
      hint: 'Claim, solve, close',
      body: [
        lines('### Handle a ticket', '1. Press **Claim** if it has the button', '2. Say hi and find out what they need', '3. Sort it out', '4. Press **Close**'),
        lines('### Closing', 'The owner gets asked if it is sorted. If they press **Deny**, you can ask again after 20 seconds. You get the points for closing it.'),
        lines('### Good to know', "- A claimed ticket is theirs, stay out unless they ask", "- Can't finish it? Press **Unclaim**", '- High staff can step in any time'),
        lines('### Commands', '`v!remind`  DM the owner if they went quiet', '`v!add @user`  add someone', '`v!rename name`  rename it', '`/close`  close or force close'),
      ],
    },
    {
      key: 'claims',
      emoji: '🧾',
      label: 'Giveaway claims',
      hint: 'Paying winners',
      body: [
        lines('### What happens', '1. The winner presses **Claim Prize** and types their IGN', '2. A payout thread opens in <#1583103899714326759>', '3. The host gets pinged. The winner is not in the thread'),
        lines('### Pay it', '1. Pay the winner in game', '2. Press **Paid**. The winner gets a DM', '3. Press **Close** to save the transcript'),
        lines('### Good to know', '- The host or any staff can press the buttons', '- No host? The ticket staff get pinged', '- Winners can only claim once, before the timer ends', '- Claim tickets from the normal panel: check they really won first'),
      ],
    },
    {
      key: 'giveaways',
      emoji: '🎉',
      label: 'Running giveaways',
      hint: 'Start one and ping it',
      body: [
        lines('### Start one', '1. Run `/giveaway start`', '2. Set the time and prize', '3. Post it. You are the host, so you pay the winner'),
        lines('### Pings', 'Use `/gw ping`.', '**Quickdrop ping**  ·  10m or more', '**Giveaway ping**  ·  50m or more'),
        lines('### Games', '`/game` starts a mini game.'),
      ],
    },
    {
      key: 'schematics',
      emoji: '🧱',
      label: 'Schematics',
      hint: 'Posting schematics',
      body: [
        lines('### Post one', '1. Forward it to the source channel for its category', '2. The bot posts the images and file with credits'),
        lines('### Points', '0.25 each. Posts less than 20 seconds apart do not count, and spamming gets you a warning DM.'),
      ],
    },
    {
      key: 'points',
      emoji: '⭐',
      label: 'Points',
      hint: 'How to earn them and weekly targets',
      body: [
        lines('### Earn', '**2**  ·  close a ticket', '**2**  ·  rename a ticket', '**1**  ·  claim a ticket', '**0.25**  ·  post a schematic', '-# Being active counts too, the bot tracks it.'),
        lines('### Each week', '**10+**  ·  safe from a warning or demotion', '**30+**  ·  can win Staff of the Week'),
        'Resets Sunday 12pm. See it with `/staff lb`.',
      ],
    },
    {
      key: 'moderation',
      emoji: '🛡️',
      label: 'Moderation',
      hint: 'Commands you use every day',
      body: [
        lines('### Punish', '`v!warn @user reason`  warn', '`v!to @user 10m reason`  time out', '`v!mute @user`  mute or unmute'),
        lines('### Channels', '`v!lock` and `v!unlock`  lock the channel', '`v!slowmode 10s`  set slowmode'),
        lines('### Look things up', '`v!snipe`  deleted messages', '`v!userinfo @user`  account info'),
        '-# Always give a reason. Every command is in `/help`.',
      ],
    },
    {
      key: 'other',
      emoji: '📌',
      label: 'Time off and streams',
      hint: 'LOA and stream pings',
      body: [
        lines('### Time off', 'Run `/loa request`, say how many days (max 30) and why. Management accepts or denies it.'),
        lines('### Streams', 'Run `/st ping` in the staff streams channel. It has a 1 hour cooldown.'),
        lines('### Need a ping?', 'Run `/request ping`. If it gets accepted you can use it once.'),
      ],
    },
  ],
};

module.exports = { SERVER, STAFF };
