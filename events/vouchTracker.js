// vouchTracker.js — handles:
//   1. "vouch @user" in ANY channel → recorded + DM alert
//   2. "scam vouch @user" / "scamvouch @user" in any channel → scam vouch flow
//   3. deleted vouch message → removes from store
//   4. "Mute Alerts" button in DMs

const tracker    = require('../utils/vouchTracker');
const scamVouch  = require('../utils/scamVouch');

// fuzzy scam-vouch pattern (catches typos, no-space, etc.)
const SCAM_RE = /scam[\s_-]*vouch\w*/i;

module.exports = {
  register(client) {

    // ── messageCreate ──────────────────────────────────────────────────────
    client.on('messageCreate', async (message) => {
      try {
        if (!message.guild || message.author?.bot) return;

        const content = message.content || '';

        // ── Scam vouch (checked first — takes priority over normal vouch) ──
        if (SCAM_RE.test(content) && message.mentions.users.size) {
          await scamVouch.handleScamVouch(message);
          return; // don't also count it as a normal vouch
        }

        // ── Normal vouch — any channel ─────────────────────────────────────
        // candidateFrom() internally checks VOUCH_CHANNEL_IDS; we bypass
        // that gate here so it works everywhere.
        const parsed = tracker.parseVouch(content);
        if (!parsed) return;

        const candidate = {
          messageId:  message.id,
          voucherId:  message.author.id,
          targetId:   parsed.targetId,
          comment:    parsed.comment,
          channelId:  message.channelId,
          guildId:    message.guildId || null,
          ts:         message.createdTimestamp,
        };

        const { record, reason } = tracker.tryRecordRaw(candidate);

        if (reason === 'self' || reason === 'cooldown') {
          await message.react(reason === 'self' ? '🚫' : '⏳').catch(() => {});
          return;
        }

        if (!record) return;

        const target = await client.users.fetch(record.targetId).catch(() => null);
        if (!target || target.bot) {
          tracker.removeVouches([message.id]);
          return;
        }

        // tick react in vouch channel only (keep it clean elsewhere)
        if (tracker.VOUCH_CHANNEL_IDS.includes(message.channelId)) {
          await message.react('✅').catch(() => {});
        }

        await tracker.sendAlert(client, record);
      } catch (err) {
        console.error('[vouch] message failed:', err);
      }
    });

    // ── Deleted message → remove vouch ────────────────────────────────────
    client.on('raw', (packet) => {
      try {
        if (packet.t === 'MESSAGE_DELETE')      tracker.removeVouches([packet.d.id]);
        if (packet.t === 'MESSAGE_DELETE_BULK') tracker.removeVouches(packet.d.ids || []);
      } catch (err) {
        console.error('[vouch] delete failed:', err);
      }
    });

    // ── Interactions (DM buttons + staff buttons) ──────────────────────────
    client.on('interactionCreate', async (interaction) => {
      try {
        // Mute Alerts button
        if (interaction.isButton() && interaction.customId === tracker.MUTE_BUTTON_ID) {
          tracker.muteAlerts(interaction.user.id);
          await interaction.update({ components: [tracker.muteRow(true)] });
          return;
        }

        // Scam vouch: reporter DM buttons
        if (interaction.isButton() && interaction.customId.startsWith('sv_confirm_yes:')) {
          await scamVouch.handleConfirmYes(interaction);
          return;
        }
        if (interaction.isButton() && interaction.customId.startsWith('sv_confirm_no:')) {
          await scamVouch.handleConfirmNo(interaction);
          return;
        }

        // Scam vouch: staff accept/deny
        if (interaction.isButton() && interaction.customId.startsWith('sv_accept:')) {
          await scamVouch.handleStaffAccept(interaction);
          return;
        }
        if (interaction.isButton() && interaction.customId.startsWith('sv_deny:')) {
          await scamVouch.handleStaffDeny(interaction);
          return;
        }

        // Scam vouch: proof modal submit
        if (interaction.isModalSubmit() && interaction.customId.startsWith('sv_proof:')) {
          await scamVouch.handleProofSubmit(interaction);
          return;
        }

      } catch (err) {
        console.error('[vouch] interaction failed:', err);
      }
    });

    // ── On ready: scan channels for missed vouches ─────────────────────────
    client.once('ready', () => {
      tracker.scanAll(client).catch((err) => console.error('[vouch] scan failed:', err));
    });
  },
};
