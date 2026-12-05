const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const bl = require('../utils/blacklistStore');
const { fail, done } = require('../utils/reply');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('blacklist')
    .setDescription('Ban someone so they can never join back')
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Who to blacklist').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Why').setMaxLength(300)),

  async execute(interaction) {
    if (!bl.canUse(interaction.user.id, interaction.guild)) return fail(interaction, "You can't use this command.");

    const user = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason');

    if (user.id === interaction.user.id) return fail(interaction, "You can't blacklist yourself.");
    if (user.bot) return fail(interaction, "You can't blacklist a bot.");
    if (user.id === interaction.guild.ownerId || user.id === bl.DEV_ID) return fail(interaction, "You can't blacklist them.");

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    bl.add(user.id, interaction.user.id, reason);

    const banned = await interaction.guild.members
      .ban(user.id, { reason: `Blacklisted by ${interaction.user.tag}${reason ? `: ${reason}` : ''}` })
      .then(() => true)
      .catch((err) => {
        console.error('[blacklist] ban failed:', err.message);
        return false;
      });

    const text = banned
      ? `<@${user.id}> is blacklisted and banned. If they ever get unbanned and join again they are banned straight away.`
      : `<@${user.id}> is blacklisted, but I couldn't ban them right now (check my permissions and role position). They are banned the moment they join.`;

    return interaction.editReply({ content: `✅ ${text}`, allowedMentions: { parse: [] } });
  },
};
