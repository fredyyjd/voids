// scamVouch.js — any channel scam vouch detection + confirm flow
// Language: JavaScript (discord.js)  |  Runtime: Node.js  |  Target: Discord bot

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const SCAM_LOG_CHANNEL    = '1527240245928656916'; // plain-text scam log
const SCAM_REVIEW_CHANNEL = '1558837519276314725'; // staff accept/deny
const SCAMMER_ROLE        = '1543173530160734249';
const NOT_TRUSTED_ROLE    = '1558422818255798272';

const LOADING_EMOJI = '<:blue_loading_head:1573510444889546942>';
const TICK_EMOJI    = '<:green_tick_head:1573510507854303323>';
const CROSS_EMOJI   = '<:red_x_head:1573510477215174869>';

// reporter id -> { scammerId, scammerTag, originalMsgId, guildId, channelId, dmMsg, dmMsgId, timeoutHandle }
const sessions = new Map();

// accepted scam records (saved to disk so a restart doesn't wipe them): scammerId -> [{ reporterId, proof, ts }]
const createStore = require('./jsonStore');
const { embedCard, embedPayloadFor } = require('./ui');
const scamStore = createStore('scam_records.json', {});

function addScamRecord(scammerId, reporterId, proof) {
  const list = scamStore.get(scammerId) || [];
  list.push({ reporterId, proof, ts: Date.now() });
  scamStore.set(scammerId, list);
}

function scamRecordsFor(userId) {
  return scamStore.get(userId) || [];
}

// Remove ALL scam records for a user (kept for anything else that uses it).
function removeScamFor(userId) {
  const count = scamRecordsFor(userId).length;
  scamStore.delete(userId);
  return count;
}

// Remove ONE scam record (the newest). The Scammer + Not Trusted roles are only
// taken off when that was their last record - if they still have more, they keep the roles.
async function removeOneScam(guild, userId) {
  const list = scamRecordsFor(userId);
  const hadRecord = list.length > 0;

  if (hadRecord) list.pop();
  if (list.length) scamStore.set(userId, list);
  else scamStore.delete(userId);

  const remaining = list.length;
  let rolesRemoved = false;

  if (remaining === 0 && guild) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (member) {
      const toRemove = [SCAMMER_ROLE, NOT_TRUSTED_ROLE].filter((r) => member.roles.cache.has(r));
      if (toRemove.length) {
        await member.roles.remove(toRemove, 'Last scam record removed').catch(() => {});
        rolesRemoved = true;
      }
    }
  }

  return { hadRecord, remaining, rolesRemoved };
}

// temp store: `${scammerId}:${reporterId}` -> proof string (cleared on accept/deny)
const pendingProof = new Map();

const SCAM_VOUCH_RE = /scam[\s_-]*vouch\w*/i;

function parseScamVouch(message) {
  if (!message.guild || message.author?.bot) return null;
  if (!SCAM_VOUCH_RE.test(message.content)) return null;
  const mentioned = message.mentions.users.first();
  if (!mentioned || mentioned.id === message.author.id || mentioned.bot) return null;
  return { scammerId: mentioned.id, scammerTag: mentioned.username };
}

// ─── Step 1 ───────────────────────────────────────────────────────────────────
async function handleScamVouch(message) {
  const parsed = parseScamVouch(message);
  if (!parsed) return false;

  const { scammerId, scammerTag } = parsed;
  const reporter = message.author;

  // If reporter already has an active session, just update the existing DM embed
  // instead of opening a second flow
  if (sessions.has(reporter.id)) {
    const existing = sessions.get(reporter.id);
    if (existing.dmMsg) {
      const updatedEmbed = new EmbedBuilder()
        .setColor(0xED4245)
        .setTitle('⚠️ Scam Vouch Confirmation')
        .setDescription(
          `You sent a scam vouch for **${scammerTag}** (<@${scammerId}>).\n\n` +
          `Did they actually scam you or someone else?\n\n` +
          `-# If you press **Yes**, you'll be asked for proof before it goes to staff.\n` +
          `-# *(updated — previous pending report replaced)*`
        );

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`sv_confirm_yes:${reporter.id}:${scammerId}:${message.id}`)
          .setLabel('Yes — they scammed')
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`sv_confirm_no:${reporter.id}:${message.id}`)
          .setLabel('No — my mistake')
          .setStyle(ButtonStyle.Secondary)
      );

      await existing.dmMsg.edit({ ...embedPayloadFor(existing.dmMsg, updatedEmbed, { rows: [row] }) }).catch(() => {});
    }

    clearSession(reporter.id);

    // re-register with new target
    const sess = sessions.get(reporter.id); // already cleared, re-set below
  }

  await message.react(LOADING_EMOJI).catch(() => {});
  await message.reply({
    content: `-# 🔍 Scam vouch detected — <@${reporter.id}>, check your DMs and confirm. The vouch will be deleted if you don't respond within 5 hours.`,
    allowedMentions: { users: [reporter.id] },
  }).catch(() => {});

  const dm = await reporter.createDM().catch(() => null);
  if (!dm) {
    await message.react(CROSS_EMOJI).catch(() => {});
    return true;
  }

  const embed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('⚠️ Scam Vouch Confirmation')
    .setDescription(
      `You sent a scam vouch for **${scammerTag}** (<@${scammerId}>).\n\n` +
      `Did they actually scam you or someone else?\n\n` +
      `-# If you press **Yes**, you'll be asked for proof before it goes to staff.`
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sv_confirm_yes:${reporter.id}:${scammerId}:${message.id}`)
      .setLabel('Yes — they scammed')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`sv_confirm_no:${reporter.id}:${message.id}`)
      .setLabel('No — my mistake')
      .setStyle(ButtonStyle.Secondary)
  );

  const dmMsg = await dm.send({ ...embedCard(embed, { rows: [row] }) }).catch(() => null);

  const handle = setTimeout(async () => {
    if (!sessions.has(reporter.id)) return;
    const sess = sessions.get(reporter.id);
    sessions.delete(reporter.id);

    await message.delete().catch(() => {});

    await reporter.send({ ...embedCard(new EmbedBuilder()
        .setColor(0xFEE75C)
        .setTitle('⏰ Scam Vouch Removed')
        .setDescription(
          `Your scam vouch for **${scammerTag}** was removed because you didn't respond in time.\n\n` +
          `You can still report them — just send another scam vouch and confirm in DMs.`
        )) }).catch(() => {});

    if (dmMsg) await dmMsg.edit({ components: [] }).catch(() => {});
  }, 5 * 60 * 60 * 1000);

  sessions.set(reporter.id, {
    scammerId,
    scammerTag,
    originalMsgId: message.id,
    guildId: message.guildId,
    channelId: message.channelId,
    dmMsg,
    dmMsgId: dmMsg?.id || null,
    timeoutHandle: handle,
  });

  return true;
}

// ─── Step 2a: No ──────────────────────────────────────────────────────────────
async function handleConfirmNo(interaction) {
  const [, reporterId, originalMsgId] = interaction.customId.split(':');
  if (interaction.user.id !== reporterId) return;

  const ch = interaction.client.channels.cache.get(sessions.get(reporterId)?.channelId || SCAM_LOG_CHANNEL);
  if (ch) await ch.messages.delete(originalMsgId).catch(() => {});

  clearSession(reporterId);

  await interaction.update({ ...embedPayloadFor(interaction.message, new EmbedBuilder()
      .setColor(0x57f287)
      .setDescription('✅ Scam vouch removed — no action taken.')) });
}

// ─── Step 2b: Yes → modal ─────────────────────────────────────────────────────
async function handleConfirmYes(interaction) {
  const parts = interaction.customId.split(':');
  const reporterId    = parts[1];
  const scammerId     = parts[2];
  const originalMsgId = parts[3];
  if (interaction.user.id !== reporterId) return;

  const modal = new ModalBuilder()
    .setCustomId(`sv_proof:${reporterId}:${scammerId}:${originalMsgId}`)
    .setTitle('Scam Report Details');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('sv_proof_text')
        .setLabel('Proof (describe or paste link/evidence)')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Screenshot links, transaction IDs, descriptions...')
        .setRequired(true)
        .setMaxLength(1000)
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('sv_comment_text')
        .setLabel('Additional comment (optional)')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Anything else staff should know?')
        .setRequired(false)
        .setMaxLength(500)
    )
  );

  await interaction.showModal(modal);
}

// ─── Step 3: Proof submitted ──────────────────────────────────────────────────
async function handleProofSubmit(interaction) {
  const parts = interaction.customId.replace('sv_proof:', '').split(':');
  const reporterId    = parts[0];
  const scammerId     = parts[1];
  const originalMsgId = parts[2];

  if (interaction.user.id !== reporterId) return;

  const proof   = interaction.fields.getTextInputValue('sv_proof_text');
  const comment = interaction.fields.getTextInputValue('sv_comment_text') || '';

  const sess = sessions.get(reporterId) || {};

  // Disable the DM confirm embed so they can't spam re-submit
  if (sess.dmMsg) {
    await sess.dmMsg.edit({ ...embedPayloadFor(sess.dmMsg, new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle('✅ Report Submitted')
        .setDescription('Your scam report has been sent to staff. You\'ll be notified of the outcome.')) }).catch(() => {});
  }

  clearSession(reporterId);

  const ch = interaction.client.channels.cache.get(sess.channelId || SCAM_LOG_CHANNEL);
  if (ch) await ch.messages.delete(originalMsgId).catch(() => {});

  const scammerTag = sess.scammerTag || 'Unknown';

  const reviewCh = await interaction.client.channels.fetch(SCAM_REVIEW_CHANNEL).catch(() => null);
  if (!reviewCh?.isTextBased()) {
    await interaction.reply({ ...embedCard(new EmbedBuilder().setColor(0xED4245).setDescription('❌ Could not reach the staff review channel.')), ephemeral: true }).catch(() => {});
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('🚨 Scam Report — Pending Review')
    .addFields(
      { name: 'Scammer',  value: `<@${scammerId}> — \`${scammerTag}\``,    inline: true },
      { name: 'Reporter', value: `<@${reporterId}>`,                         inline: true },
      { name: 'Date',     value: `<t:${Math.floor(Date.now() / 1000)}:F>`,  inline: true },
      { name: 'Proof',    value: proof.slice(0, 1000) },
      { name: 'Comment',  value: comment.trim() || '*None*' },
    )
    .setFooter({ text: 'Accept = Scammer + Not Trusted roles  •  Deny = no action' })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`sv_accept:${scammerId}:${reporterId}`)
      .setLabel('✅ Accept')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`sv_deny:${scammerId}:${reporterId}`)
      .setLabel('❌ Deny')
      .setStyle(ButtonStyle.Danger)
  );

  pendingProof.set(`${scammerId}:${reporterId}`, proof);
  await reviewCh.send({ ...embedCard(embed, { rows: [row] }) });

  await interaction.reply({ ...embedCard(new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle('✅ Report Submitted')
      .setDescription('Your scam report has been sent to staff for review. Thank you for keeping the server safe!')), ephemeral: true }).catch(() => {});
}

// ─── Step 4a: Staff Accept ────────────────────────────────────────────────────
async function handleStaffAccept(interaction) {
  const [, scammerId, reporterId] = interaction.customId.split(':');

  let roleMentions = '';
  try {
    const member = await interaction.guild.members.fetch(scammerId).catch(() => null);
    if (member) {
      const toAdd = [NOT_TRUSTED_ROLE, SCAMMER_ROLE].filter(r => !member.roles.cache.has(r));
      if (toAdd.length) await member.roles.add(toAdd, 'Scam vouch accepted by staff');
      roleMentions = toAdd.map(r => `<@&${r}>`).join(', ') || 'already had roles';
    }
  } catch (err) {
    roleMentions = `role error: ${err.message}`;
  }

  const proof = pendingProof.get(`${scammerId}:${reporterId}`) || '';
  pendingProof.delete(`${scammerId}:${reporterId}`);
  addScamRecord(scammerId, reporterId, proof);

  // Update the staff review embed so it can't be double-clicked
  const acceptEmbed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ Scam Report Accepted')
    .setDescription(
      `**Scammer:** <@${scammerId}>\n` +
      `**Reviewed by:** <@${interaction.user.id}>\n` +
      `Roles applied: ${roleMentions}`
    )
    .setTimestamp();

  await interaction.update({ ...embedPayloadFor(interaction.message, acceptEmbed) });

  // Plain text to scam log channel
  const logCh = await interaction.client.channels.fetch(SCAM_LOG_CHANNEL).catch(() => null);
  if (logCh?.isTextBased()) {
    const reporter = await interaction.client.users.fetch(reporterId).catch(() => null);
    const scammer  = await interaction.client.users.fetch(scammerId).catch(() => null);

    await logCh.send({
      content:
        `**Scammer**: <@${scammerId}>${scammer ? ` (${scammer.username})` : ''} ` +
        `reporter: <@${reporterId}>${reporter ? ` (${reporter.username})` : ''}\n` +
        `Reason by reporter: ${proof ? proof.slice(0, 600) : 'none given'}\n` +
        `actions applied: <@&${NOT_TRUSTED_ROLE}>, <@&${SCAMMER_ROLE}> had been given to them\n` +
        `-# Thank you <@${reporterId}> for keeping are server safe`,
      allowedMentions: { parse: [] },
    });
  }

  // DM reporter
  const reporter = await interaction.client.users.fetch(reporterId).catch(() => null);
  if (reporter) {
    await reporter.send({ ...embedCard(new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle('✅ Scam Report Accepted')
        .setDescription(
          `Your report against <@${scammerId}> has been reviewed and **accepted**.\n\n` +
          `They have been given the Scammer and Not Trusted roles.\n\n` +
          `Thank you for keeping our server safe! 💚`
        )) }).catch(() => {});
  }
}

// ─── Step 4b: Staff Deny ─────────────────────────────────────────────────────
async function handleStaffDeny(interaction) {
  const [, scammerId, reporterId] = interaction.customId.split(':');
  pendingProof.delete(`${scammerId}:${reporterId}`);

  const denyEmbed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('❌ Scam Report Denied')
    .setDescription(
      `**Scammer:** <@${scammerId}>\n` +
      `**Reviewed by:** <@${interaction.user.id}>\n` +
      `No action taken.`
    )
    .setTimestamp();

  await interaction.update({ ...embedPayloadFor(interaction.message, denyEmbed) });

  const reporter = await interaction.client.users.fetch(reporterId).catch(() => null);
  if (reporter) {
    await reporter.send({ ...embedCard(new EmbedBuilder()
        .setColor(0xED4245)
        .setTitle('❌ Scam Report Denied')
        .setDescription(
          `Your report against <@${scammerId}> was reviewed and **denied** — not enough evidence or determined not a scam.\n\n` +
          `If you have more proof, feel free to open a ticket.`
        )) }).catch(() => {});
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function clearSession(reporterId) {
  const sess = sessions.get(reporterId);
  if (sess?.timeoutHandle) clearTimeout(sess.timeoutHandle);
  sessions.delete(reporterId);
}

module.exports = {
  handleScamVouch,
  handleConfirmNo,
  handleConfirmYes,
  handleProofSubmit,
  handleStaffAccept,
  handleStaffDeny,
  scamRecordsFor,
  removeScamFor,
  removeOneScam,
};
