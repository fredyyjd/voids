const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const createStore = require('../utils/jsonStore');
const { hasMaxPerms } = require('../utils/permissions');
const { isStaffMember } = require('../utils/staffPoints');
const { fail, NO_PERMS } = require('../utils/reply');

const STREAM_ROLE_ID = '1583074593080475931';
const COOLDOWN_MS = 60 * 60 * 1000;
const store = createStore('st_ping_cooldowns.json', {});

module.exports = {
  data: new SlashCommandBuilder()
    .setName('st')
    .setDescription('Staff stream tools')
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('ping')
        .setDescription('Staff streams ping')
        .addStringOption((o) =>
          o
            .setName('type')
            .setDescription('What to ping')
            .setRequired(true)
            .addChoices({ name: 'Staff Stream', value: 'staffstream' })
        )
    ),

  async execute(interaction) {
    if (!isStaffMember(interaction.member)) return fail(interaction, NO_PERMS);

    const userId = interaction.user.id;
    const noCooldown = hasMaxPerms(interaction.member);
    const last = store.get(userId) || 0;

    if (!noCooldown && Date.now() - last < COOLDOWN_MS) {
      return fail(interaction, `You can ping again <t:${Math.ceil((last + COOLDOWN_MS) / 1000)}:R>.`);
    }

    if (!noCooldown) store.set(userId, Date.now());

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const sent = await interaction.channel
      .send({
        content: `<@&${STREAM_ROLE_ID}> 📺 **Staff stream!** <@${userId}> wants you to come watch.`,
        allowedMentions: { parse: [], roles: [STREAM_ROLE_ID] },
      })
      .catch(() => null);

    if (!sent) {
      if (!noCooldown) store.set(userId, last);
      return interaction.editReply("❌ I couldn't send messages in this channel.");
    }

    return interaction.editReply('✅ Staff stream ping sent.');
  },
};
