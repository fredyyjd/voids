const { EmbedBuilder } = require('discord.js');
const config = require('../config.json');
const appControl = require('./appControl');
const { COLOR } = require('./theme');
const { embedCard } = require('./ui');

const STATUS = {
  accepted: { emoji: '✅', text: 'Accepted' },
  denied: { emoji: '❌', text: 'Denied' },
  pending: { emoji: '⏳', text: 'Pending' },
};

const labelOf = (appId) => {
  const app = (config.applications || []).find((a) => String(a.id) === String(appId));
  return app ? app.label : null;
};

function buildHistoryPayload(user) {
  const list = appControl.historyFor(user.id);
  const count = (status) => list.filter((entry) => entry.status === status).length;

  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`Application history - ${user.username}`)
    .setThumbnail(user.displayAvatarURL());

  if (!list.length) {
    embed.setDescription('They have not done any applications.');
  } else {
    const lines = list.slice(0, 12).map((entry) => {
      const st = STATUS[entry.status] || STATUS.pending;
      const when = `<t:${Math.floor((entry.decidedAt || entry.ts) / 1000)}:d>`;
      const by = entry.by ? ` by <@${entry.by}>` : '';
      const reason = entry.reason ? `\n> ${entry.reason.slice(0, 120)}` : '';
      return `${st.emoji} **${labelOf(entry.appId) || entry.label}** - ${st.text}${entry.status === 'pending' ? '' : by} · ${when}${reason}`;
    });

    embed
      .setDescription(lines.join('\n\n'))
      .addFields(
        { name: '✅ Accepted', value: `**${count('accepted')}**`, inline: true },
        { name: '❌ Denied', value: `**${count('denied')}**`, inline: true },
        { name: '⏳ Pending', value: `**${count('pending')}**`, inline: true }
      );

    if (list.length > 12) embed.setFooter({ text: `Showing the latest 12 of ${list.length}` });
  }

  if (appControl.isBlacklisted(user.id)) {
    embed.addFields({ name: '🚫 Blacklisted', value: 'They are blacklisted from applying.' });
  }

  return { ...embedCard(embed, { ephemeral: true }), allowedMentions: { parse: [] } };
}

module.exports = { buildHistoryPayload };
