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

function profilePayload(user, member, viewerId) {
  const u = economy.peek(user.id);
  const rank = economy.rankOf(user.id);
  const done = ACHIEVEMENTS.filter((a) => u.ach[a.key]).length;
  const name = member?.displayName || user.username;

  const title = activeTitle(u);
  const theme = activeTheme(u);
  const badges = ownedOf(u, 'badges').map((k) => ITEMS[k].emoji);
  const colour = u.equipped && u.colours.includes(u.equipped) && ITEMS[u.equipped] ? shop.roleTag(ITEMS[u.equipped]) : null;

  const head = [];

  // name + title on same line if title exists
  if (title) {
    head.push(`# ${name}`, `\`${ITEMS[title].titleText}\``);
  } else {
    head.push(`# ${name}`);
  }

  // badges as a styled row with spacing
  if (badges.length) {
    head.push('', badges.join(' '));
  }

  // bio with clean blockquote
  if (u.profile?.bio) head.push('', `> *${u.profile.bio}*`);

  const place = (n) => (n ? `  ·  rank **#${n}**` : '');

  const stats = [
    '**— stats —**',
    `> 💰  ${economy.fmt(u.vb)} VB${place(rank.vb)}`,
    `> 🏆  ${done} / ${ACHIEVEMENTS.length} achievements${place(rank.ach)}`,
    `> 💬  ${num(u.msgs)} messages  ·  🔢 ${num(u.counts)} counts`,
  ];

  const extras = [];
  if (colour) extras.push(`> 🎨  ${colour}`);
  if (member?.joinedTimestamp) extras.push(`> 📅  joined <t:${Math.floor(member.joinedTimestamp / 1000)}:D>`);

  const ownedBadges = ownedOf(u, 'badges');
  const ownedTitles = ownedOf(u, 'titles');
  const ownedThemes = ownedOf(u, 'themes');
  const collection = [
    ownedBadges.length ? `${ownedBadges.length} badge${ownedBadges.length === 1 ? '' : 's'}` : null,
    ownedTitles.length ? `${ownedTitles.length} title${ownedTitles.length === 1 ? '' : 's'}` : null,
    ownedThemes.length ? `${ownedThemes.length} theme${ownedThemes.length === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  if (collection.length) extras.push(`> 🗂️  ${collection.join('  ·  ')}`);

  const container = new ContainerBuilder().setAccentColor(theme ? ITEMS[theme].color : COLOR);

  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(head.join('\n')))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(user.displayAvatarURL({ size: 256 })))
  );

  const statsBlock = stats.join('\n');
  const extrasBlock = extras.length ? '\n**— profile —**\n' + extras.join('\n') : '';

  container
    .addSeparatorComponents(gap())
    .addTextDisplayComponents(text(statsBlock + extrasBlock));

  if (viewerId === user.id) {
    container.addSeparatorComponents(gap()).addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('prof_edit').setLabel('Edit Profile').setEmoji('✏️').setStyle(ButtonStyle.Primary)
      )
    );
    container.addTextDisplayComponents(text('-# Buy badges, titles and themes in the Profile tab of `/item shop`.'));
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
        `**Title**  ·  ${title ? `*${ITEMS[title].titleText}*` : '*none*'}`,
        `**Theme**  ·  ${theme ? ITEMS[theme].name.replace(/ Theme$/, '') : '*default*'}`,
        `**Bio**  ·  ${u.profile?.bio ? `"${u.profile.bio}"` : '*not set*'}`,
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
    container.addTextDisplayComponents(text(`-# You don't own any ${missing} yet. Buy them in the Profile tab of \`/item shop\`.`));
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
        components: [new ContainerBuilder().setAccentColor(COLOR).addTextDisplayComponents(text('✅  Profile saved. See it with `/voidscove`.'))],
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
      return interaction.update(editorPayload(userId, 'You do not own that.'));
    }

    u.profile = { ...(u.profile || {}), [field]: value === 'none' ? null : value };
    economy.touch();
    return interaction.update(editorPayload(userId, field === 'title' ? 'Title updated.' : 'Theme updated.'));
  }

  if (interaction.isModalSubmit() && id === 'prof_bio_modal') {
    const bio = interaction.fields.getTextInputValue('bio').replace(/\s+/g, ' ').trim().slice(0, BIO_MAX);
    const u = economy.user(userId);
    u.profile = { ...(u.profile || {}), bio };
    economy.touch();
    return interaction.update(editorPayload(userId, bio ? 'Bio saved.' : 'Bio cleared.'));
  }

  return null;
}

module.exports = { profilePayload, editorPayload, handle };
