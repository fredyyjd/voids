const config = require('../config.json');
const { checkMemberJoin } = require('../utils/antiRaid');
const blacklist = require('../utils/blacklistStore');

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
      .send(`Hey welcome ${member}, you are member number ${memberCount}. Enjoy your stay.`)
      .catch((err) => console.error('Failed to send welcome message:', err));
  },
};
