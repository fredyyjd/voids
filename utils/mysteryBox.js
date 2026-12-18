const { ButtonBuilder, ButtonStyle, ActionRowBuilder, MessageFlags } = require('discord.js');
const economy = require('./economy');
const { vbox: box } = require('./box');
const { openBox, rollBox, itemLabel } = require('./shopItems');

const EPHEMERAL = MessageFlags.Ephemeral;
const running = new Set();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const FRAMES = [
  ['📦', '.'],
  ['🎁', '..'],
  ['✨', '...'],
  ['📦', '.'],
  ['🎁', '..'],
  ['💫', '...'],
  ['🎰', '.'],
  ['🎁', '..'],
  ['🌟', '...'],
];

const boxesOf = (userId) => economy.peek(userId).boxes || 0;
const plural = (n) => `${n} Mystery Box${n === 1 ? '' : 'es'}`;

// Open 1, 10, 50 or everything. Only the sizes the person can actually do are shown.
const openRow = (n = 1) => {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('mbox_open').setLabel('Open 1').setEmoji('📦').setStyle(ButtonStyle.Success)
  );

  if (n >= 10) row.addComponents(new ButtonBuilder().setCustomId('mbox_n:10').setLabel('Open 10').setStyle(ButtonStyle.Success));
  if (n >= 50) row.addComponents(new ButtonBuilder().setCustomId('mbox_n:50').setLabel('Open 50').setStyle(ButtonStyle.Success));
  if (n > 1) row.addComponents(new ButtonBuilder().setCustomId('mbox_all').setLabel(`Open all (${n})`).setStyle(ButtonStyle.Primary));

  row.addComponents(new ButtonBuilder().setCustomId('mbox_wait').setLabel('Wait').setEmoji('⏳').setStyle(ButtonStyle.Secondary));
  return row;
};

function offerPayload(userId) {
  const n = boxesOf(userId);

  return box(
    [
      '# 📦  Your Mystery Box is here',
      `You have **${plural(n)}**. Open it now, or wait and open it later.`,
      '-# Waiting is fine. It stays in your `/inv` and you can open it there any time.',
    ],
    { rows: [openRow(n)] }
  );
}

const waitPayload = (userId) =>
  box([
    '# ⏳  Saved for later',
    `Your **${plural(boxesOf(userId))}** ${boxesOf(userId) === 1 ? 'is' : 'are'} safe in your inventory.`,
    'Open it any time from `/inv`, next to Mystery Boxes.',
  ]);

const frame = (emoji, dots) => box(`# ${emoji}  Opening your Mystery Box${dots}`);

function revealPayload(prize, left) {
  const rows = left > 0 ? [openRow(left)] : [];

  return box(
    [
      '# 🎉  Mystery Box opened',
      'You got',
      `## ${prize}`,
      left > 0 ? `You still have **${plural(left)}**. Open another?` : null,
    ],
    { rows }
  );
}

// Sends the "open it now or wait" DM. Returns false when the DM could not be sent.
async function offer(client, userId) {
  try {
    const user = await client.users.fetch(userId);
    await user.send(offerPayload(userId));
    return true;
  } catch {
    return false;
  }
}

// Takes one box, picks the prize, and plays the animation through edit().
async function play(edit, userId) {
  if (running.has(userId)) return { ok: false, reason: 'busy' };
  if (boxesOf(userId) < 1) return { ok: false, reason: 'none' };

  running.add(userId);

  try {
    const u = economy.user(userId);
    u.boxes -= 1;
    economy.touch();

    const prize = openBox(userId);
    require('./vbLog').reward(userId, `Mystery Box: ${prize.replace(/\*/g, '')}`);

    for (const [emoji, dots] of FRAMES) {
      await edit(frame(emoji, dots)).catch(() => {});
      await sleep(900);
    }

    await edit(revealPayload(prize, boxesOf(userId))).catch((err) => {
      console.error('[mystery box] could not show the prize:', err.message);
    });

    return { ok: true, prize };
  } finally {
    running.delete(userId);
  }
}

function summaryPayload(t, left) {
  const lines = [`💰  **${economy.fmt(t.vb)}** in VB`];
  if (t.entries) lines.push(`🎟️  **${t.entries}** extra giveaway ${t.entries === 1 ? 'entry' : 'entries'}`);
  if (t.colours.length) lines.push(`🎨  New colours: ${t.colours.map((k) => `**${itemLabel(k)}**`).join(', ')}`);
  if (t.jackpots) lines.push(`🎰  **${t.jackpots}** jackpot${t.jackpots === 1 ? '' : 's'}!`);

  return box(
    [
      `# 🎉  Opened ${plural(t.opened)}`,
      lines.join('\n'),
      left > 0 ? `You still have **${plural(left)}**.` : '-# That was your last one.',
    ],
    { rows: left > 0 ? [openRow(left)] : [] }
  );
}

// Opens up to `want` boxes at once and shows one summary.
async function playMany(edit, userId, want) {
  if (running.has(userId)) return { ok: false, reason: 'busy' };

  const n = Math.min(want, boxesOf(userId));
  if (n < 1) return { ok: false, reason: 'none' };

  running.add(userId);

  try {
    const u = economy.user(userId);
    u.boxes -= n;
    economy.touch();

    const t = { opened: n, vb: 0, entries: 0, colours: [], jackpots: 0 };

    for (let i = 0; i < n; i += 1) {
      const r = rollBox(userId);
      if (r.kind === 'vb') t.vb += r.vb;
      else if (r.kind === 'entries') t.entries += r.entries;
      else t.colours.push(r.key);
      if (r.jackpot) t.jackpots += 1;
    }

    require('./vbLog').reward(userId, `Opened ${n} Mystery Boxes: ${t.vb} VB, ${t.entries} entries, ${t.colours.length} colours`);

    for (const [emoji, dots] of FRAMES.slice(0, 4)) {
      await edit(box(`# ${emoji}  Opening ${plural(n)}${dots}`)).catch(() => {});
      await sleep(800);
    }

    await edit(summaryPayload(t, boxesOf(userId))).catch((err) => console.error('[mystery box] could not show the prizes:', err.message));
    return { ok: true };
  } finally {
    running.delete(userId);
  }
}

async function handle(interaction) {
  const id = interaction.customId;
  const userId = interaction.user.id;

  // Open pressed on the DM.
  if (id === 'mbox_open') {
    await interaction.deferUpdate();
    const result = await play((payload) => interaction.editReply(payload), userId);

    if (!result.ok) {
      const text = result.reason === 'busy' ? 'Hold on, a box is already opening.' : 'You have no Mystery Boxes left.';
      await interaction.editReply(box(`# 📦  ${text}`)).catch(() => {});
    }
    return;
  }

  // Open 10 / 50 / all pressed on the DM.
  if (id === 'mbox_all' || id.startsWith('mbox_n:')) {
    await interaction.deferUpdate();
    const want = id === 'mbox_all' ? boxesOf(userId) : Number(id.slice(7)) || 1;
    const result = await playMany((payload) => interaction.editReply(payload), userId, want);

    if (!result.ok) {
      const text = result.reason === 'busy' ? 'Hold on, a box is already opening.' : 'You have no Mystery Boxes left.';
      await interaction.editReply(box(`# 📦  ${text}`)).catch(() => {});
    }
    return;
  }

  // Wait pressed on the DM.
  if (id === 'mbox_wait') {
    return interaction.update(waitPayload(userId));
  }

  // Open pressed in /inv: the opening happens in a DM.
  if (id === 'mbox_inv') {
    const { invPayload } = require('./shop');
    await interaction.deferUpdate();

    if (boxesOf(userId) < 1) {
      return interaction.editReply(invPayload(interaction.user, interaction.member, 'You have no Mystery Boxes left.'));
    }

    if (running.has(userId)) {
      return interaction.followUp({ content: '📦 A box is already opening. Check your DMs.', flags: EPHEMERAL });
    }

    // Several boxes: send the open 1 / 10 / 50 / all choices instead of opening one straight away.
    if (boxesOf(userId) > 1) {
      const sent = await offer(interaction.client, userId);
      const note = sent ? '📬 Check your DMs and pick how many to open.' : "I couldn't DM you. Turn on DMs from server members and press Open again.";
      return interaction.editReply(invPayload(interaction.user, interaction.member, note));
    }

    let dm;
    try {
      dm = await interaction.user.send(frame(...FRAMES[0]));
    } catch {
      return interaction.followUp({
        content: "❌ I couldn't DM you. Turn on DMs from server members, then press Open again. Your box is still safe.",
        flags: EPHEMERAL,
      });
    }

    await interaction.editReply(invPayload(interaction.user, interaction.member, '📬 Check your DMs, your box is opening.')).catch(() => {});

    await play((payload) => dm.edit(payload), userId);

    await interaction.editReply(invPayload(interaction.user, interaction.member)).catch(() => {});
  }
}

module.exports = { offer, handle };
