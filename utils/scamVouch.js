// scamVouch.js — any channel scam vouch detection + confirm flow
//
// Trigger:  message matches /scam\s*vouch/i (or close typos) + @mention
// Flow:
//   1. Bot reacts loading emoji + replies "-# check your DMs…"
//   2. DMs reporter: "did they scam?" Yes / No
//      - No  → deletes original message, done
//      - 5h no answer → DMs "your scam vouch was deleted, you can still report"
//      - Yes → asks for proof (image/text) + comment in DMs
//   3. Posts to SCAM_REVIEW_CHANNEL for staff Accept / Deny
//   4. Accept → gives scammer roles + thanks reporter
//   5. Deny   → notifies reporter

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const SCAM_VOUCH_CHANNEL   = '1527240245928656916'; // where the scam vouch message posts
const SCAM_REVIEW_CHANNEL  = '1558837519276314725'; // staff accept/deny channel
const SCAMMER_ROLE         = '1543173530160734249';
const NOT_TRUSTED_ROLE     = '1558422818255798272';

const LOADING_EMOJI = '<:blue_loading_head:1573510444889546942>';
const TICK_EMOJI    = '<:green_tick_head:1573510507854303323>';
const CROSS_EMOJI   = '<:red_x_head:1573510477215174869>';

// Active sessions: reporterId -> { scammerId, scammerTag, originalMsgId, guildId, dmMsgId, timeoutHandle }
const sessions = new Map();

// ─── Detection ────────────────────────────────────────────────────────────────
// Fuzzy: "scamvouch", "scam vouch", "scam  vouch", "scam_vouch", etc.
// Also catches typos like "scamvouche", "scamvouchd"
const SCAM_VOUCH_RE = /scam[\s_-]*vouch\w*/i;

function parseScamVouch(message) {
  if (!message.guild || message.author?.bot) return null;
  if (!SCAM_VOUCH_RE.test(message.content)) return null;

  // grab first @mention that isn't the author
  const mentioned = message.mentions.users.first();
  if (!mentioned || mentioned.id === message.author.id || mentioned.bot) return null;

  return { scammerId: mentioned.id, scammerTag: mentioned.username };
}

// ─── Step 1: React + reply + DM reporter ─────────────────────────────────────
async function handleScamVouch(message) {
  const parsed = parseScamVouch(message);
  if (!parsed) return false;

  const { scammerId, scammerTag } = parsed;
  const reporter = message.author;

  // React loading
  await message.react(LOADING_EMOJI).catch(() => {});

  // Reply in channel
  await message.reply({
    content: `-# 🔍 Scam vouch detected — <@${reporter.id}>, check your DMs and confirm. The vouch will be deleted if you don't respond within 5 hours.`,
    allowedMentions: { users: [reporter.id] },
  }).catch(() => {});

  // DM reporter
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

  const dmMsg = await dm.send({ embeds: [embed], components: [row] }).catch(() => null);

  // 5-hour timeout
  const handle = setTimeout(async () => {
    if (!sessions.has(reporter.id)) return;
    sessions.delete(reporter.id);

    // delete original message
    await message.delete().catch(() => {});

    // DM reporter
    await reporter.send({
      embeds: [new EmbedBuilder()
        .setColor(0xFEE75C)
        .setTitle('⏰ Scam Vouch Removed')
        .setDescription(
          `Your scam vouch for **${scammerTag}** was removed because you didn't respond in time.\n\n` +
          `You can still report them — just send another scam vouch and confirm in DMs.`
        )],
      components: [],
    }).catch(() => {});

    // disable DM buttons
    if (dmMsg) {
      await dmMsg.edit({ components: [] }).catch(() => {});
    }
  }, 5 * 60 * 60 * 1000);

  sessions.set(reporter.id, {
    scammerId,
    scammerTag,
    originalMsgId: message.id,
    guildId: message.guildId,
    channelId: message.channelId,
    dmMsgId: dmMsg?.id || null,
    timeoutHandle: handle,
  });

  return true;
}

// ─── Step 2a: Reporter said No ───────────────────────────────────────────────
async function handleConfirmNo(interaction) {
  const [, reporterId, originalMsgId] = interaction.customId.split(':');
  if (interaction.user.id !== reporterId) return;

  clearSession(reporterId);

  // delete original message
  try {
    const guild = interaction.client.guilds.cache.find(g =>
      g.channels.cache.has(SCAM_VOUCH_CHANNEL)
    ) || (await interaction.client.guilds.fetch(interaction.user.id).catch(() => null));

    // try to find and delete via channel
    const ch = interaction.client.channels.cache.get(SCAM_VOUCH_CHANNEL);
    if (ch) await ch.messages.delete(originalMsgId).catch(() => {});
  } catch {}

  await interaction.update({
    embeds: [new EmbedBuilder()
      .setColor(0x57f287)
      .setDescription('✅ Scam vouch removed — no action taken.')],
    components: [],
  });
}

// ─── Step 2b: Reporter said Yes → ask for proof ───────────────────────────────
async function handleConfirmYes(interaction) {
  const parts = interaction.customId.split(':');
  const reporterId  = parts[1];
  const scammerId   = parts[2];
  const originalMsgId = parts[3];
  if (interaction.user.id !== reporterId) return;

  const sess = sessions.get(reporterId);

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

// ─── Step 3: Proof submitted → post to staff ─────────────────────────────────
async function handleProofSubmit(interaction) {
  const parts = interaction.customId.replace('sv_proof:', '').split(':');
  const reporterId    = parts[0];
  const scammerId     = parts[1];
  const originalMsgId = parts[2];

  if (interaction.user.id !== reporterId) return;

  const proof   = interaction.fields.getTextInputValue('sv_proof_text');
  const comment = interaction.fields.getTextInputValue('sv_comment_text') || '';

  const sess = sessions.get(reporterId) || {};
  clearSession(reporterId);

  // delete the original scam vouch message
  const ch = interaction.client.channels.cache.get(SCAM_VOUCH_CHANNEL);
  if (ch) await ch.messages.delete(originalMsgId).catch(() => {});

  const scammerTag = sess.scammerTag || 'Unknown';

  // Post to staff review channel
  const reviewCh = await interaction.client.channels.fetch(SCAM_REVIEW_CHANNEL).catch(() => null);
  if (!reviewCh?.isTextBased()) {
    await interaction.reply({
      embeds: [new EmbedBuilder().setColor(0xED4245).setDescription('❌ Could not reach the staff review channel.')],
      ephemeral: true,
    }).catch(() => {});
    return;
  }

  const embed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('🚨 Scam Report — Pending Review')
    .addFields(
      { name: 'Scammer',   value: `<@${scammerId}> — \`${scammerTag}\``,    inline: true },
      { name: 'Reporter',  value: `<@${reporterId}>`,                         inline: true },
      { name: 'Date',      value: `<t:${Math.floor(Date.now() / 1000)}:F>`,  inline: true },
      { name: 'Proof',     value: proof.slice(0, 1000) },
      { name: 'Comment',   value: comment.trim() || '*None*' },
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

  await reviewCh.send({ embeds: [embed], components: [row] });

  await interaction.reply({
    embeds: [new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle('✅ Report Submitted')
      .setDescription('Your scam report has been sent to staff for review. Thank you for keeping the server safe!')],
    ephemeral: true,
  }).catch(() => {});
}

// ─── Step 4a: Staff Accept ────────────────────────────────────────────────────
async function handleStaffAccept(interaction) {
  const [, scammerId, reporterId] = interaction.customId.split(':');

  // Apply roles
  let roleNote = '';
  try {
    const guild = interaction.guild;
    const member = await guild.members.fetch(scammerId).catch(() => null);
    if (member) {
      const toAdd = [SCAMMER_ROLE, NOT_TRUSTED_ROLE].filter(r => !member.roles.cache.has(r));
      if (toAdd.length) await member.roles.add(toAdd, 'Scam vouch accepted by staff');
      roleNote = `Roles applied: ${toAdd.length ? toAdd.map(r => `<@&${r}>`).join(', ') : 'already had them'}`;
    } else {
      roleNote = `Could not find scammer in server — roles not applied.`;
    }
  } catch (err) {
    roleNote = `Role error: ${err.message}`;
  }

  const acceptEmbed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('✅ Scam Report Accepted')
    .setDescription(
      `**Scammer:** <@${scammerId}>\n` +
      `**Reviewed by:** <@${interaction.user.id}>\n` +
      `${roleNote}`
    )
    .setFooter({ text: 'Thank you for keeping our server safe.' })
    .setTimestamp();

  await interaction.update({ embeds: [acceptEmbed], components: [] });

  // DM reporter
  const reporter = await interaction.client.users.fetch(reporterId).catch(() => null);
  if (reporter) {
    await reporter.send({
      embeds: [new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle('✅ Scam Report Accepted')
        .setDescription(
          `Your report against <@${scammerId}> has been reviewed and **accepted**.\n\n` +
          `They have been given the Scammer and Not Trusted roles.\n\n` +
          `Thank you for keeping our server safe! 💚`
        )],
    }).catch(() => {});
  }
}

// ─── Step 4b: Staff Deny ─────────────────────────────────────────────────────
async function handleStaffDeny(interaction) {
  const [, scammerId, reporterId] = interaction.customId.split(':');

  const denyEmbed = new EmbedBuilder()
    .setColor(0xED4245)
    .setTitle('❌ Scam Report Denied')
    .setDescription(
      `**Scammer:** <@${scammerId}>\n` +
      `**Reviewed by:** <@${interaction.user.id}>\n` +
      `No action taken.`
    )
    .setTimestamp();

  await interaction.update({ embeds: [denyEmbed], components: [] });

  // DM reporter
  const reporter = await interaction.client.users.fetch(reporterId).catch(() => null);
  if (reporter) {
    await reporter.send({
      embeds: [new EmbedBuilder()
        .setColor(0xED4245)
        .setTitle('❌ Scam Report Denied')
        .setDescription(
          `Your report against <@${scammerId}> was reviewed and **denied** — not enough evidence or determined not a scam.\n\n` +
          `If you have more proof, feel free to open a ticket.`
        )],
    }).catch(() => {});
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
};
