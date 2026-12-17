const { MessageFlags } = require('discord.js');
const overrides = require('../utils/configOverrides');
const { hasMaxPerms } = require('../utils/permissions');
const { GUIDES, canUseGuides } = require('../utils/guides');

// Saves what /config edit sends back.
module.exports = {
  register(client) {
    client.on('interactionCreate', (interaction) => {
      if (!interaction.isModalSubmit() || !interaction.customId.startsWith('config_edit_')) return;

      const setting = interaction.customId.slice('config_edit_'.length);
      const guide = GUIDES[setting];
      if (!guide && setting !== 'tos') return;

      const allowed = guide ? canUseGuides(interaction.member) : hasMaxPerms(interaction.member);
      if (!allowed) {
        return interaction.reply({ content: "You can't use this.", flags: MessageFlags.Ephemeral }).catch(() => {});
      }

      const text = interaction.fields.getTextInputValue('text').trim();
      overrides.set(guide ? guide.key : 'serviceTos', text);

      interaction
        .reply({ content: guide
            ? `✅ ${guide.title} updated. \`${guide.command}\` shows the new text.`
            : '✅ TOS message updated. `/tos` posts the new text.', flags: MessageFlags.Ephemeral })
        .catch(() => {});
    });
  },
};
