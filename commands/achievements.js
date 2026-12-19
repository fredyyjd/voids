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
const { ACHIEVEMENTS, statValue } = require('../utils/achievements');
const vcTheme = require('../utils/vcTheme');
const { ITEMS } = require('../utils/economyConfig');

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

const GROUPS = [
  { name: 'Chat', icon: '💬' },
  { name: 'Counting', icon: '🔢' },
  { name: 'Levels', icon: '⭐' },
  { name: 'Wealth', icon: '💰' },
  { name: 'Collection', icon: '🏅' },
];

const bar = (value, total, size = 10) => {
  const filled = Math.round((Math.min(value, total) / Math.max(total, 1)) * size);
  return `${'▰'.repeat(filled)}${'▱'.repeat(size - filled)}`;
};

const num = (n) => Math.floor(Number(n) || 0).toLocaleString('en-US');

const UNITS = { msgs: 'messages', counts: 'counts', wealth: 'VB', ach: 'achievements' };

function progressText(a, u) {
  const have = Math.min(statValue(u, a.stat), a.need);
  if (a.stat === 'level') return `Level ${num(have)} / ${num(a.need)}`;
  return `${num(have)} / ${num(a.need)} ${UNITS[a.stat]}`;
}

function listOf(group) {
  return ACHIEVEMENTS.filter((a) => a.group === group);
}

function overviewText(group, u) {
  const list = listOf(group.name);
  const done = list.filter((a) => u.ach[a.key]).length;
  const next = list.find((a) => !u.ach[a.key]);

  const lines = [
    `### ${group.icon}  ${group.name}  ·  ${done} / ${list.length}`,
    `${bar(done, list.length)}`,
    next ? `-# Next: **${next.name}**  ·  ${progressText(next, u)}  ·  +${num(next.reward)} VB` : '-# Everything here is unlocked ✅',
  ];
  return lines.join('\n');
}

function groupText(group, u) {
  const list = listOf(group.name);
  const done = list.filter((a) => u.ach[a.key]).length;

  const lines = list.map((a) => {
    const at = u.ach[a.key];
    if (at) return `✅  **${a.name}**  ·  <t:${Math.floor(at / 1000)}:d>  ·  +${num(a.reward)} VB\n-# ${a.desc}`;
    return `🔒  **${a.name}**  ·  ${progressText(a, u)}  ·  +${num(a.reward)} VB\n-# ${a.desc}`;
  });

  return [`### ${group.icon}  ${group.name}  ·  ${done} / ${list.length}`, lines.join('\n\n')].join('\n');
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('achievements')
    .setDescription("See your achievements or someone else's")
    .setDMPermission(false)
    .addUserOption((o) => o.setName('user').setDescription('Whose achievements to see (default you)'))
    .addStringOption((o) =>
      o
        .setName('category')
        .setDescription('See every achievement in one category (default overview)')
        .addChoices(...GROUPS.map((g) => ({ name: g.name, value: g.name })))
    ),

  async execute(interaction) {
    const target = interaction.options.getUser('user') || interaction.user;
    const category = interaction.options.getString('category');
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
              `-# Level ${u.level || 0}  ·  ${num(u.msgs)} messages  ·  ${num(u.counts)} counts  ·  harder achievements pay more VB`,
            ]
              .filter(Boolean)
              .join('\n')
          )
        )
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(target.displayAvatarURL({ size: 128 })))
    );

    const chosen = GROUPS.find((g) => g.name === category);

    if (chosen) {
      container.addSeparatorComponents(gap()).addTextDisplayComponents(text(groupText(chosen, u)));
    } else {
      GROUPS.forEach((group) => {
        container.addSeparatorComponents(gap()).addTextDisplayComponents(text(overviewText(group, u)));
      });
      container.addSeparatorComponents(gap()).addTextDisplayComponents(text('-# Use the category option to see every achievement in a group.'));
    }

    return interaction.reply({
      flags: MessageFlags.IsComponentsV2,
      components: [container],
      allowedMentions: { parse: [] },
    });
  },
};
