const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const economy = require('./economy');
const { ITEMS } = require('./economyConfig');
const { COLOR } = require('./theme');
const { ACHIEVEMENTS } = require('./achievements');
const shop = require('./shop');

const BIO_MAX = 150;
const NO_PINGS = { parse: [] };

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const num = (n) => Number(n || 0).toLocaleString('en-US');

const ownedOf = (u, field) => (u[field] || []).filter((k) => ITEMS[k]);

const activeTitle = (u) => (u.profile?.title && u.titles.includes(u.profile.title) && ITEMS[u.profile.title] ? u.profile.title : null);
const activeTheme = (u) => (u.profile?.theme && u.themes.includes(u.profile.theme) && ITEMS[u.profile.theme] ? u.profile.theme : null);

const MEDALS = ['🥇', '🥈', '🥉'];
const place = (n) => (n ? (MEDALS[n - 1] ? `${MEDALS[n - 1]} **#${n}**` : `**#${n}**`) : '*unranked*');

const bar = (value, total, size = 10) => {
  const ratio = total > 0 ? Math.min(1, Math.max(0, value / total)) : 0;
  const filled = Math.round(ratio * size);
  return `${'▰'.repeat(filled)}${'▱'.repeat(size - filled)}`;
};

const XP_STEP = 15;
const xpOf = (u, done) => (u.msgs || 0) + (u.counts || 0) * 3 + done * 25;
const levelOf = (xp) => Math.floor(Math.sqrt(xp / XP_STEP));
const xpFor = (level) => level * level * XP_STEP;

function profilePayload(user, member, viewerId) {
  const u = economy.peek(user.id);
  const rank = economy.rankOf(user.id);
  const done = ACHIEVEMENTS.filter((a) => u.ach[a.key]).length;
  const name = member?.displayName || user.username;

  const title = activeTitle(u);
  const theme = activeTheme(u);
  const ownedBadges = ownedOf(u, 'badges');
  const ownedTitles = ownedOf(u, 'titles');
  const ownedThemes = ownedOf(u, 'themes');
  const colour = u.equipped && u.colours.includes(u.equipped) && ITEMS[u.equipped] ? shop.roleTag(ITEMS[u.equipped]) : null;

  const xp = xpOf(u, done);
  const level = levelOf(xp);
  const from = xpFor(level);
  const to = xpFor(level + 1);
  const percent = Math.floor(((xp - from) / (to - from)) * 100);

  const head = [`# ${name}`];
  if (title) head.push(`✦ *${ITEMS[title].titleText}* ✦`);
  if (ownedBadges.length) head.push('', ownedBadges.map((k) => ITEMS[k].emoji).join('  '));
  if (u.profile?.bio) head.push('', `> *${u.profile.bio}*`);

  const wealth = [
    '### 💎  Wealth',
    `## ${economy.fmt(economy.worthOf(u))}`,
    `💵 Cash **${economy.fmt(u.vb)}**   ·   🏦 Bank **${economy.fmt(u.vc?.bank || 0)}**`,
    `-# Richest in the server: ${place(rank.vb)}`,
  ];

  const levelBlock = [
    `### ⚡  Level ${level}`,
    `${bar(xp - from, to - from)}  **${percent}%** to level ${level + 1}`,
    `-# ${num(xp)} XP from chatting, counting and achievements`,
  ];

  const progress = [
    '### 🏆  Achievements',
    `${bar(done, ACHIEVEMENTS.length)}  **${done}** / ${ACHIEVEMENTS.length}   ·   ${place(rank.ach)}`,
    `💬 **${num(u.msgs)}** messages   ·   🔢 **${num(u.counts)}** counts`,
  ];

  const style = ['### 🎨  Style'];
  style.push(`Name colour  ·  ${colour || '*none*'}`);
  style.push(`Profile theme  ·  ${theme ? ITEMS[theme].name.replace(/ Theme$/, '') : '*default*'}`);
  if (member?.joinedTimestamp) style.push(`In the server since  ·  <t:${Math.floor(member.joinedTimestamp / 1000)}:D>`);

  const collection = [
    ownedBadges.length ? `${ownedBadges.length} badge${ownedBadges.length === 1 ? '' : 's'}` : null,
    ownedTitles.length ? `${ownedTitles.length} title${ownedTitles.length === 1 ? '' : 's'}` : null,
    ownedThemes.length ? `${ownedThemes.length} theme${ownedThemes.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  if (collection.length) style.push(`🗂️ ${collection.join('   ·   ')}`);

  const container = new ContainerBuilder().setAccentColor(theme ? ITEMS[theme].color : COLOR);

  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(head.join('\n')))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(user.displayAvatarURL({ size: 256 })))
  );

  container
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(text(wealth.join('\n')))
    .addSeparatorComponents(gap())
    .addTextDisplayComponents(text(levelBlock.join('\n')))
    .addSeparatorComponents(gap())
    .addTextDisplayComponents(text(progress.join('\n')))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small))
    .addTextDisplayComponents(text(style.join('\n')));

  if (viewerId === user.id) {
    container.addSeparatorComponents(gap()).addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('prof_edit').setLabel('Edit Profile').setEmoji('✏️').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('shop_inv').setLabel('Inventory').setEmoji('🎒').setStyle(ButtonStyle.Secondary)
      )
    );
    container.addTextDisplayComponents(text('-# Get badges, titles and themes in the item shop.'));
  }

  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: NO_PINGS };
}

/* ---------- editor (only the owner sees it) ---------- */

function editorPayload(userId, notice = null) {
  const u = economy.peek(userId);
  const titles = ownedOf(u, 'titles');
  const themes = ownedOf(u, 'themes');
  const title = activeTitle(u);
  const theme = activeTheme(u);

  const container = new ContainerBuilder().setAccentColor(theme ? ITEMS[theme].color : COLOR);

  container.addTextDisplayComponents(
    text(
      [
        '## ✏️  Edit your profile',
        notice ? `> ${notice}` : '-# Changes save right away.',
        '',
        `🏷️  **Title**  ·  ${title ? `*${ITEMS[title].titleText}*` : '*none*'}`,
        `🖌️  **Theme**  ·  ${theme ? ITEMS[theme].name.replace(/ Theme$/, '') : '*default*'}`,
        `📝  **Bio**  ·  ${u.profile?.bio ? `"${u.profile.bio}"` : '*not set*'}`,
      ].join('\n')
    )
  );
  container.addSeparatorComponents(gap());

  if (titles.length) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('prof_title')
          .setPlaceholder('Choose a title')
          .addOptions([
            { label: 'No title', value: 'none', emoji: '🚫', default: !title },
            ...titles.slice(0, 24).map((k) => ({ label: ITEMS[k].titleText, value: k, emoji: ITEMS[k].emoji, default: title === k })),
          ])
      )
    );
  }

  if (themes.length) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('prof_theme')
          .setPlaceholder('Choose a theme')
          .addOptions([
            { label: 'Default', value: 'none', emoji: '🔵', default: !theme },
            ...themes.slice(0, 24).map((k) => ({ label: ITEMS[k].name.replace(/ Theme$/, ''), value: k, emoji: ITEMS[k].emoji, default: theme === k })),
          ])
      )
    );
  }

  if (!titles.length || !themes.length) {
    const missing = [!titles.length ? 'titles' : null, !themes.length ? 'themes' : null].filter(Boolean).join(' and ');
    container.addTextDisplayComponents(text(`-# You don't own any ${missing} yet. Buy them in the item shop.`));
  }

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('prof_bio').setLabel('Set Bio').setEmoji('📝').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('prof_me').setLabel('Preview').setEmoji('🪪').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('prof_done').setLabel('Done').setEmoji('✅').setStyle(ButtonStyle.Success)
    )
  );

  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: NO_PINGS };
}

const bioModal = (current) => {
  const input = new TextInputBuilder()
    .setCustomId('bio')
    .setLabel(`A short bio (max ${BIO_MAX} characters)`)
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(BIO_MAX);
  if (current) input.setValue(current);

  return new ModalBuilder()
    .setCustomId('prof_bio_modal')
    .setTitle('Your bio')
    .addComponents(new ActionRowBuilder().addComponents(input));
};

async function handle(interaction) {
  const id = interaction.customId;
  const userId = interaction.user.id;
  const eph = (payload) => ({ ...payload, flags: payload.flags | MessageFlags.Ephemeral });

  if (interaction.isButton()) {
    if (id === 'prof_edit') return interaction.reply(eph(editorPayload(userId)));

    if (id === 'prof_me') {
      const member = interaction.guild ? await interaction.guild.members.fetch(userId).catch(() => null) : null;
      return interaction.reply(eph(profilePayload(interaction.user, member, userId)));
    }

    if (id === 'prof_done') {
      return interaction.update({
        flags: MessageFlags.IsComponentsV2,
        components: [new ContainerBuilder().setAccentColor(COLOR).addTextDisplayComponents(text('✅  Profile saved. See it with `/voidscove profile`.'))],
      });
    }

    if (id === 'prof_bio') {
      return interaction.showModal(bioModal(economy.peek(userId).profile?.bio || ''));
    }
  }

  if (interaction.isStringSelectMenu() && (id === 'prof_title' || id === 'prof_theme')) {
    const u = economy.user(userId);
    const value = interaction.values[0];
    const field = id === 'prof_title' ? 'title' : 'theme';
    const owned = id === 'prof_title' ? u.titles : u.themes;

    if (value !== 'none' && !owned.includes(value)) {
      return interaction.update(editorPayload(userId, '❌ You do not own that.'));
    }

    u.profile = { ...(u.profile || {}), [field]: value === 'none' ? null : value };
    economy.touch();
    return interaction.update(editorPayload(userId, field === 'title' ? '✅ Title updated.' : '✅ Theme updated.'));
  }

  if (interaction.isModalSubmit() && id === 'prof_bio_modal') {
    const bio = interaction.fields.getTextInputValue('bio').replace(/\s+/g, ' ').trim().slice(0, BIO_MAX);
    const u = economy.user(userId);
    u.profile = { ...(u.profile || {}), bio };
    economy.touch();
    return interaction.update(editorPayload(userId, bio ? '✅ Bio saved.' : '🗑️ Bio cleared.'));
  }

  return null;
}

module.exports = { profilePayload, editorPayload, handle };
