const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { embedCard, card } = require('./ui');
const { COLOR } = require('./theme');

const day = (ms) => `<t:${Math.floor(ms / 1000)}:D>`;
const ago = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;
const quiet = (payload) => ({ ...payload, allowedMentions: { parse: [], repliedUser: false } });

function avatarCard(user, member = null) {
  const url = (member || user).displayAvatarURL({ size: 1024 });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setLabel('Open full size').setStyle(ButtonStyle.Link).setURL(url)
  );
  const embed = new EmbedBuilder().setColor(COLOR).setTitle(`🖼️ ${user.username}`).setImage(url);
  return quiet(embedCard(embed, { rows: [row] }));
}

function userCard(user, member = null) {
  const lines = [`**User**  ·  ${user}`, `**ID**  ·  \`${user.id}\``, `**Account made**  ·  ${day(user.createdTimestamp)}, ${ago(user.createdTimestamp)}`];
  let roles = null;

  if (member) {
    if (member.joinedTimestamp) lines.push(`**Joined**  ·  ${day(member.joinedTimestamp)}, ${ago(member.joinedTimestamp)}`);

    const list = [...member.roles.cache.values()]
      .filter((r) => r.id !== member.guild.id)
      .sort((a, b) => b.position - a.position);
    const more = list.length > 15 ? ` and ${list.length - 15} more` : '';
    if (list.length) roles = `**Roles (${list.length})**\n${list.slice(0, 15).join(' ')}${more}`;
  } else {
    lines.push('-# Not in this server.');
  }

  return quiet(card({ header: `## 👤 ${user.username}`, thumb: user.displayAvatarURL({ size: 256 }), blocks: [lines.join('\n'), roles] }));
}

function serverCard(guild) {
  const lines = [
    `**Owner**  ·  <@${guild.ownerId}>`,
    `**Members**  ·  ${Number(guild.memberCount || 0).toLocaleString('en-US')}`,
    `**Boosts**  ·  ${guild.premiumSubscriptionCount || 0} (level ${guild.premiumTier || 0})`,
    `**Channels**  ·  ${guild.channels.cache.size}`,
    `**Roles**  ·  ${guild.roles.cache.size}`,
    `**Made**  ·  ${day(guild.createdTimestamp)}`,
  ];
  return quiet(card({ header: `## 🏠 ${guild.name}`, thumb: guild.iconURL({ size: 256 }), blocks: [lines.join('\n')], footer: `ID ${guild.id}` }));
}

module.exports = { avatarCard, userCard, serverCard };
