const {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  MessageFlags,
} = require('discord.js');
const economy = require('../utils/economy');
const { ACHIEVEMENTS } = require('../utils/achievements');
const vcTheme = require('../utils/vcTheme');
const { ACHIEVEMENT_REWARD, ITEMS } = require('../utils/economyConfig');

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

const bar = (value, total, size = 10) => {
  const filled = Math.round((Math.min(value, total) / total) * size);
  return `${'▰'.repeat(filled)}${'▱'.repeat(size - filled)}`;
};

const STAT_NAMES = { msgs: 'messages', counts: 'counts' };

function groupText(group, icon, u) {
  const list = ACHIEVEMENTS.filter((a) => a.group === group);
  const done = list.filter((a) => u.ach[a.key]).length;

  const lines = list.map((a) => {
    const at = u.ach[a.key];
    if (at) return `✅  **${a.name}**  ·  <t:${Math.floor(at / 1000)}:d>\n-# ${a.desc}`;

    const have = Math.min(u[a.stat] || 0, a.need);
    return `🔒  **${a.name}**  ·  ${have.toLocaleString('en-US')} / ${a.need.toLocaleString('en-US')} ${STAT_NAMES[a.stat]}\n-# ${a.desc}`;
  });

  return [`### ${icon}  ${group}  ·  ${done} / ${list.length}`, lines.join('\n\n')].join('\n');
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('achievements')
    .setDescription("See your achievements or someone else's")
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Whose achievements to see (default you)')),

  async execute(interaction) {
    const target = interaction.options.getUser('user') || interaction.user;
    if (target.bot) return interaction.reply({ content: 'Bots do not earn achievements.', flags: MessageFlags.Ephemeral });

    const u = economy.peek(target.id);
    const done = ACHIEVEMENTS.filter((a) => u.ach[a.key]).length;
    const member = interaction.guild.members.cache.get(target.id);
    const name = member?.displayName || target.username;
    const badges = (u.badges || []).map((k) => ITEMS[k]?.emoji).filter(Boolean).join(' ');

    const container = new ContainerBuilder().setAccentColor(vcTheme.color());

    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          text(
            [
              `# 🏆  ${name}'s Achievements`,
              badges ? `${badges}` : null,
              `${bar(done, ACHIEVEMENTS.length)}  **${done}** of **${ACHIEVEMENTS.length}** unlocked`,
              `-# ${u.msgs.toLocaleString('en-US')} messages  ·  ${u.counts.toLocaleString('en-US')} counts  ·  each achievement pays ${economy.fmt(ACHIEVEMENT_REWARD)}`,
            ]
              .filter(Boolean)
              .join('\n')
          )
        )
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(target.displayAvatarURL({ size: 128 })))
    );

    container
      .addSeparatorComponents(gap())
      .addTextDisplayComponents(text(groupText('Chat', '💬', u)))
      .addSeparatorComponents(gap())
      .addTextDisplayComponents(text(groupText('Counting', '🔢', u)));

    return interaction.reply({
      flags: MessageFlags.IsComponentsV2,
      components: [container],
      allowedMentions: { parse: [] },
    });
  },
};
