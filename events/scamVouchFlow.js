const { MessageFlags } = require('discord.js');
const scam = require('../utils/scamVouch');
const { isMod, isSupport } = require('../utils/permissions');

const reply = (interaction, content) => {
  const payload = { content, flags: MessageFlags.Ephemeral };
  if (interaction.deferred || interaction.replied) return interaction.followUp(payload).catch(() => {});
  return interaction.reply(payload).catch(() => {});
};

module.exports = {
  register(client) {
    client.on('messageCreate', async (message) => {
      try {
        await scam.handleScamVouch(message);
      } catch (err) {
        console.error('[scam vouch] message failed:', err);
      }
    });

    client.on('interactionCreate', async (interaction) => {
      try {
        const id = interaction.customId;
        if (!id) return;

        if (interaction.isButton()) {
          if (id.startsWith('sv_confirm_yes:')) return await scam.handleConfirmYes(interaction);
          if (id.startsWith('sv_confirm_no:')) return await scam.handleConfirmNo(interaction);

          if (id.startsWith('sv_accept:') || id.startsWith('sv_deny:')) {
            if (!interaction.guild || !(isMod(interaction.member) || isSupport(interaction.member))) {
              return await reply(interaction, 'Only staff can review scam reports.');
            }

            return id.startsWith('sv_accept:')
              ? await scam.handleStaffAccept(interaction)
              : await scam.handleStaffDeny(interaction);
          }
        }

        if (interaction.isModalSubmit() && id.startsWith('sv_proof:')) {
          return await scam.handleProofSubmit(interaction);
        }
      } catch (err) {
        console.error('[scam vouch] interaction failed:', err);
        await reply(interaction, 'Something went wrong. Try again.');
      }
    });
  },
};
