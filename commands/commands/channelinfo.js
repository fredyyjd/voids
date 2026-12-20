const { SlashCommandBuilder, EmbedBuilder, ChannelType } = require('discord.js');
const { COLOR } = require('../utils/theme');
const { isAdmin, isMod, isSupport } = require('../utils/permissions');
const { fail } = require('../utils/reply');

const { embedCard } = require('../utils/ui');
const TYPE_NAMES = {
  [ChannelType.GuildText]: '💬 Text',
  [ChannelType.GuildVoice]: '🔊 Voice',
  [ChannelType.GuildCategory]: '📁 Category',
  [ChannelType.GuildAnnouncement]: '📢 Announcement',
  [ChannelType.GuildStageVoice]: '🎙️ Stage',
  [ChannelType.GuildForum]: '🗂️ Forum',
  [ChannelType.GuildMedia]: '🖼️ Media',
  [ChannelType.PublicThread]: '🧵 Public thread',
  [ChannelType.PrivateThread]: '🔒 Private thread',
  [ChannelType.AnnouncementThread]: '🧵 Announcement thread',
};

const stamp = (ms) => `<t:${Math.floor(ms / 1000)}:D>\n<t:${Math.floor(ms / 1000)}:R>`;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('channelinfo')
    .setDescription('See the info about a channel')
    .setDMPermission(false)
    .addChannelOption((o) => o.setName('channel').setDescription('Which channel').setRequired(true)),

  async execute(interaction) {
    if (!(isAdmin(interaction.member) || isMod(interaction.member) || isSupport(interaction.member))) {
      return fail(interaction, "You can't use this command.");
    }

    const channel = interaction.options.getChannel('channel');

    const embed = new EmbedBuilder()
      .setColor(COLOR)
      .setTitle(`Channel info - ${channel.name}`)
      .addFields(
        { name: 'Channel', value: `${channel}\n\`${channel.id}\``, inline: true },
        { name: 'Type', value: TYPE_NAMES[channel.type] || 'Other', inline: true },
        { name: 'Created', value: stamp(channel.createdTimestamp), inline: true }
      );

    if (channel.parent) embed.addFields({ name: 'Category', value: `${channel.parent.name}`, inline: true });
    if (typeof channel.position === 'number' && !channel.isThread()) {
      embed.addFields({ name: 'Position', value: `${channel.position + 1}`, inline: true });
    }

    if (channel.topic) embed.addFields({ name: 'Topic', value: channel.topic.slice(0, 1000) });

    if (channel.isTextBased() && !channel.isThread() && channel.type !== ChannelType.GuildVoice) {
      embed.addFields(
        { name: 'Slowmode', value: channel.rateLimitPerUser ? `${channel.rateLimitPerUser}s` : 'Off', inline: true },
        { name: 'NSFW', value: channel.nsfw ? 'Yes' : 'No', inline: true }
      );
    }

    if (channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice) {
      embed.addFields(
        { name: 'Bitrate', value: `${Math.round(channel.bitrate / 1000)} kbps`, inline: true },
        { name: 'User limit', value: channel.userLimit ? `${channel.userLimit}` : 'No limit', inline: true },
        { name: 'In the channel now', value: `${channel.members?.size ?? 0}`, inline: true }
      );
    }

    if (channel.isThread()) {
      embed.addFields(
        { name: 'Archived', value: channel.archived ? 'Yes' : 'No', inline: true },
        { name: 'Locked', value: channel.locked ? 'Yes' : 'No', inline: true },
        { name: 'Members', value: `${channel.memberCount ?? 'Unknown'}`, inline: true }
      );
    }

    if (channel.permissionOverwrites?.cache) {
      const roles = channel.permissionOverwrites.cache.filter((o) => o.type === 0).size;
      const members = channel.permissionOverwrites.cache.filter((o) => o.type === 1).size;
      embed.addFields({ name: 'Permission overwrites', value: `${roles} role${roles === 1 ? '' : 's'}, ${members} member${members === 1 ? '' : 's'}`, inline: true });
    }

    return interaction.reply({ ...embedCard(embed), allowedMentions: { parse: [] } });
  },
};
