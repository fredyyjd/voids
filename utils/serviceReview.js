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

const createStore = require('./jsonStore');

const { embedCard, embedPayloadFor } = require('./ui');
const REVIEW_LOG_CHANNEL = '1577493609110962276';
const REVIEW_TIMEZONE = 'Australia/Sydney';

// service_reviews.json: { reviews: [{ ts, stars, type, uid }], stickyMessageId }
const reviewStore = createStore('service_reviews.json', { reviews: [], stickyMessageId: null });

const BLUE = 0x3b82f6;
const GREEN = 0x57f287;
const RED = 0xed4245;

const RATING_WORD = { 1: 'Very bad', 2: 'Bad', 3: 'Okay', 4: 'Good', 5: 'Excellent' };
const RATING_COLOR = { 1: 0xed4245, 2: 0xf97316, 3: 0xfacc15, 4: 0x84cc16, 5: 0x57f287 };

// In-flight sessions: userId -> { ticketName, serviceType, stars, step, message }
const pending = new Map();

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const emojiStars = (n) => '⭐'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
const serviceLabel = (t) => (t === 'build' ? '🏗️ Build' : '⛏️ Dig');
const serviceIcon = (t) => (t === 'build' ? '🧱' : '⛏️');
const serviceName = (t) => (t === 'build' ? 'Build' : 'Dig');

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

  const sent = await dm.send({ ...embedCard(embed, { rows: [row] }) }).catch(() => null);
  if (!sent) return;

  pending.set(openerUser.id, { ticketName: ticketChannelName, closedAt: Date.now(), step: 'start', message: sent });
}

// Old / already-used buttons: remove them and say so (never start a second review).
async function expired(interaction) {
  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setDescription('✅ This review was already sent (or has expired). Thanks!');
  await interaction.update({ ...embedPayloadFor(interaction.message, embed) }).catch(() => {});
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

  await interaction.update({ ...embedPayloadFor(interaction.message, embed, { rows: [row] }) });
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

  await interaction.update({ ...embedPayloadFor(interaction.message, embed, { rows: [row] }) });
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
    .setTitle(`${emojiStars(n)}  (${n}/5) · ${RATING_WORD[n]}`)
    .setDescription(text ? `>>> ${text}` : '*No comment left.*')
    .addFields(
      { name: `${serviceIcon(serviceType)} Service`, value: serviceName(serviceType), inline: true },
      { name: '🙍 Customer', value: `<@${uid}>`, inline: true },
      { name: '🎫 Ticket', value: `#${ticketName || 'unknown'}`, inline: true }
    )
    .setTimestamp()
    .setFooter({ text: 'Voids Services · Review' });

  if (user) embed.setThumbnail(user.displayAvatarURL());

  const ch = await client.channels.fetch(REVIEW_LOG_CHANNEL).catch(() => null);
  if (ch?.isTextBased()) {
    await ch.send({ ...embedCard(embed), allowedMentions: { parse: [] } }).catch(() => {});

    // Save it, then move the monthly average to the bottom of the channel.
    recordReview({ stars: n, type: serviceType, uid });
    await refreshSticky(ch).catch((err) => console.error('[reviews] could not refresh the average:', err.message));
  }

  // Turn the DM into a thank-you and remove the buttons so it can't be re-sent.
  if (sess.message) {
    const thanks = new EmbedBuilder()
      .setColor(RATING_COLOR[n])
      .setTitle('Thanks for your review!')
      .setDescription(`## ${stars(n)}\n**${n}/5** — ${RATING_WORD[n]}` + (text ? `\n\n>>> ${text}` : ''))
      .setFooter({ text: 'Voids Services' });
    await sess.message.edit({ ...embedPayloadFor(sess.message, thanks) }).catch(() => {});
  }

  return true;
}

// ─── Monthly average (sticks to the bottom of the review channel) ────────────
const monthKey = (ms) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: REVIEW_TIMEZONE, year: 'numeric', month: '2-digit' }).format(new Date(ms));

const monthLabel = (ms = Date.now()) =>
  new Intl.DateTimeFormat('en-AU', { timeZone: REVIEW_TIMEZONE, month: 'long', year: 'numeric' }).format(new Date(ms));

function recordReview({ stars: n, type, uid }) {
  const reviews = reviewStore.get('reviews') || [];
  reviews.push({ ts: Date.now(), stars: n, type, uid });
  reviewStore.set('reviews', reviews);
}

function statsFor(list) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of list) counts[r.stars] += 1;
  const total = list.length;
  const sum = list.reduce((a, r) => a + r.stars, 0);
  return { counts, total, average: total ? sum / total : 0 };
}

function monthlyStats() {
  const key = monthKey(Date.now());
  return statsFor((reviewStore.get('reviews') || []).filter((r) => monthKey(r.ts) === key));
}

function allTimeStats() {
  return statsFor(reviewStore.get('reviews') || []);
}

function buildSummary() {
  const st = monthlyStats();

  const embed = new EmbedBuilder()
    .setColor(BLUE)
    .setTitle(`⭐ Average rating: ${st.total ? st.average.toFixed(2) : '0.00'} / 5`)
    .setDescription(
      `${emojiStars(st.average)}\n` +
        `Based on **${st.total}** review${st.total === 1 ? '' : 's'} in ${monthLabel()}`
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('reviewstats_more').setLabel('More info').setEmoji('📖').setStyle(ButtonStyle.Secondary)
  );

  return { ...embedCard(embed, { rows: [row] }), allowedMentions: { parse: [] } };
}

function buildBreakdown() {
  const st = monthlyStats();
  const all = allTimeStats();
  const widest = Math.max(1, ...Object.values(st.counts));

  const lines = [5, 4, 3, 2, 1].map((n) => {
    const filled = Math.round((st.counts[n] / widest) * 14);
    return `${n}★ ${'█'.repeat(filled)}${'░'.repeat(14 - filled)} ${st.counts[n]}`;
  });

  const embed = new EmbedBuilder()
    .setColor(BLUE)
    .setTitle('⭐ Rating breakdown')
    .setDescription(
      `${emojiStars(st.average)} **${st.total ? st.average.toFixed(2) : '0.00'} / 5** · ${st.total} review${st.total === 1 ? '' : 's'}\n` +
        `\`\`\`\n${lines.join('\n')}\n\`\`\`\n` +
        `-# ${monthLabel()}` +
        (all.total > st.total ? ` · All time: ${all.average.toFixed(2)} / 5 from ${all.total} reviews` : '')
    );

  return { ...embedCard(embed) };
}

// Deletes the old average message and posts a fresh one at the bottom.
async function refreshSticky(channel) {
  const oldId = reviewStore.get('stickyMessageId');
  if (oldId) {
    const old = await channel.messages.fetch(oldId).catch(() => null);
    if (old) await old.delete().catch(() => {});
  }

  const sent = await channel.send(buildSummary());
  reviewStore.set('stickyMessageId', sent.id);
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
async function dismissReview(interaction) {
  pending.delete(interaction.user.id);
  await interaction.update({ ...embedPayloadFor(interaction.message, new EmbedBuilder().setColor(GREEN).setDescription("No worries! Ticket closed. 💙")) });
}

async function noReview(interaction) {
  pending.delete(interaction.user.id);
  await interaction.update({ ...embedPayloadFor(interaction.message, new EmbedBuilder()
        .setColor(RED)
        .setTitle('Sorry to hear that')
        .setDescription('Open a new ticket or contact staff and we will sort it out.')) });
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
  buildBreakdown,
  refreshSticky,
};
