const { MessageFlags } = require('discord.js');
const overrides = require('../utils/configOverrides');
const { hasMaxPerms } = require('../utils/permissions');

// Saves what /config edit sends back.
module.exports = {
  register(client) {
    client.on('interactionCreate', (interaction) => {
      if (!interaction.isModalSubmit() || interaction.customId !== 'config_edit_tos') return;

      if (!hasMaxPerms(interaction.member)) {
        return interaction.reply({ content: "You can't use this.", flags: MessageFlags.Ephemeral }).catch(() => {});
      }

      const text = interaction.fields.getTextInputValue('text').trim();
      overrides.set('serviceTos', text);

      interaction
        .reply({ content: '✅ TOS message updated. `/tos` posts the new text.', flags: MessageFlags.Ephemeral })
        .catch(() => {});
    });
  },
};
