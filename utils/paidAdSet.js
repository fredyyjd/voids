// utils/paidAdSet.js — /paidadset wizard + active ad dashboard
// Lang: Node.js / discord.js v14   Target: voids gaming-bot
//
// Flow (all ephemeral, state in Map — clears on restart):
//   home  → see active ads + "New Ad" button
//   new   → channel name → pings (type + count) → schedule (per ping) → duration → nitro → preview → send
//   edit  → click active ad → edit pings/schedule/duration/nitro

const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionsBitField,
  MessageFlags,
  EmbedBuilder,
} = require('discord.js');

const { COLOR } = require('./theme');
const {
  loadGiveaways,
  saveGiveaways,
  buildGiveawayEmbed,
  buildJoinRow,
  scheduleGiveaway,
  parseDuration,
  formatDuration,
} = require('./giveawayManager');
const createStore = require('./jsonStore');

const ALLOWED_ROLE = '1556155185850753126';
const AD_CATEGORY  = '1576527937765769348';
const ALT_CATEGORY = '1495025134652625047';
const MEMBER_ROLE  = '1496446108279242762';

const pingLabel = (type) =>
  type === 'none' ? 'No ping' : type === 'everyone' ? '@everyone' : type === 'member' ? '@member' : '@here';
const categoryLabel = (id) => (id === ALT_CATEGORY ? 'Second category' : 'Normal category');

const adStore = createStore('paidAds_active.json', {});

// ─── session store ────────────────────────────────────────────────────────────
const sessions = new Map(); // userId → draft

function fresh() {
  return {
    channelName: '',
    pings: [],       // { type: 'everyone'|'here'|'member'|'none', count: number }[]
    schedule: [],    // { offsetMs: number }|null[] — parallel to pings
    channelDays: 7,
    categoryId: AD_CATEGORY,
    nitro: null,     // { prize, durationMs, winners }
    _pingType: 'everyone',
    _pingCount: 1,
    editingAdId: null, // set when editing an existing ad
  };
}

const getS  = (uid) => sessions.get(uid) || fresh();
const setS  = (uid, d) => sessions.set(uid, d);
const clearS = (uid) => sessions.delete(uid);

// ─── ui helpers ───────────────────────────────────────────────────────────────
const text    = (s) => new TextDisplayBuilder().setContent(String(s).slice(0, 3800));
const gap     = ()  => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const divider = ()  => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Large).setDivider(true);
const row     = (...c) => new ActionRowBuilder().addComponents(...c);
const btn     = (id, label, style = ButtonStyle.Secondary, emoji = null) => {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  if (emoji) b.setEmoji(emoji);
  return b;
};

function frame(title, notice, build) {
  const c = new ContainerBuilder().setAccentColor(COLOR);
  c.addTextDisplayComponents(text(`## ${title}`));
  if (notice) c.addTextDisplayComponents(text(`> ${notice}`));
  c.addSeparatorComponents(gap());
  build(c);
  return { flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral, components: [c] };
}

function fmtMs(ms) {
  if (!ms) return 'immediately';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (m === 0) return `${h}h`;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function draftSummary(d) {
  const lines = [
    `**Channel:** \`${d.channelName || '—'}\``,
    `**Category:** ${categoryLabel(d.categoryId)}`,
    `**Duration:** ${d.channelDays} day${d.channelDays === 1 ? '' : 's'}`,
  ];
  if (d.pings.length) {
    lines.push('', '**Pings:**');
    d.pings.forEach((p, i) => {
      const sched = d.schedule[i];
      const mention = pingLabel(p.type);
      lines.push(`> ${mention} × ${p.count}  —  +${fmtMs(sched?.offsetMs ?? null)}`);
    });
  } else {
    lines.push('', '**Pings:** none');
  }
  if (d.nitro) {
    lines.push('', `**Nitro GW:** ${d.nitro.prize}  ·  ${fmtMs(d.nitro.durationMs)}  ·  ${d.nitro.winners} winner${d.nitro.winners === 1 ? '' : 's'}`);
  } else {
    lines.push('', '**Nitro GW:** none');
  }
  return lines.join('\n');
}

// ─── active ads helpers ───────────────────────────────────────────────────────
function saveAd(id, data) { adStore.set(id, data); }
function deleteAd(id)     { adStore.delete(id); }
function allAds()         { return adStore.all(); }

// ─── step payloads ────────────────────────────────────────────────────────────

function homePayload(guild, notice = null) {
  const ads = Object.entries(allAds());

  return frame('📣  Paid Ads', notice, (c) => {
    if (!ads.length) {
      c.addTextDisplayComponents(text('No active paid ads right now.'));
    } else {
      c.addTextDisplayComponents(text(`**${ads.length} active ad${ads.length === 1 ? '' : 's'}**`));
      c.addSeparatorComponents(gap());

      // Show ads as select menu if >1, otherwise just a button each
      const adLines = ads.map(([id, ad]) => {
        const ch = guild?.channels.cache.get(ad.channelId);
        const expires = ad.expiresAt ? `<t:${Math.floor(ad.expiresAt / 1000)}:R>` : '—';
        return `> **${ch ? `#${ch.name}` : ad.channelName}**  ·  expires ${expires}`;
      }).join('\n');
      c.addTextDisplayComponents(text(adLines));
      c.addSeparatorComponents(gap());

      if (ads.length <= 5) {
        // Individual edit buttons
        for (const [id, ad] of ads) {
          const ch = guild?.channels.cache.get(ad.channelId);
          const name = ch ? `#${ch.name}` : ad.channelName;
          c.addActionRowComponents(row(
            btn(`pas_edit:${id}`, `Edit — ${name}`.slice(0, 80), ButtonStyle.Secondary, '✏️'),
          ));
        }
      } else {
        // Select menu for more than 5
        c.addActionRowComponents(row(
          new StringSelectMenuBuilder()
            .setCustomId('pas_edit_select')
            .setPlaceholder('Select an ad to edit…')
            .addOptions(ads.slice(0, 25).map(([id, ad]) => {
              const ch = guild?.channels.cache.get(ad.channelId);
              return { label: ch ? `#${ch.name}` : ad.channelName, value: id };
            }))
        ));
      }
    }

    c.addSeparatorComponents(divider());
    c.addActionRowComponents(row(
      btn('pas_new', 'New Paid Ad', ButtonStyle.Success, '➕'),
    ));
  });
}

function nameModal() {
  return new ModalBuilder()
    .setCustomId('pas_name_modal')
    .setTitle('Channel name')
    .addComponents(row(
      new TextInputBuilder()
        .setCustomId('name')
        .setLabel('Channel name (no spaces, use dashes)')
        .setPlaceholder('e.g. voidscove-ad')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(80)
    ));
}

function pingsPayload(d, notice = null) {
  return frame('🔔  Pings', notice, (c) => {
    c.addTextDisplayComponents(text(
      `**Channel:** \`${d.channelName}\`\n\n` +
      'Pick ping type and count, then press **Add Ping**. Up to 5 slots.'
    ));

    if (d.pings.length) {
      const lines = d.pings.map((p, i) => {
        const mention = pingLabel(p.type);
        return `${i + 1}. ${mention} × ${p.count}`;
      });
      c.addSeparatorComponents(gap());
      c.addTextDisplayComponents(text('**Added so far:**\n' + lines.join('\n')));
    }

    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      new StringSelectMenuBuilder()
        .setCustomId('pas_ping_type')
        .setPlaceholder(`Type: ${pingLabel(d._pingType)}`)
        .addOptions([
          { label: '@everyone', value: 'everyone', emoji: '📢' },
          { label: '@here',     value: 'here',     emoji: '🔔' },
          { label: '@member',   value: 'member',   emoji: '👥' },
          { label: 'No ping',   value: 'none',     emoji: '🔕' },
        ].map((o) => ({ ...o, default: o.value === (d._pingType || 'everyone') })))
    ));
    c.addActionRowComponents(row(
      new StringSelectMenuBuilder()
        .setCustomId('pas_ping_count')
        .setPlaceholder(`Count: ${d._pingCount}×`)
        .addOptions([1, 2, 3, 4, 5].map((n) => ({ label: `${n}×`, value: String(n), default: n === (d._pingCount || 1) })))
    ));
    c.addActionRowComponents(row(
      new StringSelectMenuBuilder()
        .setCustomId('pas_category')
        .setPlaceholder(`Channel goes in: ${categoryLabel(d.categoryId)}`)
        .addOptions([
          { label: 'Normal category', value: AD_CATEGORY,  emoji: '📁', default: d.categoryId !== ALT_CATEGORY },
          { label: 'Second category', value: ALT_CATEGORY, emoji: '🗂️', default: d.categoryId === ALT_CATEGORY },
        ])
    ));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      btn('pas_ping_add',  'Add Ping',        ButtonStyle.Primary,   '➕'),
      btn('pas_ping_done', 'Done with Pings', ButtonStyle.Success,   '✅'),
      btn('pas_back_home', 'Back',            ButtonStyle.Secondary, '◀️'),
    ));
  });
}

function schedulePayload(d, idx, notice = null) {
  const p = d.pings[idx];
  const mention = pingLabel(p.type);
  const done = d.schedule.filter(Boolean).length;

  return frame('⏱️  Schedule', notice, (c) => {
    c.addTextDisplayComponents(text(
      `**Ping ${idx + 1} / ${d.pings.length}:** ${mention} × ${p.count}\n` +
      `**${done} / ${d.pings.length}** scheduled\n\n` +
      'When should this ping send, relative to channel going live?\n' +
      '`0h` = immediately · `24h` · `1h 30m`'
    ));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      btn(`pas_sched_set:${idx}`, 'Set Time', ButtonStyle.Primary, '⏰'),
    ));
  });
}

function scheduleModal(idx, current = '') {
  return new ModalBuilder()
    .setCustomId(`pas_sched_modal:${idx}`)
    .setTitle(`Ping ${idx + 1} — when does it send?`)
    .addComponents(row(
      new TextInputBuilder()
        .setCustomId('offset')
        .setLabel('Offset from go-live (e.g. 0h, 24h, 1h 30m)')
        .setPlaceholder('0h')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(20)
        .setValue(current)
    ));
}

function durationPayload(d, notice = null) {
  return frame('📅  Duration', notice, (c) => {
    c.addTextDisplayComponents(text(
      draftSummary(d) + '\n\n**How long should the channel last?**'
    ));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      new StringSelectMenuBuilder()
        .setCustomId('pas_duration')
        .setPlaceholder(`Current: ${d.channelDays} day${d.channelDays === 1 ? '' : 's'}`)
        .addOptions([1, 3, 5, 7, 14, 30].map((n) => ({ label: `${n} day${n === 1 ? '' : 's'}`, value: String(n), default: n === d.channelDays })))
    ));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      btn('pas_step_nitro',  'Next → Nitro',  ButtonStyle.Success,   '🎁'),
      btn('pas_back_sched0', 'Back',          ButtonStyle.Secondary, '◀️'),
    ));
  });
}

function nitroPayload(d, notice = null) {
  const nitroLine = d.nitro
    ? `**Nitro GW:** ${d.nitro.prize}  ·  ${fmtMs(d.nitro.durationMs)}  ·  ${d.nitro.winners} winner${d.nitro.winners === 1 ? '' : 's'}`
    : '**Nitro GW:** none';

  return frame('🎁  Nitro Giveaway', notice, (c) => {
    c.addTextDisplayComponents(text(nitroLine + '\n\nOptionally attach a nitro giveaway that posts when the channel goes live.'));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      btn('pas_nitro_set', d.nitro ? '✏️ Edit' : '✨ Set up', ButtonStyle.Primary),
      ...(d.nitro ? [btn('pas_nitro_remove', 'Remove', ButtonStyle.Danger, '🗑️')] : []),
    ));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      btn('pas_step_preview',  'Next → Preview', ButtonStyle.Success,   '✅'),
      btn('pas_back_duration', 'Back',           ButtonStyle.Secondary, '◀️'),
    ));
  });
}

function nitroModal(d) {
  return new ModalBuilder()
    .setCustomId('pas_nitro_modal')
    .setTitle('Nitro Giveaway')
    .addComponents(
      row(new TextInputBuilder().setCustomId('prize').setLabel('Prize label').setPlaceholder('Discord Nitro 1 Month').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100).setValue(d.nitro?.prize || '')),
      row(new TextInputBuilder().setCustomId('duration').setLabel('Duration (e.g. 7d, 24h)').setPlaceholder('7d').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(20).setValue(d.nitro ? fmtMs(d.nitro.durationMs) : '')),
      row(new TextInputBuilder().setCustomId('winners').setLabel('Number of winners').setPlaceholder('1').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(2).setValue(d.nitro ? String(d.nitro.winners) : '1')),
    );
}

function previewPayload(d, notice = null) {
  const ready = d.channelName && d.pings.length && d.schedule.every(Boolean);
  return frame('👁️  Preview', notice, (c) => {
    c.addTextDisplayComponents(text(draftSummary(d)));
    if (!ready) {
      c.addSeparatorComponents(gap());
      c.addTextDisplayComponents(text('⚠️  Missing info — go back and fill everything in.'));
    }
    c.addSeparatorComponents(divider());
    c.addActionRowComponents(row(
      btn('pas_send',       '🚀  Send It',  ButtonStyle.Success).setDisabled(!ready),
      btn('pas_back_nitro', 'Back',         ButtonStyle.Secondary, '◀️'),
      btn('pas_cancel',     'Cancel',       ButtonStyle.Danger,    '✖️'),
    ));
  });
}

// Edit existing ad payload
function editAdPayload(adId, ad, guild, notice = null) {
  const ch = guild?.channels.cache.get(ad.channelId);
  const name = ch ? `#${ch.name}` : ad.channelName;
  const expires = ad.expiresAt ? `<t:${Math.floor(ad.expiresAt / 1000)}:R>` : '—';

  const pingLines = (ad.pings || []).map((p, i) => {
    const mention = pingLabel(p.type);
    const sched = ad.schedule?.[i];
    return `> ${mention} × ${p.count}  —  +${fmtMs(sched?.offsetMs ?? null)}`;
  }).join('\n') || '> none';

  return frame(`✏️  Edit Ad — ${name}`, notice, (c) => {
    c.addTextDisplayComponents(text(
      `**Channel:** ${ch ? ch.toString() : name}\n` +
      `**Expires:** ${expires}\n\n` +
      `**Pings:**\n${pingLines}`
    ));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      btn(`pas_edit_pings:${adId}`,    'Edit Pings',    ButtonStyle.Primary,   '🔔'),
      btn(`pas_edit_sched:${adId}`,    'Edit Schedule', ButtonStyle.Primary,   '⏱️'),
      btn(`pas_edit_duration:${adId}`, 'Edit Duration', ButtonStyle.Primary,   '📅'),
    ));
    c.addSeparatorComponents(gap());
    c.addActionRowComponents(row(
      btn(`pas_delete_ad:${adId}`, 'Delete Ad', ButtonStyle.Danger,     '🗑️'),
      btn('pas_back_home',         'Back',      ButtonStyle.Secondary,  '◀️'),
    ));
  });
}

// ─── send / apply logic ───────────────────────────────────────────────────────

async function sendAd(interaction, d) {
  const guild  = interaction.guild;
  const client = interaction.client;
  const user   = interaction.user;

  const perms = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.SendMessages,
    PermissionsBitField.Flags.ReadMessageHistory,
    PermissionsBitField.Flags.AttachFiles,
    PermissionsBitField.Flags.EmbedLinks,
  ];

  let channel;
  try {
    channel = await guild.channels.create({
      name: d.channelName.slice(0, 100),
      type: ChannelType.GuildText,
      parent: d.categoryId || AD_CATEGORY,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, allow: [PermissionsBitField.Flags.ViewChannel], deny: [PermissionsBitField.Flags.SendMessages] },
        { id: ALLOWED_ROLE, allow: [...perms, PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.ManageChannels] },
        { id: client.user.id, allow: [...perms, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ManageMessages] },
      ],
    });
  } catch (err) {
    console.error('[paidadset] channel create:', err);
    return interaction.editReply({ content: '❌ Could not create the channel. Check I have Manage Channels in that category.', flags: MessageFlags.Ephemeral });
  }

  const now      = Date.now();
  const expiresAt = now + d.channelDays * 86400000;
  const adId     = channel.id;

  // Store scheduled ping timeouts so we can cancel on edit
  const pingTimers = [];

  for (let i = 0; i < d.pings.length; i++) {
    const p     = d.pings[i];
    const delay = d.schedule[i]?.offsetMs ?? 0;
    const mention = p.type === 'everyone' ? '@everyone' : p.type === 'here' ? '@here' : p.type === 'member' ? `<@&${MEMBER_ROLE}>` : null;
    const allowed = p.type === 'member' ? { roles: [MEMBER_ROLE] } : { parse: [p.type === 'everyone' ? 'everyone' : 'here'] };

    for (let n = 0; n < p.count; n++) {
      const t = setTimeout(async () => {
        try {
          if (mention) {
            await channel.send({ content: mention, allowedMentions: allowed });
          } else {
            await channel.send({ content: `📢 Ad post`, allowedMentions: { parse: [] } });
          }
        } catch {}
      }, delay + n * 500);
      pingTimers.push(t);
    }
  }

  // Channel auto-delete
  setTimeout(async () => {
    try {
      const ch = await guild.channels.fetch(adId).catch(() => null);
      if (ch) await ch.delete('Paid ad expired');
    } catch {}
    deleteAd(adId);
  }, expiresAt - now);

  // Nitro GW
  if (d.nitro) {
    try {
      const gwData = {
        type: 'giveaway',
        prize: d.nitro.prize,
        description: null,
        winnerCount: d.nitro.winners,
        claimMs: null,
        startedAt: now,
        endTimestamp: now + d.nitro.durationMs,
        channelId: channel.id,
        guildId: guild.id,
        hostId: user.id,
        hostName: interaction.member?.displayName || user.username,
        hostAvatar: user.displayAvatarURL(),
        entrants: [],
        ended: false,
      };
      const gwMsg = await channel.send({
        embeds: [buildGiveawayEmbed(gwData)],
        components: [buildJoinRow(0)],
      });
      const gws = loadGiveaways();
      gws[gwMsg.id] = gwData;
      saveGiveaways(gws);
      scheduleGiveaway(client, gwMsg.id, d.nitro.durationMs);
    } catch (err) {
      console.error('[paidadset] nitro gw:', err);
    }
  }

  // Save ad record
  saveAd(adId, {
    channelId: adId,
    channelName: d.channelName,
    pings: d.pings,
    schedule: d.schedule,
    categoryId: d.categoryId || AD_CATEGORY,
    channelDays: d.channelDays,
    nitro: d.nitro,
    expiresAt,
    createdBy: user.id,
  });

  clearS(user.id);

  return interaction.editReply({
    content: `✅ Done! ${channel} goes live now. Auto-deletes in **${d.channelDays} day${d.channelDays === 1 ? '' : 's'}**.`,
    flags: MessageFlags.Ephemeral,
  });
}

// ─── interaction router ───────────────────────────────────────────────────────

async function handle(interaction) {
  const id     = interaction.customId;
  const userId = interaction.user.id;
  const guild  = interaction.guild;

  if (!interaction.member.roles.cache.has(ALLOWED_ROLE)) {
    return interaction.reply({ content: "You don't have permission.", flags: MessageFlags.Ephemeral });
  }

  const eph = { flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral };

  if (interaction.isButton()) {
    const d = getS(userId);

    if (id === 'pas_new') {
      setS(userId, fresh());
      return interaction.showModal(nameModal());
    }

    if (id === 'pas_back_home') {
      return interaction.update({ ...homePayload(guild), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (id.startsWith('pas_edit:')) {
      const adId = id.split(':')[1];
      const ad   = adStore.get(adId);
      if (!ad) return interaction.update({ ...homePayload(guild, 'That ad no longer exists.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      return interaction.update({ ...editAdPayload(adId, ad, guild), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (id.startsWith('pas_delete_ad:')) {
      const adId = id.split(':')[1];
      const ad   = adStore.get(adId);
      if (ad) {
        deleteAd(adId);
        try {
          const ch = await guild.channels.fetch(adId).catch(() => null);
          if (ch) await ch.delete('Paid ad deleted by staff');
        } catch {}
      }
      return interaction.update({ ...homePayload(guild, 'Ad deleted.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (id.startsWith('pas_edit_pings:')) {
      const adId = id.split(':')[1];
      const ad   = adStore.get(adId);
      if (!ad) return interaction.update({ ...homePayload(guild, 'Ad not found.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      const draft = { ...fresh(), ...ad, editingAdId: adId };
      draft.pings = [];
      draft.schedule = [];
      setS(userId, draft);
      return interaction.update({ ...pingsPayload(draft), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (id.startsWith('pas_edit_sched:')) {
      const adId = id.split(':')[1];
      const ad   = adStore.get(adId);
      if (!ad || !ad.pings?.length) return interaction.update({ ...homePayload(guild, 'No pings to reschedule.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      const draft = { ...fresh(), ...ad, editingAdId: adId };
      setS(userId, draft);
      return interaction.update({ ...schedulePayload(draft, 0, 'Editing existing schedule.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (id.startsWith('pas_edit_duration:')) {
      const adId = id.split(':')[1];
      const ad   = adStore.get(adId);
      if (!ad) return interaction.update({ ...homePayload(guild, 'Ad not found.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      const draft = { ...fresh(), ...ad, editingAdId: adId };
      setS(userId, draft);
      return interaction.update({ ...durationPayload(draft), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (id === 'pas_ping_add') {
      if (d.pings.length >= 5) return interaction.update({ ...pingsPayload(d, 'Max 5 pings.'), ...eph });
      const type  = d._pingType  || 'everyone';
      const count = d._pingCount || 1;
      d.pings.push({ type, count });
      d.schedule.push(null);
      setS(userId, d);
      return interaction.update({ ...pingsPayload(d, `Added ${pingLabel(type)} × ${count}.`), ...eph });
    }

    if (id === 'pas_ping_done') {
      // Nothing added yet: use what is picked in the dropdowns right now.
      if (!d.pings.length) {
        d.pings.push({ type: d._pingType || 'everyone', count: d._pingCount || 1 });
        d.schedule.push(null);
      }

      // One set time per ping: 2x @member + 3x @everyone = 5 set times.
      d.pings = d.pings.flatMap((p) => Array.from({ length: p.count }, () => ({ type: p.type, count: 1 })));
      d.schedule = d.pings.map(() => null);
      setS(userId, d);
      return interaction.update({ ...schedulePayload(d, 0), ...eph });
    }

    if (id.startsWith('pas_sched_set:')) {
      const idx = parseInt(id.split(':')[1], 10);
      const cur = d.schedule[idx]?.offsetMs;
      return interaction.showModal(scheduleModal(idx, cur !== undefined ? fmtMs(cur) : ''));
    }

    if (id === 'pas_step_nitro') {
      setS(userId, d);
      return interaction.update({ ...nitroPayload(d), ...eph });
    }

    if (id === 'pas_back_sched0') {
      const idx = d.pings.length ? 0 : 0;
      return interaction.update({ ...schedulePayload(d, idx), ...eph });
    }

    if (id === 'pas_nitro_set')    return interaction.showModal(nitroModal(d));

    if (id === 'pas_nitro_remove') {
      const updated = { ...d, nitro: null };
      setS(userId, updated);
      return interaction.update({ ...nitroPayload(updated, 'Nitro GW removed.'), ...eph });
    }

    if (id === 'pas_step_preview') {
      setS(userId, d);
      return interaction.update({ ...previewPayload(d), ...eph });
    }

    if (id === 'pas_back_nitro')    return interaction.update({ ...nitroPayload(d), ...eph });
    if (id === 'pas_back_duration') return interaction.update({ ...durationPayload(d), ...eph });

    if (id === 'pas_send') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      return sendAd(interaction, d);
    }

    if (id === 'pas_cancel') {
      clearS(userId);
      return interaction.update({ content: 'Cancelled.', components: [], flags: MessageFlags.Ephemeral });
    }
  }

  if (interaction.isStringSelectMenu()) {
    const d = getS(userId);

    if (id === 'pas_edit_select') {
      const adId = interaction.values[0];
      const ad   = adStore.get(adId);
      if (!ad) return interaction.update({ ...homePayload(guild, 'Ad not found.'), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
      return interaction.update({ ...editAdPayload(adId, ad, guild), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (id === 'pas_ping_type') {
      setS(userId, { ...d, _pingType: interaction.values[0] });
      return interaction.update({ ...pingsPayload({ ...d, _pingType: interaction.values[0] }), ...eph });
    }

    if (id === 'pas_ping_count') {
      setS(userId, { ...d, _pingCount: parseInt(interaction.values[0], 10) });
      return interaction.update({ ...pingsPayload({ ...d, _pingCount: parseInt(interaction.values[0], 10) }), ...eph });
    }

    if (id === 'pas_category') {
      const updated = { ...d, categoryId: interaction.values[0] === ALT_CATEGORY ? ALT_CATEGORY : AD_CATEGORY };
      setS(userId, updated);
      return interaction.update({ ...pingsPayload(updated), ...eph });
    }

    if (id === 'pas_duration') {
      const days = parseInt(interaction.values[0], 10);
      setS(userId, { ...d, channelDays: days });
      return interaction.update({ ...durationPayload({ ...d, channelDays: days }, `Duration set to ${days} day${days === 1 ? '' : 's'}.`), ...eph });
    }
  }

  if (interaction.isModalSubmit()) {
    const d = getS(userId);

    if (id === 'pas_name_modal') {
      const raw  = interaction.fields.getTextInputValue('name').trim();
      const name = raw.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '').slice(0, 80) || 'paid-ad';
      const updated = { ...d, channelName: name };
      setS(userId, updated);
      return interaction.reply({ ...pingsPayload(updated), ...eph });
    }

    if (id.startsWith('pas_sched_modal:')) {
      const idx    = parseInt(id.split(':')[1], 10);
      const rawOff = interaction.fields.getTextInputValue('offset').trim();
      const offMs  = (rawOff === '0' || rawOff === '0h' || rawOff === '0m') ? 0 : parseDuration(rawOff);

      if (offMs === null) {
        return interaction.reply({ ...schedulePayload(d, idx, 'Invalid — use `0h`, `24h`, `1h 30m`.'), ...eph });
      }

      d.schedule[idx] = { offsetMs: offMs };
      setS(userId, d);

      // If editing existing ad, save and go back to edit view
      if (d.editingAdId) {
        const ad = adStore.get(d.editingAdId);
        if (ad) {
          ad.schedule = d.schedule;
          ad.pings = d.pings;
          saveAd(d.editingAdId, ad);
        }
        const nextNull = d.schedule.findIndex((s) => s === null);
        if (nextNull !== -1) return interaction.reply({ ...schedulePayload(d, nextNull, `Ping ${idx + 1} set to +${fmtMs(offMs)}.`), ...eph });
        return interaction.reply({ ...editAdPayload(d.editingAdId, adStore.get(d.editingAdId), guild, 'Schedule updated.'), ...eph });
      }

      const nextNull = d.schedule.findIndex((s) => s === null);
      if (nextNull !== -1) return interaction.reply({ ...schedulePayload(d, nextNull, `Ping ${idx + 1} set to +${fmtMs(offMs)}.`), ...eph });
      return interaction.reply({ ...durationPayload(d, 'All pings scheduled!'), ...eph });
    }

    if (id === 'pas_nitro_modal') {
      const prize      = interaction.fields.getTextInputValue('prize').trim();
      const durRaw     = interaction.fields.getTextInputValue('duration').trim();
      const winRaw     = interaction.fields.getTextInputValue('winners').trim();
      const durationMs = parseDuration(durRaw);
      const winners    = parseInt(winRaw, 10);

      if (!durationMs) return interaction.reply({ ...nitroPayload(d, 'Invalid duration — use `7d`, `24h`.'), ...eph });
      if (!Number.isInteger(winners) || winners < 1 || winners > 20) return interaction.reply({ ...nitroPayload(d, 'Winners must be 1–20.'), ...eph });

      const updated = { ...d, nitro: { prize, durationMs, winners } };
      setS(userId, updated);
      return interaction.reply({ ...nitroPayload(updated, 'Nitro GW set!'), ...eph });
    }
  }
}

module.exports = { homePayload, handle };
