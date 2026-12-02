// vouchcenter.js — /vouch-center  (admin/max perms only)
// Language: JavaScript (discord.js v14)  |  Runtime: Node.js  |  Target: Discord bot

const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');

const tracker  = require('../utils/vouchTracker');
const scamUtil = require('../utils/scamVouch');
const { COLOR } = require('../utils/theme');

function hasMaxPerms(member) {
  return member?.permissions?.has(PermissionFlagsBits.Administrator);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('vouch-center')
    .setDescription('Vouch management (admin only)')
    .addSubcommand(s =>
      s.setName('info')
        .setDescription("See a user's vouch + scam count")
        .addUserOption(o => o.setName('user').setDescription('User to look up').setRequired(true))
    )
    .addSubcommand(s =>
      s.setName('server-total')
        .setDescription('Total vouches in the server')
    )
    .addSubcommand(s =>
      s.setName('remove-vouch')
        .setDescription('Remove all vouches from a user')
        .addUserOption(o => o.setName('user').setDescription('User to clear').setRequired(true))
    )
    .addSubcommand(s =>
      s.setName('remove-scam')
        .setDescription('Remove scam records for a user')
        .addUserOption(o => o.setName('user').setDescription('User to clear').setRequired(true))
    ),

  async execute(interaction) {
    if (!hasMaxPerms(interaction.member)) {
      return interaction.reply({ content: "You can't use this.", flags: MessageFlags.Ephemeral });
    }

    const sub = interaction.options.getSubcommand();

    // ── info ──────────────────────────────────────────────────────────────────
    if (sub === 'info') {
      const user    = interaction.options.getUser('user');
      const vouches = tracker.vouchesFor(user.id);
      const scams   = scamUtil.scamRecordsFor(user.id);

      const embed = new EmbedBuilder()
        .setColor(COLOR)
        .setTitle(`Vouch Centre — ${user.username}`)
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'Vouches received', value: `**${vouches.length}**`, inline: true },
          { name: 'Scam reports accepted', value: `**${scams.length}**`, inline: true },
        );

      if (scams.length) {
        const lines = scams.slice(0, 5).map((s, i) =>
          `**${i + 1}.** reported by <@${s.reporterId}> — <t:${Math.floor(s.ts / 1000)}:R>\n> ${(s.proof || 'no proof stored').slice(0, 150)}`
        );
        embed.addFields({ name: 'Scam records (latest 5)', value: lines.join('\n\n') });
      }

      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    // ── server-total ──────────────────────────────────────────────────────────
    if (sub === 'server-total') {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(COLOR)
            .setTitle('Server Vouch Total')
            .setDescription(`**${tracker.totalVouches()}** vouches recorded across the server.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    // ── remove-vouch ──────────────────────────────────────────────────────────
    if (sub === 'remove-vouch') {
      const user    = interaction.options.getUser('user');
      const removed = tracker.removeVouchesFor(user.id);

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xED4245)
            .setDescription(`Removed **${removed}** vouch${removed === 1 ? '' : 'es'} from <@${user.id}>.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    // ── remove-scam ───────────────────────────────────────────────────────────
    if (sub === 'remove-scam') {
      const user    = interaction.options.getUser('user');
      const removed = scamUtil.removeScamFor(user.id);

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xED4245)
            .setDescription(`Removed **${removed}** scam record${removed === 1 ? '' : 's'} for <@${user.id}>.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
