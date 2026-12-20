const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const config = require('../config.json');
const { COLOR } = require('../utils/theme');
const { hasMaxPerms, isAdmin, isMod, isSupport } = require('../utils/permissions');
const { fail, done, NO_PERMS } = require('../utils/reply');
const appControl = require('../utils/appControl');
const { refreshPanels } = require('../utils/appPanel');

const { embedCard } = require('../utils/ui');
// The application list comes from config.json (apps added later need /deploy-commands run again).
const choices = (config.applications || [])
  .slice(0, 25)
  .map((app) => ({ name: String(app.label || app.id).slice(0, 100), value: String(app.id) }));

const appOption = (o) => o.setName('app').setDescription('Which application').setRequired(true).addChoices(...choices);

const STATUS = {
  accepted: { emoji: '✅', text: 'Accepted' },
  denied: { emoji: '❌', text: 'Denied' },
  pending: { emoji: '⏳', text: 'Pending' },
};

const labelOf = (appId) => {
  const app = (config.applications || []).find((a) => String(a.id) === String(appId));
  return app ? app.label : null;
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('app')
    .setDescription('Manage applications')
    .setDMPermission(false)
    .addSubcommand((s) => s.setName('close').setDescription('Close an application so nobody can apply for it').addStringOption(appOption))
    .addSubcommand((s) => s.setName('open').setDescription('Open a closed application again').addStringOption(appOption))
    .addSubcommand((s) =>
      s
        .setName('history')
        .setDescription("See every application someone has done")
        .addUserOption((o) => o.setName('user').setDescription('Who to look up').setRequired(true))
    )
    .addSubcommand((s) =>
      s
        .setName('blacklist')
        .setDescription("Stop someone from applying")
        .addUserOption((o) => o.setName('user').setDescription('Who to blacklist').setRequired(true))
    )
    .addSubcommand((s) =>
      s
        .setName('unblacklist')
        .setDescription('Let someone apply again')
        .addUserOption((o) => o.setName('user').setDescription('Who to unblacklist').setRequired(true))
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const member = interaction.member;

    // Only max perms can open an application, every other part is admin level.
    if (sub === 'open' && !hasMaxPerms(member)) return fail(interaction, NO_PERMS);
    if (sub === 'history' && !(isAdmin(member) || isMod(member) || isSupport(member))) return fail(interaction, NO_PERMS);
    if (!['open', 'history'].includes(sub) && !isAdmin(member)) return fail(interaction, NO_PERMS);

    /* ---------- close / open ---------- */
    if (sub === 'close' || sub === 'open') {
      const appId = interaction.options.getString('app');
      const label = labelOf(appId) || appId;
      const closing = sub === 'close';

      if (closing === appControl.isClosed(appId)) {
        return fail(interaction, `**${label}** is already ${closing ? 'closed' : 'open'}.`);
      }

      await interaction.deferReply({ flags: 64 });
      appControl.setClosed(appId, closing);
      const updated = await refreshPanels(interaction.client);

      const text =
        `**${label}** is now ${closing ? 'closed. It is taken out of the dropdown and shows a 🔒 on the panel' : 'open again'}.` +
        (updated ? '' : '\nNo application panel was refreshed. Panels posted before this update refresh the next time someone uses them, or post a new one with `/panel`.');

      return interaction.editReply({ ...embedCard(new EmbedBuilder().setColor(COLOR).setDescription(`✅ ${text}`)) });
    }

    /* ---------- blacklist / unblacklist ---------- */
    if (sub === 'blacklist' || sub === 'unblacklist') {
      const user = interaction.options.getUser('user');

      if (sub === 'blacklist') {
        appControl.blacklistAdd(user.id, interaction.user.id);
        return done(interaction, `<@${user.id}> is blacklisted. They can't make an application until you use \`/app unblacklist\`.`);
      }

      const had = appControl.blacklistRemove(user.id);
      return had
        ? done(interaction, `<@${user.id}> can apply again.`)
        : fail(interaction, `<@${user.id}> wasn't blacklisted.`);
    }

    /* ---------- history ---------- */
    const user = interaction.options.getUser('user');
    const list = appControl.historyFor(user.id);

    const count = (status) => list.filter((e) => e.status === status).length;

    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setTitle(`Application history - ${user.username}`)
      .setThumbnail(user.displayAvatarURL());

    if (!list.length) {
      embed.setDescription('They have not done any applications.');
    } else {
      const lines = list.slice(0, 15).map((e) => {
        const st = STATUS[e.status] || STATUS.pending;
        const when = `<t:${Math.floor((e.decidedAt || e.ts) / 1000)}:d>`;
        const by = e.by ? ` by <@${e.by}>` : '';
        const reason = e.reason ? `\n> ${e.reason.slice(0, 120)}` : '';
        return `${st.emoji} **${labelOf(e.appId) || e.label}** - ${st.text}${e.status === 'pending' ? '' : by} · ${when}${reason}`;
      });

      embed
        .setDescription(lines.join('\n\n'))
        .addFields(
          { name: '✅ Accepted', value: `**${count('accepted')}**`, inline: true },
          { name: '❌ Denied', value: `**${count('denied')}**`, inline: true },
          { name: '⏳ Pending', value: `**${count('pending')}**`, inline: true }
        );

      if (list.length > 15) embed.setFooter({ text: `Showing the latest 15 of ${list.length}` });
    }

    if (appControl.isBlacklisted(user.id)) embed.addFields({ name: '🚫 Blacklisted', value: 'They are blacklisted from applying.' });

    return interaction.reply({ ...embedCard(embed), allowedMentions: { parse: [] } });
  },
};
