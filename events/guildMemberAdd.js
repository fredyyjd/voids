const config = require('../config.json');
const { checkMemberJoin } = require('../utils/antiRaid');
const blacklist = require('../utils/blacklistStore');
const { card } = require('../utils/ui');

module.exports = {
  name: 'guildMemberAdd',
  async execute(member) {
    // Blacklisted accounts are banned again the moment they join.
    if (blacklist.isBlacklisted(member.id)) {
      const entry = blacklist.get(member.id);
      await member
        .ban({ reason: `Blacklisted${entry?.reason ? `: ${entry.reason}` : ''}` })
        .catch((err) => console.error('[blacklist] could not re-ban:', err.message));
      return;
    }

    await checkMemberJoin(member);

    const channelId = config.welcomeChannelId;
    if (!channelId || channelId.startsWith('PUT_')) return;

    const channel = await member.guild.channels.fetch(channelId).catch(() => null);
    if (!channel) return;

    const memberCount = member.guild.memberCount;

    await channel
      .send({
        ...card({
          top: `${member}`,
          thumb: member.user.displayAvatarURL({ size: 128 }),
          header: ['## 👋  Welcome to VoidsCove', `Hey ${member}, you are member number **${memberCount}**.`],
          blocks: ['Enjoy your stay!'],
        }),
        allowedMentions: { users: [member.id] },
      })
      .catch((err) => console.error('Failed to send welcome message:', err));
  },
};
