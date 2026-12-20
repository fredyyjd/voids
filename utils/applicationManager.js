const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  EmbedBuilder,
  FileBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} = require('discord.js');
const config = require('../config.json');
const appControl = require('./appControl');

/* =========================================================
   PERSISTENT APPLICATION STATUS
   ("has this user got a pending application for this id")
========================================================= */

const DATA_DIR = process.env.DATA_DIR || '/app/data';
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const APPLIED_FILE = path.join(DATA_DIR, 'applied.json');

function applicationKey(userId, appId) {
  return `${userId}:${appId}`;
}

function loadApplied() {
  if (!fs.existsSync(APPLIED_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(APPLIED_FILE, 'utf8'));
  } catch (err) {
    console.error('Failed to read applied.json:', err);
    return {};
  }
}

function saveApplied(data) {
  try {
    fs.writeFileSync(APPLIED_FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('Failed to save applied.json:', err);
  }
}

function hasApplied(userId, appId) {
  const data = loadApplied();
  return Boolean(data[applicationKey(userId, appId)]);
}

function markApplied(userId, appId) {
  const data = loadApplied();
  data[applicationKey(userId, appId)] = { status: 'pending', createdAt: Date.now() };
  saveApplied(data);

  const appConfig = (config.applications || []).find((app) => app.id === appId);
  appControl.addPending(userId, appId, appConfig ? appConfig.label : 'Application');
}

function clearApplied(userId, appId) {
  const data = loadApplied();
  delete data[applicationKey(userId, appId)];
  saveApplied(data);
}

/*
  Store extra info about where an application's messages live
  (the ticket channel/message and the log channel/message) so
  the accept/deny handler can update BOTH copies later, even
  though it only receives the interaction from one of them.
*/
function updateApplicationRefs(userId, appId, refs) {
  const data = loadApplied();
  const key = applicationKey(userId, appId);
  const existing = data[key] || { status: 'pending', createdAt: Date.now() };
  data[key] = { ...existing, ...refs };
  saveApplied(data);
}

function getApplicationRefs(userId, appId) {
  const data = loadApplied();
  return data[applicationKey(userId, appId)] || null;
}

/* =========================================================
   FIND APPLICATION CONFIG
========================================================= */

function getApplication(appId) {
  return (config.applications || []).find((app) => app.id === appId);
}

/* =========================================================
   APPLICATION EMBED (shown in the review channel + ticket)
========================================================= */

const STATUS_COLORS = {
  pending: 0x3B82F6,
  accepted: 0x57F287,
  denied: 0xED4245,
};

// Discord allows ~6000 characters per message across ALL embeds. With a
// long application that means answers have to be trimmed. Short answers
// keep everything, long answers share what is left.
function allocateAnswerSpace(lengths, budget, cap = 1024) {
  const order = lengths.map((len, i) => [len, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(lengths.length).fill(0);
  let remaining = Math.max(budget, 0);
  let left = order.length;

  for (const [len, i] of order) {
    const share = Math.floor(remaining / Math.max(left, 1));
    const take = Math.min(len, cap, share);
    out[i] = take;
    remaining -= take;
    left -= 1;
  }

  return out;
}

// `member` can be a server member or, for website applications from someone who is
// not in the server, null together with `user`.
function buildApplicationEmbed(member, appConfig, answers, user = null) {
  const person = member?.user || user;
  const displayName = member?.displayName || person.globalName || person.displayName || person.username;

  const createdTimestamp = Math.floor(person.createdTimestamp / 1000);
  const joinedTimestamp = member?.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;

  // Website applications send { question, answer } pairs. Discord ones send plain answers.
  const questions = appConfig.questions || [];
  const list = (answers || []).some((a) => a && typeof a === 'object')
    ? answers.map((a, i) => ({
        question: String(a?.question || questions[i] || `Question ${i + 1}`),
        answer: String(a?.answer || 'No answer'),
      }))
    : questions.map((q, i) => ({ question: String(q), answer: String((answers || [])[i] || 'No answer') }));

  const questionNames = list.slice(0, 20).map((item, i) => {
    let name = `${i + 1}. ${item.question}`;
    if (name.length > 256) name = name.slice(0, 253) + '...';
    return name;
  });

  const answerTexts = list.slice(0, 20).map((item) => item.answer);

  // 6000 total - headers/footer/name fields - the question names themselves.
  const namesLength = questionNames.reduce((sum, n) => sum + n.length, 0);
  const budget = 5600 - 900 - namesLength;
  const space = allocateAnswerSpace(answerTexts.map((a) => a.length), budget);

  const embed = new EmbedBuilder()
    .setTitle(`New Application: ${appConfig.label}`)
    .setColor(STATUS_COLORS.pending)
    .setThumbnail(person.displayAvatarURL())
    .setDescription(
      [
        `**Applicant:** <@${person.id}>`,
        `**Display name:** ${displayName}`,
        `**User ID:** \`${person.id}\``,
        '\u200b',
      ].join('\n')
    )
    .addFields(
      {
        name: 'Account Created',
        value: `<t:${createdTimestamp}:D>\n<t:${createdTimestamp}:R>`,
        inline: true,
      },
      {
        name: 'Joined Server',
        value: joinedTimestamp ? `<t:${joinedTimestamp}:D>\n<t:${joinedTimestamp}:R>` : 'Not in the server',
        inline: true,
      },
      {
        name: 'Status',
        value: 'Pending review',
        inline: true,
      }
    )
    .setFooter({ text: `${appConfig.label} • Waiting for a decision` })
    .setTimestamp();

  answerTexts.forEach((_, index) => {
    let answer = answerTexts[index];
    if (answer.length > space[index]) {
      answer = answer.slice(0, Math.max(space[index] - 1, 1)) + '…';
    }

    embed.addFields({
      name: questionNames[index],
      value: answer || 'No answer',
      inline: false,
    });
  });

  return embed;
}

// Turns an application embed into its accepted / denied version.
// The footer says who decided. The reason (if any) goes in its own field, never the footer.
function applyDecisionToEmbed(originalEmbed, { isAccept, userId, deciderName, deciderIcon, reason }) {
  const embed = EmbedBuilder.from(originalEmbed)
    .setColor(isAccept ? STATUS_COLORS.accepted : STATUS_COLORS.denied)
    .setFooter({
      text: `${isAccept ? 'Accepted' : 'Denied'} by ${deciderName}`,
      iconURL: deciderIcon || undefined,
    });

  const status = `${isAccept ? '✅ Accepted' : '❌ Denied'} by <@${userId}>`;
  const fields = embed.data.fields || [];
  const index = fields.findIndex((f) => f.name.endsWith('Status'));

  if (index >= 0) {
    embed.spliceFields(index, 1, { name: 'Status', value: status, inline: true });
  } else {
    embed.addFields({ name: 'Status', value: status, inline: true });
  }

  if (reason) {
    embed.addFields({
      name: isAccept ? 'Accept Note' : 'Deny Reason',
      value: reason.slice(0, 1024),
      inline: false,
    });
  }

  return embed;
}

const cardText = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3900));
const cardGap = (divider = true) => new SeparatorBuilder().setDivider(divider).setSpacing(SeparatorSpacingSize.Small);

function answerText(value) {
  const raw = value && typeof value === 'object' ? value.answer : value;
  const out = String(raw === undefined || raw === null ? '' : raw).trim();
  return out || 'No answer';
}

function formatFilled(ms) {
  const total = Math.max(1, Math.round(ms / 1000));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function buildApplicationFile(person, appConfig, answers) {
  const questions = appConfig.questions || [];
  const lines = [String(appConfig.label || 'Application'), `Applicant: ${person.username} (${person.id})`, ''];
  questions.forEach((question, index) => {
    lines.push(`${index + 1}. ${question}`, answerText((answers || [])[index]), '');
  });
  return new AttachmentBuilder(Buffer.from(lines.join('\n'), 'utf8'), {
    name: `application_${String(person.id).slice(-4)}.txt`,
  });
}

function buildHistoryRow(userId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`app_history_${userId}`)
      .setLabel('History')
      .setEmoji('📜')
      .setStyle(ButtonStyle.Secondary)
  );
}

function buildReviewPayload({
  member = null,
  user = null,
  appConfig,
  appId,
  answers = [],
  status = 'pending',
  decider = null,
  reason = null,
  filledInMs = null,
  top = null,
}) {
  const person = member?.user || user;
  const displayName = member?.displayName || person.globalName || person.username;
  const created = Math.floor(person.createdTimestamp / 1000);
  const joined = member?.joinedTimestamp ? Math.floor(member.joinedTimestamp / 1000) : null;
  const decided = status !== 'pending';
  const accepted = status === 'accepted';

  const statusLine = !decided
    ? '**Status:** ⏳ Pending review'
    : `**Status:** ${accepted ? '✅ Accepted' : '❌ Denied'} by <@${decider.id}>`;

  const info = [
    `## New Application: ${appConfig.label}`,
    `**Applicant:** <@${person.id}> (${displayName})`,
    `**User ID:** \`${person.id}\``,
    `**Account created:** <t:${created}:R>  ·  **Joined:** ${joined ? `<t:${joined}:R>` : 'not in the server'}`,
    statusLine,
  ];
  if (decided && reason) info.push(`**${accepted ? 'Accept note' : 'Deny reason'}:** ${String(reason).slice(0, 500)}`);
  if (filledInMs) info.push(`-# Filled in in ${formatFilled(filledInMs)}.`);
  const infoText = info.join('\n');

  const questions = (appConfig.questions || []).map(String);
  const list = questions.map((question, index) => ({
    question: question.slice(0, 200),
    answer: answerText((answers || [])[index]),
  }));

  const names = list.map((item, index) => `**${index + 1}. ${item.question}**`);
  const namesLength = names.reduce((sum, name) => sum + name.length + 4, 0);
  const budget = Math.max(600, 3500 - infoText.length - namesLength);
  const space = allocateAnswerSpace(list.map((item) => item.answer.length), budget, 900);

  let truncated = false;
  const parts = list.map((item, index) => {
    let answer = item.answer;
    if (answer.length > space[index]) {
      answer = answer.slice(0, Math.max(space[index] - 1, 1)) + '…';
      truncated = true;
    }
    return `${names[index]}\n${answer}`;
  });

  const color = decided ? (accepted ? STATUS_COLORS.accepted : STATUS_COLORS.denied) : STATUS_COLORS.pending;
  const container = new ContainerBuilder().setAccentColor(color);

  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(cardText(infoText))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(person.displayAvatarURL()))
  );

  if (parts.length) {
    container.addSeparatorComponents(cardGap(true));
    container.addTextDisplayComponents(cardText(parts.join('\n\n')));
  }

  const files = [];
  if (truncated) {
    const file = buildApplicationFile(person, appConfig, answers);
    files.push(file);
    container.addTextDisplayComponents(cardText('-# The full application is in the file below.'));
    container.addFileComponents(new FileBuilder().setURL(`attachment://${file.name}`));
  }

  container.addSeparatorComponents(cardGap(true));
  container.addActionRowComponents(buildDecisionRow(person.id, appId, decided));
  container.addActionRowComponents(buildHistoryRow(person.id));

  const components = top ? [cardText(top), container] : [container];
  const payload = { flags: MessageFlags.IsComponentsV2, components };
  if (files.length) payload.files = files;
  return payload;
}

// The message the applicant gets in their DMs.
function buildDecisionDm({ guildName, label, isAccept, reason, deciderName }) {
  const container = new ContainerBuilder().setAccentColor(isAccept ? STATUS_COLORS.accepted : STATUS_COLORS.denied);

  container.addTextDisplayComponents(
    cardText(
      [
        isAccept ? '## ✅  You got accepted!' : '## ❌  You got denied',
        isAccept
          ? `Your **${label}** application in **${guildName}** was accepted.`
          : `Your **${label}** application in **${guildName}** was denied.`,
      ].join('\n')
    )
  );

  if (reason) {
    container.addSeparatorComponents(cardGap(true));
    container.addTextDisplayComponents(cardText(`**${isAccept ? 'Note' : 'Reason'}**\n${String(reason).slice(0, 1000)}`));
  }

  container.addSeparatorComponents(cardGap(true));
  container.addTextDisplayComponents(cardText(`-# ${isAccept ? 'Accepted' : 'Denied'} by ${deciderName}`));

  if (!isAccept) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('app_reapply_notice')
          .setLabel('Please Reapply in 1 weeks time!')
          .setEmoji('⏳')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      )
    );
  }

  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

/* =========================================================
   APPLICATION REVIEW BUTTONS

   Sent on the application post in the review channel:
   Accept / Accept with reason / Deny / Deny with reason /
   Open ticket with user (staff opens a ticket channel with the
   applicant to discuss it, see createApplicationTicketChannel
   in ticketManager.js).

   NOTE ON CUSTOM IDS: handlers match these with .startsWith(),
   so "app_accept_reason_" / "app_close_reason_" must be checked
   BEFORE the bare "app_accept_" / "app_close_" prefixes, since
   the reason variants also start with the bare prefix.
========================================================= */

function buildDecisionRow(userId, appId, disabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`app_accept_${userId}_${appId}`)
      .setLabel('Accept')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`app_accept_reason_${userId}_${appId}`)
      .setLabel('Accept with reason')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`app_close_${userId}_${appId}`)
      .setLabel('Deny')
      .setEmoji('❌')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`app_close_reason_${userId}_${appId}`)
      .setLabel('Deny with reason')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(`app_open_ticket_${userId}_${appId}`)
      .setLabel('Open ticket with user')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(disabled)
  );
}

module.exports = {
  hasApplied,
  markApplied,
  clearApplied,
  updateApplicationRefs,
  getApplicationRefs,
  getApplication,
  buildApplicationEmbed,
  applyDecisionToEmbed,
  buildDecisionDm,
  buildDecisionRow,
  buildReviewPayload,
  buildHistoryRow,
  buildApplicationFile,
};
