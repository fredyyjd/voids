const {
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const config = require('../config.json');
const { isAdmin, isMod, isSupport } = require('../utils/permissions');
const { fail } = require('../utils/reply');
const supportVc = require('../utils/supportVc');

const CATEGORY_ID = '1492831213277151233';
const EXTRA_MOD_ROLE_IDS = ['1526936584253997146'];

const real = (ids) => (ids || []).filter((id) => id && !String(id).startsWith('PUT_'));

module.exports = {
  data: new SlashCommandBuilder()
    .setName('support')
    .setDescription('Support tools')
    .setDMPermission(false)
    .addSubcommand((s) =>
      s
        .setName('vc')
        .setDescription('Make a private support voice channel for someone')
        .addUserOption((o) => o.setName('user').setDescription('Who needs the support vc').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('access')
            .setDescription('Who from the team can join (default staff)')
            .addChoices({ name: 'Staff', value: 'staff' }, { name: 'Management', value: 'management' })
        )
    ),

  async execute(interaction) {
    const member = interaction.member;
    if (!(isAdmin(member) || isMod(member) || isSupport(member))) return fail(interaction, "You can't use this command.");

    const target = interaction.options.getUser('user');
    if (target.bot) return fail(interaction, "You can't make a support vc for a bot.");

    const access = interaction.options.getString('access') || 'staff';

    // Management: only the admin roles (and anyone with Administrator, who can see everything anyway).
    // Staff: support, mod and ticket staff roles.
    const teamRoles =
      access === 'management'
        ? real(config.adminRoleIds)
        : [...new Set([...real(config.supportRoleIds), ...real(config.modRoleIds), ...real(config.adminRoleIds), ...EXTRA_MOD_ROLE_IDS])];

    // Voice channels have a text chat too, so everyone allowed in can read and type in it.
    const allow = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.Connect,
      PermissionFlagsBits.Speak,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.AttachFiles,
    ];

    const overwrites = [
      { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] },
      { id: target.id, allow },
      { id: interaction.client.user.id, allow: [...allow, PermissionFlagsBits.ManageChannels] },
      ...teamRoles.map((id) => ({ id, allow })),
    ];

    // Whoever made it can always join too.
    if (!overwrites.some((o) => o.id === interaction.user.id)) overwrites.push({ id: interaction.user.id, allow });

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const channel = await interaction.guild.channels
      .create({
        name: `🆘 ・ ${target.username.slice(0, 60)} support vc`,
        type: ChannelType.GuildVoice,
        parent: CATEGORY_ID,
        permissionOverwrites: overwrites,
        reason: `Support vc for ${target.tag} by ${interaction.user.tag}`,
      })
      .catch((err) => {
        console.error('[support vc] could not create the channel:', err.message);
        return null;
      });

    if (!channel) {
      return interaction.editReply({
        content: "❌ I couldn't make the channel. Check I have Manage Channels and that the category still exists.",
      });
    }

    supportVc.add(channel.id, { openerId: interaction.user.id, targetId: target.id, access });

    return interaction.editReply({
      content: `✅ Made ${channel} for <@${target.id}>. Only them and ${access === 'management' ? 'management' : 'staff'} can see and join it. Type \`v!close\` in its chat when you're done.`,
      allowedMentions: { parse: [] },
    });
  },
};
