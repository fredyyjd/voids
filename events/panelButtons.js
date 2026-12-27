const {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const config = require('../config.json');
const appControl = require('../utils/appControl');
const { createTicket, getTicketLimitMessage } = require('../utils/ticketManager');
const { hasApplied } = require('../utils/applicationManager');
const { startDmApplication } = require('../utils/dmApplication');
const { TICKET_PREFIX, APP_PREFIX } = require('../utils/panelDesign');

const quiet = (content) => ({ content, flags: MessageFlags.Ephemeral });

function questionsModal(category) {
  const modal = new ModalBuilder()
    .setCustomId(`ticket_questions_modal_${category.id}`)
    .setTitle(String(category.label || 'Ticket').slice(0, 45));

  (category.questions || []).slice(0, 5).forEach((question, i) => {
    const q = typeof question === 'string' ? { label: question } : question;

    const input = new TextInputBuilder()
      .setCustomId(`q_${i}`)
      .setLabel(String(q.label).slice(0, 45))
      .setStyle(q.short ? TextInputStyle.Short : TextInputStyle.Paragraph)
      .setRequired(true)
      .setMaxLength(1000);

    if (q.placeholder) input.setPlaceholder(String(q.placeholder).slice(0, 100));

    modal.addComponents(new ActionRowBuilder().addComponents(input));
  });

  return modal;
}

async function openTicket(interaction) {
  const id = interaction.customId.slice(TICKET_PREFIX.length);
  const category = (config.categories || []).find((c) => String(c.id) === id);

  if (!category) return interaction.reply(quiet('That ticket category could not be found.'));

  const limit = getTicketLimitMessage(interaction.guild, interaction.user.id);
  if (limit) return interaction.reply(quiet(limit));

  if (Array.isArray(category.questions) && category.questions.length) {
    return interaction.showModal(questionsModal(category));
  }

  return createTicket(interaction, category.id);
}

async function openApplication(interaction) {
  const id = interaction.customId.slice(APP_PREFIX.length);
  const app = (config.applications || []).find((a) => String(a.id) === id);

  if (!app) return interaction.reply(quiet('That application no longer exists.'));
  if (appControl.isClosed(app.id)) return interaction.reply(quiet('This application is closed right now.'));

  if (appControl.isBlacklisted(interaction.user.id)) {
    return interaction.reply(quiet("You are blacklisted from applying, so you can't make an application."));
  }

  if (hasApplied(interaction.user.id, app.id)) {
    return interaction.reply(
      quiet('You already have a pending application for this. Please wait for a decision before applying again.')
    );
  }

  const started = await startDmApplication(interaction.guild, interaction.user, app.id, app);

  if (!started) {
    return interaction.reply(
      quiet("I couldn't DM you. Please enable **Direct Messages from server members** and try again.")
    );
  }

  return interaction.reply(quiet('Check your DMs to fill out the application!'));
}

module.exports = {
  name: 'panelButtons',

  register(client) {
    client.on('interactionCreate', (interaction) => {
      if (!interaction.isButton() || !interaction.guild) return;

      const handler = interaction.customId.startsWith(TICKET_PREFIX)
        ? openTicket
        : interaction.customId.startsWith(APP_PREFIX)
          ? openApplication
          : null;

      if (!handler) return;

      handler(interaction).catch((err) => {
        console.error('[panel buttons] error:', err);
        const reply = quiet('Something went wrong. Please try again.');
        if (interaction.deferred || interaction.replied) interaction.followUp(reply).catch(() => {});
        else interaction.reply(reply).catch(() => {});
      });
    });
  },
};
