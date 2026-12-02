// serviceReview.js — post-close review DM flow for building_service / digging_service
//
// Step 1 (from performClose): DM opener "was it completed?" Yes / No / Didn't Order
// Step 2 (Yes): pick Build or Dig
// Step 3: pick 1-5 stars  
// Step 4: comment modal (optional)
// Step 5: post review embed to REVIEW_LOG_CHANNEL

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const REVIEW_LOG_CHANNEL = '1577493609110962276';

// In-flight sessions: userId -> { ticketName, serviceType, stars, closedAt }
const pending = new Map();

// ─── Step 1: DM after ticket closes ──────────────────────────────────────────
async function sendReviewRequest(client, openerUser, ticketChannelName) {
  const dm = await openerUser.createDM().catch(() => null);
  if (!dm) return;

  pending.set(openerUser.id, { ticketName: ticketChannelName, closedAt: Date.now() });

  const embed = new EmbedBuilder()
    .setColor(0x3B82F6)
    .setTitle('Was your service completed?')
    .setDescription(
      `Your ticket **#${ticketChannelName}** was just closed.\n\n` +
      `Please let us know how it went!`
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`srev_done:${openerUser.id}`)
      .setLabel('✅ Yes — completed')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`srev_no:${openerUser.id}`)
      .setLabel('❌ No — not finished')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`srev_didntorder:${openerUser.id}`)
      .setLabel('🚫 Didn\'t Order')
      .setStyle(ButtonStyle.Secondary)
  );

  await dm.send({ embeds: [embed], components: [row] }).catch(() => {});
}

// ─── Step 2: Type picker ──────────────────────────────────────────────────────
async function sendTypePicker(interaction) {
  const uid  = interaction.user.id;
  const sess = pending.get(uid) || {};
  pending.set(uid, { ...sess, step: 'type' });

  const embed = new EmbedBuilder()
    .setColor(0x3B82F6)
    .setTitle('What service did you order?');

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`srev_type:${uid}:build`)
      .setLabel('🏗️ Build')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`srev_type:${uid}:dig`)
      .setLabel('⛏️ Dig')
      .setStyle(ButtonStyle.Primary)
  );

  await interaction.update({ embeds: [embed], components: [row] });
}

// ─── Step 3: Star picker ──────────────────────────────────────────────────────
async function sendStarPicker(interaction, uid, serviceType) {
  const sess = pending.get(uid) || {};
  pending.set(uid, { ...sess, serviceType, step: 'stars' });

  const label = serviceType === 'build' ? 'Build' : 'Dig';

  const embed = new EmbedBuilder()
    .setColor(0x3B82F6)
    .setTitle(`Rate your ${label} service`)
    .setDescription(
      '⭐ 1 — Very bad\n' +
      '⭐⭐ 2 — Bad\n' +
      '⭐⭐⭐ 3 — Okay\n' +
      '⭐⭐⭐⭐ 4 — Good\n' +
      '⭐⭐⭐⭐⭐ 5 — Excellent\n\n' +
      '-# Select your rating below:'
    );

  const row = new ActionRowBuilder();
  for (let i = 1; i <= 5; i++) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`srev_stars:${uid}:${i}`)
        .setLabel('⭐'.repeat(i))
        .setStyle(ButtonStyle.Secondary)
    );
  }

  await interaction.update({ embeds: [embed], components: [row] });
}

// ─── Step 4: Comment modal ────────────────────────────────────────────────────
async function showCommentModal(interaction, uid, stars) {
  const sess = pending.get(uid) || {};
  pending.set(uid, { ...sess, stars, step: 'comment' });

  const modal = new ModalBuilder()
    .setCustomId(`srev_comment:${uid}`)
    .setTitle('Leave a comment (optional)');

  modal.addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId('srev_comment_input')
        .setLabel('Your experience')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('e.g. Fast, great quality, would recommend!')
        .setRequired(false)
        .setMaxLength(500)
    )
  );

  await interaction.showModal(modal);
}

// ─── Step 5: Post review ─────────────────────────────────────────────────────
async function postReview(client, uid, comment) {
  const sess = pending.get(uid);
  if (!sess) return;
  pending.delete(uid);

  const { serviceType, stars, ticketName } = sess;
  const n         = Math.max(1, Math.min(5, stars || 5));
  const starFull  = '⭐'.repeat(n);
  const starEmpty = '☆'.repeat(5 - n);
  const starStr   = `${starFull}${starEmpty}`;
  const label     = serviceType === 'build' ? '🏗️ Build' : '⛏️ Dig';

  const embed = new EmbedBuilder()
    .setColor(0xFFD700)
    .setTitle(`${starStr} ${label} Review`)
    .addFields(
      { name: 'Service',  value: label,                                    inline: true },
      { name: 'Rating',   value: `${starStr}  **${n}/5**`,                 inline: true },
      { name: 'Ticket',   value: `#${ticketName}`,                          inline: true },
      { name: 'Customer', value: `<@${uid}>`,                               inline: true },
      { name: 'Comment',  value: comment?.trim() || '*No comment left.*' }
    )
    .setTimestamp()
    .setFooter({ text: 'Service Review' });

  const ch = await client.channels.fetch(REVIEW_LOG_CHANNEL).catch(() => null);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed] }).catch(() => {});
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
async function dismissReview(interaction) {
  pending.delete(interaction.user.id);
  await interaction.update({
    embeds: [new EmbedBuilder().setColor(0x57f287).setDescription("No worries! Ticket closed.")],
    components: [],
  });
}

async function noReview(interaction) {
  pending.delete(interaction.user.id);
  await interaction.update({
    embeds: [new EmbedBuilder().setColor(0xED4245).setTitle('Sorry to hear that').setDescription('Open a new ticket or contact staff.')],
    components: [],
  });
}

module.exports = {
  sendReviewRequest,
  sendTypePicker,
  sendStarPicker,
  showCommentModal,
  postReview,
  dismissReview,
  noReview,
  pending,
};
