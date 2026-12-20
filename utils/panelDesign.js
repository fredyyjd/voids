const {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../config.json');
const appControl = require('./appControl');

const BLUE = 0x3b82f6;
const BANNER = 'voidscove-banner.png';
const TICKET_PREFIX = 'tp:';
const APP_PREFIX = 'ap:';

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3900));
const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

const initials = (label) =>
  String(label || '')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase())
    .join('')
    .slice(0, 3);

const shortOf = (item) => item.short || initials(item.label || item.id) || '#';

function bannerParts() {
  const file = path.join(__dirname, '..', 'assets', BANNER);
  if (!fs.existsSync(file)) return { gallery: null, files: [] };

  return {
    gallery: new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BANNER}`)),
    files: [new AttachmentBuilder(file, { name: BANNER })],
  };
}

function row(item, body, button) {
  return new SectionBuilder().addTextDisplayComponents(text(body)).setButtonAccessory(button);
}

function buildTicketPanel() {
  const panel = config.panel || {};
  const categories = (config.categories || []).slice(0, 10);
  const { gallery, files } = bannerParts();

  const container = new ContainerBuilder().setAccentColor(BLUE);

  if (gallery) container.addMediaGalleryComponents(gallery);

  container.addTextDisplayComponents(text('## How can we help?'));
  container.addSeparatorComponents(divider());

  categories.forEach((cat) => {
    const title = `${cat.emoji ? `${cat.emoji} ` : ''}**${cat.label || cat.id}**`;
    const body = cat.description ? `${title}\n${cat.description}` : title;

    container.addSectionComponents(
      row(
        cat,
        body,
        new ButtonBuilder()
          .setCustomId(`${TICKET_PREFIX}${cat.id}`)
          .setLabel(`${shortOf(cat)}. Open`.slice(0, 80))
          .setStyle(ButtonStyle.Primary)
      )
    );
  });

  container.addSeparatorComponents(divider());

  const lines = [];
  if (panel.footer) lines.push(panel.footer);
  lines.push('Buying or selling spawners? Head to <#1526932906486927441>.');
  container.addTextDisplayComponents(text(lines.map((l) => `-# ${l}`).join('\n')));

  return { flags: MessageFlags.IsComponentsV2, components: [container], files };
}

function buildApplicationPanel() {
  const apps = (config.applications || []).slice(0, 10);
  const panel = config.applicationsPanel || {};
  const { gallery, files } = bannerParts();

  const container = new ContainerBuilder().setAccentColor(BLUE);

  if (gallery) container.addMediaGalleryComponents(gallery);

  container.addTextDisplayComponents(text('## Applications'));
  container.addSeparatorComponents(divider());

  apps.forEach((app) => {
    const closed = appControl.isClosed(app.id);
    const title = `${app.emoji ? `${app.emoji} ` : ''}**${app.label || app.id}**`;
    const body = `${title}\n${closed ? 'Closed until further notice' : app.description || 'Apply here'}`;

    const button = closed
      ? new ButtonBuilder().setCustomId(`${APP_PREFIX}${app.id}`).setLabel('Closed').setStyle(ButtonStyle.Secondary).setDisabled(true)
      : new ButtonBuilder()
          .setCustomId(`${APP_PREFIX}${app.id}`)
          .setLabel(`${shortOf(app)}. Apply`.slice(0, 80))
          .setStyle(ButtonStyle.Primary);

    container.addSectionComponents(row(app, body, button));
  });

  const requirements = (panel.requirements || []).map((r) => `-# • ${r}`);
  const notes = (panel.note || []).map((n) => `-# ${n}`);

  if (requirements.length || notes.length) {
    container.addSeparatorComponents(divider());
    const parts = [];
    if (requirements.length) parts.push(['**Requirements**', ...requirements].join('\n'));
    if (notes.length) parts.push(notes.join('\n'));
    container.addTextDisplayComponents(text(parts.join('\n\n')));
  }

  return { flags: MessageFlags.IsComponentsV2, components: [container], files };
}

module.exports = { TICKET_PREFIX, APP_PREFIX, buildTicketPanel, buildApplicationPanel };
