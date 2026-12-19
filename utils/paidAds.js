const path = require('path');
const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
  ChannelType,
  PermissionsBitField,
  MessageFlags,
} = require('discord.js');

const createStore = require('./jsonStore');
const { COLOR } = require('./theme');
const { box } = require('./box');
const { getTicketLimitMessage } = require('./ticketManager');

const TICKET_CATEGORY_ID = '1576522384188514615';
const TICKET_ROLE_ID = '1556155185850753126';

const BANNER_NAME = 'voidscove-banner.png';
const BANNER_PATH = path.join(__dirname, '..', 'assets', BANNER_NAME);

const MAX_PER_SECTION = 25;
const ORDER_TTL = 30 * 60 * 1000;

const CLOSE_EMOJI = '<:Emojis_32x32_95:1545306402715598879>';
const CLOSE_REASON_EMOJI = '<:Emojis_32x32_97:1545306211858260039>';

const store = createStore('paidads.json', {});

const DEFAULTS = {
  title: '<:emoji_6:1527321157194223787> VoidsCove - Paid Ad Advertising',
  sections: {
    pings: { title: '<:BellPixel:1576517219930603632> Normal Pings', level: 3 },
    addons: { title: '<:Emojis_32x32_86:1545306133093416962> Add Ons ( pings included )', level: 3 },
    packages: { title: '<:BoxPixel:1576517338042204301> Packages', level: 2 },
    members: {
      title: '<:Emojis_32x32_21:1545312105354362940> Guaranteed Members',
      body: '-# coming soon',
      level: 2,
    },
    payments: {
      title: '<:532883cash:1540697690042663032> Payments',
      body: 'All payments in Aud!\n<:Crypto:1576516870238904441> Can take crypto, bank, ect through fomo',
      level: 2,
    },
  },
  items: [
    { id: 'here', section: 'pings', name: '@here', price: 2 },
    { id: 'role', section: 'pings', name: '<@&1496446108279242762>', price: 3.5 },
    { id: 'everyone', section: 'pings', name: '@everyone', price: 5 },
    { id: 'nbasic', section: 'addons', name: 'nitro basic', price: 5 },
    { id: 'npremium', section: 'addons', name: 'nitro premium', price: 14 },
    { id: 'ownch', section: 'addons', name: 'own channel', price: 0.75, perDay: true },
    {
      id: 'gold',
      section: 'packages',
      name: 'Gold Package',
      price: 25,
      emoji: '<:gold_star:1576517458943152168>',
      included: 'nitro premium, own channel (7 days), @everyonex2 (24h cd)',
    },
    {
      id: 'premium',
      section: 'packages',
      name: 'Premium Package',
      price: 15,
      emoji: '<:Emojis_32x32_84:1545306101782941816>',
      included: 'nitro basic, own channel (7 days), @everyonex1',
    },
  ],
  panel: null,
};

/* ---------- settings ---------- */

function load() {
  const saved = store.get('settings');
  const base = structuredClone(DEFAULTS);
  if (!saved) return base;

  const sections = { ...base.sections };
  for (const key of Object.keys(sections)) {
    sections[key] = { ...sections[key], ...(saved.sections?.[key] || {}) };
  }

  return {
    title: saved.title ?? base.title,
    sections,
    items: Array.isArray(saved.items) ? saved.items : base.items,
    panel: saved.panel || null,
  };
}

function save(settings) {
  store.set('settings', settings);
}

function newId() {
  return `i${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

/* ---------- formatting ---------- */

const money = (n) => `$${Number.isInteger(n) ? n : Number(n).toFixed(2)}`;

function parsePrice(input) {
  let cleaned = String(input || '').replace(/[$\s]/g, '').replace(/aud/i, '');
  cleaned = /^\d+,\d{1,2}$/.test(cleaned) ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!(value >= 0) || value > 100000) return null;
  return value;
}

function plainName(name, guild) {
  return String(name).replace(/<@&(\d+)>/g, (_, id) => `@${guild?.roles?.cache?.get(id)?.name || 'role'}`);
}

function itemLine(item) {
  const label = item.perDay ? `${item.name} (${Number(item.price)}/day)` : item.name;
  return `${money(item.price)} — ${label}`;
}

function itemsOf(settings, section) {
  return settings.items.filter((i) => i.section === section);
}

function parseEmoji(value) {
  const raw = String(value || '').trim();
  if (!raw) return undefined;

  const custom = raw.match(/^<(a?):(\w+):(\d+)>$/);
  if (custom) return { id: custom[3], name: custom[2], animated: Boolean(custom[1]) };

  return /^[^\w\s<>:]{1,8}$/u.test(raw) ? raw : undefined;
}

/* ---------- panel ---------- */

const panelLine = (item) => {
  const label = item.perDay ? `${item.name} (per day)` : item.name;
  return `▸ **${money(item.price)}**  ·  ${label}`;
};

function panelText(settings) {
  const s = settings.sections;
  const heading = (section) => `### ${section.title}`;
  const parts = [`## ${settings.title}\n-# Get your server or product in front of the whole community.`];

  for (const key of ['pings', 'addons']) {
    const lines = itemsOf(settings, key).map(panelLine);
    parts.push([heading(s[key]), ...(lines.length ? lines : ['-# nothing here yet'])].join('\n'));
  }

  const packages = itemsOf(settings, 'packages');
  const packageBlocks = packages.length
    ? packages.map(
        (p) =>
          `**${p.emoji ? `${p.emoji} ` : ''}${p.name}**  ·  **${money(p.price)}**\n> ${p.included}`
      )
    : ['-# nothing here yet'];
  parts.push(`${heading(s.packages)}\n${packageBlocks.join('\n\n')}`);

  parts.push(`${heading(s.members)}\n${s.members.body}`);
  parts.push(`${heading(s.payments)}\n${s.payments.body}`);

  return parts;
}

const banner = () => new AttachmentBuilder(BANNER_PATH, { name: BANNER_NAME });
const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

function bannerGallery() {
  return new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BANNER_NAME}`));
}

const panelLength = (settings) => panelText(settings).reduce((sum, part) => sum + part.length, 0);

function panelPayload(settings = load()) {
  const parts = panelText(settings);
  const container = new ContainerBuilder().setAccentColor(COLOR);

  container.addMediaGalleryComponents(bannerGallery());
  container.addSeparatorComponents(gap());

  let used = 0;
  let first = true;
  for (const part of parts) {
    const block = part.slice(0, 1500);
    used += block.length;
    if (used > 3800) break;
    if (!first) container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents(text(block));
    first = false;
  }

  container.addSeparatorComponents(gap());
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('pad_buy').setLabel('Buy Now').setEmoji('🛒').setStyle(ButtonStyle.Success)
    )
  );

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [container],
    files: [banner()],
    allowedMentions: { parse: [] },
  };
}

async function syncPanel(client) {
  const settings = load();
  if (!settings.panel) return 'not posted';

  try {
    const channel = await client.channels.fetch(settings.panel.channelId);
    const message = await channel.messages.fetch(settings.panel.messageId);
    await message.edit(panelPayload(settings));
    return 'updated';
  } catch (err) {
    console.error('[paid ads] could not update the panel:', err.message);
    return 'failed';
  }
}

async function postPanel(channel) {
  const settings = load();
  const sent = await channel.send(panelPayload(settings));
  settings.panel = { channelId: channel.id, messageId: sent.id };
  save(settings);
  return sent;
}

/* ---------- buying ---------- */

const orders = new Map();

function orderOf(userId) {
  const now = Date.now();
  for (const [id, order] of orders) if (now - order.at > ORDER_TTL) orders.delete(id);

  const order = orders.get(userId);
  if (order) order.at = now;
  return order || null;
}

function startOrder(userId) {
  const order = { items: [], days: null, at: Date.now() };
  orders.set(userId, order);
  return order;
}

function pricing(settings, order) {
  const picked = order.items
    .map((id) => settings.items.find((i) => i.id === id))
    .filter(Boolean);

  const lines = picked.map((item) => {
    if (item.perDay) {
      const days = order.days || 1;
      return { item, cost: item.price * days, text: `${item.name} — ${money(item.price)} × ${days} day${days === 1 ? '' : 's'}` };
    }
    return { item, cost: item.price, text: `${item.name} — ${money(item.price)}` };
  });

  const total = lines.reduce((sum, l) => sum + l.cost, 0);
  return { picked, lines, total: Math.round(total * 100) / 100 };
}

function orderPayload(guild, order, notice = null) {
  const settings = load();
  const { lines, total } = pricing(settings, order);

  const container = new ContainerBuilder().setAccentColor(COLOR);

  container.addTextDisplayComponents(
    text('## 🛒  Build your order\n-# Pick what you want below, then press Open Ticket.')
  );

  if (notice) container.addTextDisplayComponents(text(`> ${notice}`));

  container.addSeparatorComponents(gap());
  container.addTextDisplayComponents(
    text(
      lines.length
        ? `**Your order**\n${lines.map((l) => `• ${plainName(l.text, guild)}`).join('\n')}\n\n**Total: ${money(total)} AUD**`
        : '*Nothing picked yet.*'
    )
  );
  container.addSeparatorComponents(gap());

  const menus = [
    ['pings', 'Pick your pings'],
    ['addons', 'Pick your add ons'],
    ['packages', 'Pick a package'],
  ];

  for (const [section, placeholder] of menus) {
    const items = itemsOf(settings, section).slice(0, MAX_PER_SECTION);
    if (!items.length) continue;

    const menu = new StringSelectMenuBuilder()
      .setCustomId(`pad_sel:${section}`)
      .setPlaceholder(placeholder)
      .setMinValues(0)
      .setMaxValues(items.length)
      .addOptions(
        items.map((item) => {
          const option = {
            label: plainName(item.name, guild).slice(0, 100),
            value: item.id,
            description: `${money(item.price)}${item.perDay ? ' per day' : ''}`,
            default: order.items.includes(item.id),
          };
          const emoji = parseEmoji(item.emoji);
          if (emoji) option.emoji = emoji;
          return option;
        })
      );

    container.addActionRowComponents(new ActionRowBuilder().addComponents(menu));
  }

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('pad_open').setLabel('Open Ticket').setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(!lines.length),
      new ButtonBuilder().setCustomId('pad_clear').setLabel('Clear').setEmoji('🗑️').setStyle(ButtonStyle.Secondary)
    )
  );

  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

function daysModal() {
  return new ModalBuilder()
    .setCustomId('pad_days')
    .setTitle('Own channel')
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('days')
          .setLabel('How many days do you want it for?')
          .setPlaceholder('1 to 90')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(3)
      )
    );
}

const priv = (payload) => ({ ...payload, flags: (payload.flags || 0) | MessageFlags.Ephemeral });

async function ticketLimit(interaction) {
  const message = getTicketLimitMessage(interaction.guild, interaction.user.id);
  if (message) {
    await interaction.reply({ content: message, flags: MessageFlags.Ephemeral });
    return true;
  }
  return false;
}

async function startBuying(interaction) {
  if (await ticketLimit(interaction)) return;

  const order = startOrder(interaction.user.id);
  return interaction.reply(priv(orderPayload(interaction.guild, order)));
}

async function createAdTicket(interaction, order) {
  const guild = interaction.guild;
  const user = interaction.user;
  const settings = load();
  const { lines, total } = pricing(settings, order);

  if (!lines.length) {
    return interaction.editReply(box('❌ Those options are no longer available. Press Buy Now again.'));
  }

  const limit = getTicketLimitMessage(guild, user.id);
  if (limit) return interaction.editReply(box(`❌ ${limit}`));

  const safeName = user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20) || 'user';

  const allow = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.SendMessages,
    PermissionsBitField.Flags.ReadMessageHistory,
    PermissionsBitField.Flags.AttachFiles,
    PermissionsBitField.Flags.EmbedLinks,
  ];

  const channelOptions = {
    name: `paid-ad-${safeName}`.slice(0, 100),
    type: ChannelType.GuildText,
    topic: `custom_ticket|${user.id}|${TICKET_ROLE_ID}`,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: user.id, allow },
      {
        id: TICKET_ROLE_ID,
        allow: [...allow, PermissionsBitField.Flags.ManageMessages],
      },
      {
        id: interaction.client.user.id,
        allow: [...allow, PermissionsBitField.Flags.ManageChannels, PermissionsBitField.Flags.ManageMessages],
      },
    ],
  };

  const parent = await guild.channels.fetch(TICKET_CATEGORY_ID).catch(() => null);
  if (parent && parent.type === ChannelType.GuildCategory) channelOptions.parent = TICKET_CATEGORY_ID;
  else console.warn(`[paid ads] category ${TICKET_CATEGORY_ID} not found, creating the ticket at the server root.`);

  try {
    const channel = await guild.channels.create(channelOptions);

    await channel.send({
      content: `${user} <@&${TICKET_ROLE_ID}>`,
      allowedMentions: { users: [user.id], roles: [TICKET_ROLE_ID] },
    });

    const orderLines = lines.map((l) => `▸ ${l.text}`).join('\n');

    const container = new ContainerBuilder().setAccentColor(0x1f5c3a);
    container.addMediaGalleryComponents(bannerGallery());
    container.addSeparatorComponents(gap());
    container.addTextDisplayComponents(
      text(`## 📣  Paid Ad Request\n**Ticket opener:** ${user}\n-# A staff member will be with you shortly.`)
    );
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents(text(`### 🛒  Order\n${orderLines}\n\n**Total: ${money(total)} AUD**`));
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents(text(`### ${settings.sections.payments.title}\n${settings.sections.payments.body}`));
    container.addSeparatorComponents(gap());
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('ticket_close').setLabel('Close').setEmoji(CLOSE_EMOJI).setStyle(ButtonStyle.Danger)
      )
    );

    await channel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [container],
      files: [banner()],
      allowedMentions: { parse: [] },
    });

    orders.delete(user.id);
    return interaction.editReply(box(`✅ Your ticket is ready: ${channel}`));
  } catch (err) {
    console.error('[paid ads] could not create the ticket:', err);
    return interaction.editReply(box('❌ Something went wrong creating your ticket. Please contact staff.'));
  }
}

async function handleBuy(interaction) {
  const id = interaction.customId;

  if (id === 'pad_buy') return startBuying(interaction);

  const order = orderOf(interaction.user.id);
  const expired = () =>
    interaction.reply({
      ...box('⌛ That order timed out. Press **Buy Now** again.'),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });

  if (interaction.isStringSelectMenu() && id.startsWith('pad_sel:')) {
    if (!order) return expired();

    const section = id.split(':')[1];
    const settings = load();
    const inSection = new Set(itemsOf(settings, section).map((i) => i.id));

    order.items = order.items.filter((itemId) => !inSection.has(itemId));
    order.items.push(...interaction.values.filter((v) => inSection.has(v)));

    return interaction.update(orderPayload(interaction.guild, order));
  }

  if (interaction.isButton() && id === 'pad_clear') {
    if (!order) return expired();
    order.items = [];
    order.days = null;
    return interaction.update(orderPayload(interaction.guild, order));
  }

  if (interaction.isButton() && id === 'pad_open') {
    if (!order) return expired();

    const settings = load();
    const { picked } = pricing(settings, order);
    if (!picked.length) return interaction.update(orderPayload(interaction.guild, order, 'Pick at least one thing first.'));

    if (picked.some((i) => i.perDay) && !order.days) return interaction.showModal(daysModal());

    await interaction.deferUpdate();
    return createAdTicket(interaction, order);
  }

  if (interaction.isModalSubmit() && id === 'pad_days') {
    if (!order) return expired();

    const days = Number(interaction.fields.getTextInputValue('days').trim());
    if (!Number.isInteger(days) || days < 1 || days > 90) {
      return interaction.reply({ content: 'Days must be a whole number from 1 to 90.', flags: MessageFlags.Ephemeral });
    }

    order.days = days;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    return createAdTicket(interaction, order);
  }

  return null;
}

module.exports = {
  TICKET_CATEGORY_ID,
  TICKET_ROLE_ID,
  MAX_PER_SECTION,
  load,
  save,
  newId,
  money,
  parsePrice,
  parseEmoji,
  plainName,
  itemLine,
  itemsOf,
  panelText,
  panelLength,
  panelPayload,
  syncPanel,
  postPanel,
  pricing,
  handleBuy,
};
