const appControl = require('./appControl');
const { buildApplicationPanel } = require('./panelDesign');

const CLOSED_EMOJI = '🔒';

async function refreshPanels(client) {
  let updated = 0;

  for (const panel of appControl.panels()) {
    const channel = await client.channels.fetch(panel.channelId).catch(() => null);
    const message = channel ? await channel.messages.fetch(panel.messageId).catch(() => null) : null;

    if (!message) {
      appControl.removePanel(panel.messageId);
      continue;
    }

    const ok = await message
      .edit({ ...buildApplicationPanel(), attachments: [] })
      .then(() => true)
      .catch((err) => {
        console.error('[app panel] could not refresh:', err.message);
        return false;
      });

    if (ok) updated += 1;
  }

  return updated;
}

module.exports = { buildApplicationPanel, refreshPanels, CLOSED_EMOJI };
