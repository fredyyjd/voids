const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  ModalBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');

const { markApplied, clearApplied } = require('./applicationManager');
const { submitApplication } = require('./ticketManager');
const appControl = require('./appControl');

const IDLE_MS = 30 * 60 * 1000;
const START_MS = 10 * 60 * 1000;
const DEFAULT_MIN_CHARS = 10;
const DEFAULT_MIN_WORDS = 2;
const DEFAULT_MAX_CHARS = 2000;

const sessions = new Map();
const pending = new Map();

const keyFor = (userId, appId) => `${userId}:${appId}`;
const idFor = (action, appId) => `dmq:${action}:${appId}`.slice(0, 100);

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3900));
const gap = (divider = true) => new SeparatorBuilder().setDivider(divider).setSpacing(SeparatorSpacingSize.Small);
const wrap = (container) => ({ flags: MessageFlags.IsComponentsV2, components: [container] });

function accent(appConfig) {
  const value = parseInt(String(appConfig?.color || '#3B82F6').replace('#', ''), 16);
  return Number.isFinite(value) ? value : 0x3b82f6;
}

function titleOf(appConfig) {
  return `${appConfig.emoji ? appConfig.emoji + ' ' : ''}${appConfig.label}`;
}

function progressBar(done, total, size = 12) {
  const filled = total ? Math.round((done / total) * size) : 0;
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

function rulesOf(appConfig) {
  const minChars = Math.max(1, Number(appConfig.minChars) || DEFAULT_MIN_CHARS);
  const maxChars = Math.min(4000, Math.max(minChars + 1, Number(appConfig.maxChars) || DEFAULT_MAX_CHARS));
  const minWords = Math.max(1, Number(appConfig.minWords) || DEFAULT_MIN_WORDS);
  return { minChars, maxChars, minWords };
}

function checkAnswer(raw, rules) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  const words = clean.split(' ').filter(Boolean);
  const letters = clean.match(/\p{L}/gu) || [];

  if (clean.length < rules.minChars) {
    return `That answer is too short. Write at least **${rules.minChars} characters**.`;
  }

  if (words.length < rules.minWords) {
    return `One word is not enough. Answer with a proper sentence of at least **${rules.minWords} words**.`;
  }

  const distinctLetters = new Set(letters.map((letter) => letter.toLowerCase()));
  const distinctWords = new Set(words.map((word) => word.toLowerCase()));

  if (letters.length < 4 || distinctLetters.size < 4 || distinctWords.size < 2) {
    return "That doesn't look like a real answer. Write it out properly, skipped questions get denied.";
  }

  return null;
}

function answeredCount(session) {
  return session.answers.filter(Boolean).length;
}

function noticeView(appConfig, title, body, color) {
  const container = new ContainerBuilder().setAccentColor(color == null ? accent(appConfig || {}) : color);
  container.addTextDisplayComponents(text([title, body].filter(Boolean).join('\n')));
  return wrap(container);
}

function startView(guildName, appConfig, total) {
  const minutes = Math.max(2, Math.round(total * 0.75));
  const rules = rulesOf(appConfig);
  const container = new ContainerBuilder().setAccentColor(accent(appConfig));

  container.addTextDisplayComponents(
    text(
      [
        `-# ${guildName}`,
        `## ${titleOf(appConfig)}`,
        appConfig.description ? `*${appConfig.description}*` : null,
      ]
        .filter(Boolean)
        .join('\n')
    )
  );

  container.addSeparatorComponents(gap(true));
  container.addTextDisplayComponents(
    text(
      [
        `You will get **${total} questions**, about ${minutes} minutes.`,
        '',
        `• Every question is required and needs a real answer, at least ${rules.minWords} words`,
        '• One word, a single letter or random keys will not be accepted',
        '• You can go back and change any answer before you send it',
        '• Your progress is kept while you are active, 30 minutes of nothing cancels it',
      ].join('\n')
    )
  );

  container.addSeparatorComponents(gap(false));
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`dmapp_start_${appConfig.id}`).setLabel('Start application').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`dmapp_cancel_${appConfig.id}`).setLabel('Cancel').setStyle(ButtonStyle.Danger)
    )
  );

  return wrap(container);
}

function questionView(session) {
  const { appConfig, questions, answers, index } = session;
  const total = questions.length;
  const rules = rulesOf(appConfig);
  const answer = answers[index];
  const left = total - answeredCount(session);

  const container = new ContainerBuilder().setAccentColor(accent(appConfig));

  container.addTextDisplayComponents(
    text(
      [
        `-# ${titleOf(appConfig)}`,
        `### Question ${index + 1} of ${total}`,
        `${progressBar(answeredCount(session), total)}  ${answeredCount(session)}/${total} answered`,
      ].join('\n')
    )
  );

  container.addSeparatorComponents(gap(false));
  container.addTextDisplayComponents(text(`## ${String(questions[index]).slice(0, 450)}`));
  container.addTextDisplayComponents(
    text(`-# Required · at least ${rules.minWords} words, ${rules.minChars} to ${rules.maxChars} characters.`)
  );

  container.addSeparatorComponents(gap(true));
  container.addTextDisplayComponents(text(`**Your answer**\n${answer ? answer.slice(0, 2000) : '*Not answered yet.*'}`));

  if (session.notice) container.addTextDisplayComponents(text(`⚠️ ${session.notice}`));

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(idFor('prev', appConfig.id)).setLabel('Previous').setStyle(ButtonStyle.Secondary).setDisabled(index === 0),
      new ButtonBuilder().setCustomId(idFor('answer', appConfig.id)).setLabel(answer ? 'Edit answer' : 'Answer').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(idFor('next', appConfig.id)).setLabel('Next').setStyle(ButtonStyle.Secondary).setDisabled(index >= total - 1)
    )
  );

  container.addSeparatorComponents(gap(true));
  container.addTextDisplayComponents(
    text(
      left
        ? `-# ${left} required question${left === 1 ? '' : 's'} left before you can send.`
        : '-# Every question is answered. You can send your application.'
    )
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(idFor('check', appConfig.id)).setLabel('Check my answers').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(idFor('send', appConfig.id)).setLabel('Send').setStyle(ButtonStyle.Success).setDisabled(left > 0),
      new ButtonBuilder().setCustomId(idFor('cancel', appConfig.id)).setLabel('Cancel').setStyle(ButtonStyle.Danger)
    )
  );

  return wrap(container);
}

function checkView(session) {
  const { appConfig, questions, answers } = session;
  const total = questions.length;
  const left = total - answeredCount(session);
  const names = questions.map((question, i) => `**${i + 1}. ${String(question).slice(0, 150)}**`);
  const namesLength = names.reduce((sum, name) => sum + name.length + 6, 0);
  const share = Math.max(80, Math.floor((3000 - namesLength) / Math.max(total, 1)));

  const lines = names.map((name, i) => {
    const answer = answers[i];
    if (!answer) return `${name}\n*Not answered yet.*`;
    return `${name}\n${answer.length > share ? answer.slice(0, share - 1) + '…' : answer}`;
  });

  const container = new ContainerBuilder().setAccentColor(accent(appConfig));
  container.addTextDisplayComponents(text([`-# ${titleOf(appConfig)}`, '## Check your answers'].join('\n')));
  container.addSeparatorComponents(gap(true));
  container.addTextDisplayComponents(text(lines.join('\n\n')));

  if (session.notice) container.addTextDisplayComponents(text(`⚠️ ${session.notice}`));

  container.addSeparatorComponents(gap(true));
  container.addTextDisplayComponents(
    text(
      left
        ? `-# ${left} required question${left === 1 ? '' : 's'} left before you can send.`
        : '-# Pick a question below to change its answer, or send it.'
    )
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(idFor('jump', appConfig.id))
        .setPlaceholder('Jump to a question to edit it')
        .addOptions(
          questions.slice(0, 25).map((question, i) => ({
            label: `${i + 1}. ${String(question)}`.slice(0, 100),
            value: String(i),
            emoji: answers[i] ? '✅' : '⬜',
          }))
        )
    )
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(idFor('back', appConfig.id)).setLabel('Back').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(idFor('send', appConfig.id)).setLabel('Send').setStyle(ButtonStyle.Success).setDisabled(left > 0),
      new ButtonBuilder().setCustomId(idFor('cancel', appConfig.id)).setLabel('Cancel').setStyle(ButtonStyle.Danger)
    )
  );

  return wrap(container);
}

const viewOf = (session) => (session.mode === 'check' ? checkView(session) : questionView(session));

function touch(session) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => expire(session), IDLE_MS);
  session.timer.unref?.();
}

function drop(session) {
  clearTimeout(session.timer);
  sessions.delete(session.key);
}

async function expire(session) {
  if (sessions.get(session.key) !== session) return;
  drop(session);
  await session.message
    ?.edit(
      noticeView(
        session.appConfig,
        '## ⏳ Application timed out',
        'You were away for too long, so this application was cancelled. Start it again from the panel any time.',
        0x2b2d31
      )
    )
    .catch(() => {});
}

async function startDmApplication(guild, user, appId, appConfig) {
  const key = keyFor(user.id, appId);
  const waiting = pending.get(key);

  if (sessions.has(key) || (waiting && Date.now() - waiting.at < START_MS)) return true;

  try {
    const dm = await user.createDM();
    if (!dm) return false;

    const questions = Array.isArray(appConfig.questions) ? appConfig.questions : [];

    if (!questions.length) {
      console.error(`[APPLICATION] ${appId} has no questions.`);
      return false;
    }

    const sent = await dm.send(startView(guild.name, { ...appConfig, id: appId }, questions.length));
    if (!sent) return false;

    pending.set(key, { guild, appConfig: { ...appConfig, id: appId }, at: Date.now() });
    return true;
  } catch (err) {
    console.error('[APPLICATION] Failed to start DM application:', err);
    return false;
  }
}

async function handleDmApplicationStart(interaction, appId) {
  const key = keyFor(interaction.user.id, appId);
  const waiting = pending.get(key);
  pending.delete(key);

  const existing = sessions.get(key);
  if (existing) {
    existing.message = interaction.message;
    touch(existing);
    return interaction.update(viewOf(existing)).catch(() => {});
  }

  if (!waiting) {
    return interaction
      .update(
        noticeView(null, '## ⏳ Expired', 'This confirmation has expired. Please start the application again from the panel.', 0x2b2d31)
      )
      .catch(() => {});
  }

  const session = {
    key,
    guild: waiting.guild,
    appConfig: waiting.appConfig,
    questions: waiting.appConfig.questions.map(String),
    answers: [],
    drafts: {},
    index: 0,
    mode: 'question',
    notice: null,
    sending: false,
    startedAt: Date.now(),
    message: interaction.message,
    timer: null,
  };

  sessions.set(key, session);
  touch(session);

  await interaction.update(viewOf(session)).catch((err) => {
    console.error('[APPLICATION] could not show the first question:', err.message);
    drop(session);
  });
}

async function handleDmApplicationCancel(interaction, appId) {
  const key = keyFor(interaction.user.id, appId);
  pending.delete(key);

  await interaction
    .update(noticeView(null, '## Application cancelled', 'You can start again from the panel any time.', 0x2b2d31))
    .catch(() => {});
}

function nextOpen(session, from) {
  for (let step = 1; step <= session.questions.length; step += 1) {
    const i = (from + step) % session.questions.length;
    if (!session.answers[i]) return i;
  }
  return from;
}

async function openAnswerModal(interaction, session) {
  const rules = rulesOf(session.appConfig);
  const total = session.questions.length;
  const draft = session.drafts[session.index];
  const current = draft !== undefined ? draft : session.answers[session.index] || '';

  const input = new TextInputBuilder()
    .setCustomId('answer')
    .setLabel(`Your answer (${session.index + 1} of ${total})`.slice(0, 45))
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder(String(session.questions[session.index]).slice(0, 100))
    .setRequired(true)
    .setMinLength(Math.min(rules.minChars, 4000))
    .setMaxLength(rules.maxChars);

  if (current) input.setValue(String(current).slice(0, rules.maxChars));

  const modal = new ModalBuilder()
    .setCustomId(idFor('modal', session.appConfig.id))
    .setTitle(String(session.appConfig.label).slice(0, 45))
    .addComponents(new ActionRowBuilder().addComponents(input));

  await interaction.showModal(modal);
}

async function sendApplication(interaction, session) {
  if (session.sending) return interaction.deferUpdate().catch(() => {});
  session.sending = true;
  clearTimeout(session.timer);

  await interaction
    .update(noticeView(session.appConfig, '## ⏳ Sending your application', 'One moment...'))
    .catch(() => {});

  const { guild, appConfig, answers } = session;
  const appId = appConfig.id;
  const user = interaction.user;

  const fail = async (message) => {
    session.sending = false;
    session.mode = 'question';
    session.notice = message;
    touch(session);
    await interaction.editReply(viewOf(session)).catch(() => {});
  };

  const member = await guild.members.fetch(user.id).catch(() => null);
  if (!member) return fail("I couldn't find you in the server, so I can't send this. Join back and try again.");

  markApplied(user.id, appId);

  let posted = null;
  try {
    posted = await submitApplication(guild, member, appId, appConfig, answers, {
      filledInMs: Date.now() - session.startedAt,
    });
  } catch (err) {
    console.error('[APPLICATION] submitApplication threw an error:', err);
  }

  if (!posted) {
    clearApplied(user.id, appId);
    appControl.removePending(user.id, appId);
    return fail("I couldn't submit your application. Press Send to try again or contact staff.");
  }

  drop(session);

  await interaction
    .editReply(
      noticeView(
        appConfig,
        '## ✅ Application submitted',
        [
          `Your **${appConfig.label}** application is in. Staff will review it soon and you will get a DM with the result.`,
          '',
          "-# Please don't ask about it, that lowers your chances.",
        ].join('\n'),
        0x57f287
      )
    )
    .catch(() => {});
}

async function handleDmApplicationInteraction(interaction) {
  const [, action, ...rest] = interaction.customId.split(':');
  const appId = rest.join(':');
  const key = keyFor(interaction.user.id, appId);
  const session = sessions.get(key);

  if (!session) {
    return interaction
      .update(
        noticeView(
          null,
          '## ⏳ Application expired',
          'This application is no longer active. Start it again from the panel.',
          0x2b2d31
        )
      )
      .catch(() => {});
  }

  session.message = interaction.message || session.message;
  touch(session);

  if (action === 'prev' || action === 'next') {
    const step = action === 'next' ? 1 : -1;
    session.index = Math.min(Math.max(session.index + step, 0), session.questions.length - 1);
    session.notice = null;
    return interaction.update(viewOf(session));
  }

  if (action === 'answer') return openAnswerModal(interaction, session);

  if (action === 'modal') {
    const value = interaction.fields.getTextInputValue('answer').trim();
    const problem = checkAnswer(value, rulesOf(session.appConfig));

    if (problem) {
      session.drafts[session.index] = value;
      session.notice = problem;
      return interaction.update(viewOf(session));
    }

    session.answers[session.index] = value;
    delete session.drafts[session.index];
    session.notice = null;
    session.mode = 'question';
    session.index = nextOpen(session, session.index);
    return interaction.update(viewOf(session));
  }

  if (action === 'check') {
    session.mode = 'check';
    session.notice = null;
    return interaction.update(viewOf(session));
  }

  if (action === 'back') {
    session.mode = 'question';
    session.notice = null;
    return interaction.update(viewOf(session));
  }

  if (action === 'jump') {
    const target = Number(interaction.values?.[0]);
    if (Number.isInteger(target) && target >= 0 && target < session.questions.length) session.index = target;
    session.mode = 'question';
    session.notice = null;
    return interaction.update(viewOf(session));
  }

  if (action === 'send') {
    if (answeredCount(session) < session.questions.length) {
      session.notice = 'Answer every question first.';
      return interaction.update(viewOf(session));
    }
    return sendApplication(interaction, session);
  }

  if (action === 'cancel') {
    drop(session);
    return interaction.update(
      noticeView(session.appConfig, '## Application cancelled', 'Nothing was sent. You can start again from the panel any time.', 0x2b2d31)
    );
  }
}

module.exports = {
  startDmApplication,
  handleDmApplicationStart,
  handleDmApplicationCancel,
  handleDmApplicationInteraction,
};
