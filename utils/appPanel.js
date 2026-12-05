const {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');
const path = require('path');
const config = require('../config.json');
const appControl = require('./appControl');

const CLOSED_EMOJI = '🔒';

function hexToInt(hex) {
  if (!hex) return 0x3b82f6;
  return parseInt(String(hex).replace('#', ''), 16);
}

// The application panel. Closed applications show a lock next to them and are
// taken out of the dropdown. Used to post the panel, to rebuild it after
// someone picks something, and to refresh it when an application is closed or opened.
function buildApplicationPanel() {
  const apps = config.applications || [];
  const panel = config.applicationsPanel || {};
  const open = apps.filter((app) => !appControl.isClosed(app.id));

  const container = new ContainerBuilder().setAccentColor(hexToInt(panel.color));

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`# ${panel.title || 'Applications'}`));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [
        '## open positions',
        ...apps.map((app) => {
          const emoji = app.emoji ? `${app.emoji} ` : '';
          if (appControl.isClosed(app.id)) return `${emoji}**${app.label}** ${CLOSED_EMOJI} - Closed`;
          return `${emoji}**${app.label}**${app.description ? ` - ${app.description}` : ''}`;
        }),
      ].join('\n')
    )
  );

  container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small));

  if (panel.requirementsHeading) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(panel.requirementsHeading));
  }

  container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent((panel.requirements || []).map((r) => `- ${r}`).join('\n') || '-')
  );

  container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(['**Note:**', ...(panel.note || [])].join('\n')));

  // Panel image: a normal URL or "attachment://file" from the bot's assets folder.
  const files = [];
  if (panel.image) {
    let imageUrl = panel.image;

    if (imageUrl.startsWith('attachment://')) {
      const fileName = imageUrl.replace('attachment://', '');
      files.push(new AttachmentBuilder(path.join(__dirname, '..', 'assets', fileName), { name: fileName }));
      imageUrl = `attachment://${fileName}`;
    }

    container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small));
    container.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(imageUrl)));
  }

  const menu = new StringSelectMenuBuilder().setCustomId('application_select').setPlaceholder('Select an application…');

  if (open.length) {
    menu.addOptions(
      open.slice(0, 25).map((app) => ({
        label: String(app.label || app.id).slice(0, 100),
        description: String(app.description || 'Apply here').slice(0, 100),
        value: String(app.id),
        emoji: app.emoji || undefined,
      }))
    );
  } else {
    menu
      .setPlaceholder('No applications are open right now')
      .setDisabled(true)
      .addOptions([{ label: 'Closed', value: 'closed', emoji: CLOSED_EMOJI }]);
  }

  container.addActionRowComponents(new ActionRowBuilder().addComponents(menu));

  return { flags: MessageFlags.IsComponentsV2, components: [container], files };
}

// Edits every application panel the bot knows about (after /app close or /app open).
async function refreshPanels(client) {
  let updated = 0;

  for (const panel of appControl.panels()) {
    const channel = await client.channels.fetch(panel.channelId).catch(() => null);
    const message = channel ? await channel.messages.fetch(panel.messageId).catch(() => null) : null;

    if (!message) {
      appControl.removePanel(panel.messageId);
      continue;
    }

    const ok = await message.edit(buildApplicationPanel()).then(() => true).catch(() => false);
    if (ok) updated += 1;
  }

  return updated;
}

module.exports = { buildApplicationPanel, refreshPanels, CLOSED_EMOJI };
