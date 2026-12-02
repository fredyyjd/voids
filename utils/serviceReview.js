// serviceReview.js — post-close review DM flow for building_service / digging_service
//
// Step 1 (from performClose): DM opener "was it completed?" Yes / No / Didn't Order
// Step 2 (Yes): pick Build or Dig
// Step 3: pick 1-5 stars
// Step 4: comment modal (optional)
// Step 5: post review embed to REVIEW_LOG_CHANNEL, DM turns into a thank-you
//
// A review can only be sent ONCE per DM — after it is sent (or dismissed) the
// buttons are removed, and old buttons just say "already submitted".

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

const BLUE = 0x3b82f6;
const GREEN = 0x57f287;
const RED = 0xed4245;

const RATING_WORD = { 1: 'Very bad', 2: 'Bad', 3: 'Okay', 4: 'Good', 5: 'Excellent' };
const RATING_COLOR = { 1: 0xed4245, 2: 0xf97316, 3: 0xfacc15, 4: 0x84cc16, 5: 0x57f287 };

// In-flight sessions: userId -> { ticketName, serviceType, stars, step, message }
const pending = new Map();

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const serviceLabel = (t) => (t === 'build' ? '🏗️ Build' : '⛏️ Dig');

// ─── Step 1: DM after ticket closes ──────────────────────────────────────────
async function sendReviewRequest(client, openerUser, ticketChannelName) {
  const dm = await openerUser.createDM().catch(() => null);
  if (!dm) return;

  const embed = new EmbedBuilder()
    .setColor(BLUE)
    .setTitle('How did we do?')
    .setDescription(
      `Your ticket **#${ticketChannelName}** was just closed.\n` +
      `Was your service completed?\n\n` +
      `-# Takes 10 seconds and helps us a lot.`
    )
    .setFooter({ text: 'Voids Services' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`srev_done:${openerUser.id}`)
      .setLabel('Yes, completed')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`srev_no:${openerUser.id}`)
      .setLabel('Not finished')
      .setEmoji('❌')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`srev_didntorder:${openerUser.id}`)
      .setLabel("Didn't order")
      .setEmoji('🚫')
      .setStyle(ButtonStyle.Secondary)
  );

  const sent = await dm.send({ embeds: [embed], components: [row] }).catch(() => null);
  if (!sent) return;

  pending.set(openerUser.id, { ticketName: ticketChannelName, closedAt: Date.now(), step: 'start', message: sent });
}

// Old / already-used buttons: remove them and say so (never start a second review).
async function expired(interaction) {
  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setDescription('✅ This review was already sent (or has expired). Thanks!');
  await interaction.update({ embeds: [embed], components: [] }).catch(() => {});
  return null;
}

async function getSession(interaction, uid) {
  if (interaction.user.id !== uid) {
    await interaction.reply({ content: 'This is not your review.', flags: 64 }).catch(() => {});
    return null;
  }
  const sess = pending.get(uid);
  if (!sess) return expired(interaction);
  return sess;
}

// ─── Step 2: Type picker ──────────────────────────────────────────────────────
async function sendTypePicker(interaction) {
  const uid = interaction.user.id;
  const sess = await getSession(interaction, uid);
  if (!sess) return;
  pending.set(uid, { ...sess, step: 'type', message: interaction.message });

  const embed = new EmbedBuilder()
    .setColor(BLUE)
    .setTitle('What did you order?')
    .setDescription('Pick the service you want to rate.\n\n-# Step 1 of 2')
    .setFooter({ text: 'Voids Services' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`srev_type:${uid}:build`).setLabel('Build').setEmoji('🏗️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`srev_type:${uid}:dig`).setLabel('Dig').setEmoji('⛏️').setStyle(ButtonStyle.Primary)
  );

  await interaction.update({ embeds: [embed], components: [row] });
}

// ─── Step 3: Star picker ──────────────────────────────────────────────────────
async function sendStarPicker(interaction, uid, serviceType) {
  const sess = await getSession(interaction, uid);
  if (!sess) return;
  pending.set(uid, { ...sess, serviceType, step: 'stars', message: interaction.message });

  const embed = new EmbedBuilder()
    .setColor(BLUE)
    .setTitle(`Rate your ${serviceType === 'build' ? 'Build' : 'Dig'} service`)
    .setDescription(
      '`1` ★☆☆☆☆  Very bad\n' +
      '`2` ★★☆☆☆  Bad\n' +
      '`3` ★★★☆☆  Okay\n' +
      '`4` ★★★★☆  Good\n' +
      '`5` ★★★★★  Excellent\n\n' +
      '-# Step 2 of 2 — tap a rating below'
    )
    .setFooter({ text: 'Voids Services' });

  const styles = { 1: ButtonStyle.Danger, 2: ButtonStyle.Danger, 3: ButtonStyle.Secondary, 4: ButtonStyle.Success, 5: ButtonStyle.Success };
  const row = new ActionRowBuilder();
  for (let i = 1; i <= 5; i++) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`srev_stars:${uid}:${i}`)
        .setLabel(String(i))
        .setEmoji('⭐')
        .setStyle(styles[i])
    );
  }

  await interaction.update({ embeds: [embed], components: [row] });
}

// ─── Step 4: Comment modal ────────────────────────────────────────────────────
async function showCommentModal(interaction, uid, starCount) {
  const sess = await getSession(interaction, uid);
  if (!sess) return;
  if (!sess.serviceType) return expired(interaction);

  const n = Math.max(1, Math.min(5, Number(starCount) || 5));
  pending.set(uid, { ...sess, stars: n, step: 'comment', message: interaction.message });

  const modal = new ModalBuilder()
    .setCustomId(`srev_comment:${uid}`)
    .setTitle(`${n}/5 — Leave a comment (optional)`);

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

// ─── Step 5: Post review (returns true if sent, false if already sent) ───────
async function postReview(client, uid, comment) {
  const sess = pending.get(uid);
  if (!sess || !sess.serviceType || !sess.stars) return false;
  pending.delete(uid); // delete first so it can never be posted twice

  const { serviceType, ticketName } = sess;
  const n = Math.max(1, Math.min(5, sess.stars));
  const label = serviceLabel(serviceType);
  const text = comment?.trim();

  const user = await client.users.fetch(uid).catch(() => null);

  const embed = new EmbedBuilder()
    .setColor(RATING_COLOR[n])
    .setAuthor({
      name: user ? `${user.displayName || user.username} left a review` : 'New review',
      iconURL: user?.displayAvatarURL?.() || undefined,
    })
    .setTitle(`${label} Review`)
    .setDescription(
      `## ${stars(n)}\n` +
      `**${n}/5** — ${RATING_WORD[n]}\n\n` +
      (text ? `>>> ${text}` : '*No comment left.*')
    )
    .addFields(
      { name: 'Customer', value: `<@${uid}>`, inline: true },
      { name: 'Service', value: label, inline: true },
      { name: 'Ticket', value: `#${ticketName || 'unknown'}`, inline: true }
    )
    .setTimestamp()
    .setFooter({ text: 'Voids Services • Review' });

  const ch = await client.channels.fetch(REVIEW_LOG_CHANNEL).catch(() => null);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});

  // Turn the DM into a thank-you and remove the buttons so it can't be re-sent.
  if (sess.message) {
    const thanks = new EmbedBuilder()
      .setColor(RATING_COLOR[n])
      .setTitle('Thanks for your review!')
      .setDescription(`## ${stars(n)}\n**${n}/5** — ${RATING_WORD[n]}` + (text ? `\n\n>>> ${text}` : ''))
      .setFooter({ text: 'Voids Services' });
    await sess.message.edit({ embeds: [thanks], components: [] }).catch(() => {});
  }

  return true;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
async function dismissReview(interaction) {
  pending.delete(interaction.user.id);
  await interaction.update({
    embeds: [new EmbedBuilder().setColor(GREEN).setDescription("No worries! Ticket closed. 💙")],
    components: [],
  });
}

async function noReview(interaction) {
  pending.delete(interaction.user.id);
  await interaction.update({
    embeds: [
      new EmbedBuilder()
        .setColor(RED)
        .setTitle('Sorry to hear that')
        .setDescription('Open a new ticket or contact staff and we will sort it out.'),
    ],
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
