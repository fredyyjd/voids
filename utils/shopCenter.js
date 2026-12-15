const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');
const economy = require('./economy');
const { vbox: box, priv } = require('./box');
const vcTheme = require('./vcTheme');
const settings = require('./vcSettings');
const vbLog = require('./vbLog');
const cfg = require('./voidscoveConfig');
const { ITEMS, MAX_SHOP_PRICE, MAX_CUSTOM_ITEMS } = require('./economyConfig');
const { giveableKeys, menuChunks, visibleKeys, itemLabel, targetName, priceOf, saleLine } = require('./shopItems');
const { needsAmount, maxAmount, giveItem } = require('./shopGive');
const { hasMaxPerms } = require('./permissions');

const EPHEMERAL = MessageFlags.Ephemeral;
const MAX_DISCOUNTS = 20;

const picks = new Map();

const SALE_TARGETS = [
  { label: 'Everything in the shop', value: 'all', emoji: '🛒' },
  { label: 'All name colours', value: 'cat:colour', emoji: '🎨' },
  { label: 'All perks', value: 'cat:perk', emoji: '🎁' },
  { label: 'All features', value: 'cat:feature', emoji: '✨' },
  { label: 'All roles', value: 'cat:role', emoji: '👑' },
  { label: 'All profile items', value: 'cat:profile', emoji: '🪪' },
  { label: 'All discount codes', value: 'cat:discount', emoji: '🎟️' },
  { label: 'The VoidsCove section', value: 'cat:vc', emoji: '🏦' },
];

const HOLIDAY_SALES = [
  { key: 'christmas', label: 'Christmas Sale', emoji: '🎄', percent: 25, hours: 72, theme: 'christmas' },
  { key: 'halloween', label: 'Halloween Sale', emoji: '🎃', percent: 20, hours: 72, theme: 'halloween' },
  { key: 'blackfriday', label: 'Black Friday', emoji: '🖤', percent: 30, hours: 48, theme: 'blackfriday' },
  { key: 'newyear', label: 'New Year Sale', emoji: '🎆', percent: 20, hours: 48, theme: 'newyear' },
  { key: 'valentines', label: "Valentine's Sale", emoji: '💘', percent: 15, hours: 48, theme: 'valentines' },
  { key: 'easter', label: 'Easter Sale', emoji: '🐣', percent: 15, hours: 72, theme: 'easter' },
  { key: 'stpatricks', label: "St Patrick's Sale", emoji: '🍀', percent: 15, hours: 48, theme: 'stpatricks' },
  { key: 'thanksgiving', label: 'Thanksgiving Sale', emoji: '🦃', percent: 20, hours: 72, theme: 'thanksgiving' },
  { key: 'summer', label: 'Summer Sale', emoji: '🌴', percent: 15, hours: 72, theme: 'summer' },
  { key: 'winter', label: 'Winter Sale', emoji: '❄️', percent: 15, hours: 72, theme: 'winter' },
  { key: 'boxing', label: 'Boxing Day Sale', emoji: '📦', percent: 25, hours: 24, theme: null },
  { key: 'flash', label: 'Flash Sale', emoji: '⚡', percent: 30, hours: 6, theme: null },
];

const MAX_DISCOUNT_PRICE = 1000;
const MAX_VC_PRICE = 500;

const VC_ITEMS = [
  { key: 'bank_prot', label: 'Bank Protection', emoji: '🛡️', note: 'per month' },
  { key: 'cash_prot', label: 'Cash Protection', emoji: '💵', note: 'per month' },
  { key: 'hack_kit', label: 'Bank Hack Kit', emoji: '🧰', note: 'each' },
  { key: 'cd_step', label: 'Shorter Steal Cooldown', emoji: '⏱️', note: 'per day off' },
];

const DANGEROUS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.MentionEveryone,
];

const row = (...components) => new ActionRowBuilder().addComponents(...components);

const button = (id, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style);

const ends = (d) => (d.endsAt ? `ends <t:${Math.floor(d.endsAt / 1000)}:R>` : 'no end time');

const optionName = (key) => {
  const item = ITEMS[key];
  if (item.type === 'colour') return `${item.name} colour`;
  if (item.type === 'role') return `${item.name} role`;
  return item.name;
};

const itemOption = (key, description) => ({
  label: optionName(key).slice(0, 100),
  value: key,
  description: String(description).slice(0, 100),
  emoji: ITEMS[key].emoji,
});

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

function frame(view, notice, build) {
  const tab = (id, label, emoji, key) => button(`sc_${id}`, label, emoji, view === key ? ButtonStyle.Primary : ButtonStyle.Secondary);

  const container = new ContainerBuilder()
    .setAccentColor(vcTheme.color())
    .addTextDisplayComponents(text('# 🛠️  VoidsCove Control\n-# Run the shop, prices, sales, theme and logs from one place. Only people with max perms can see this.'))
    .addSeparatorComponents(gap())
    .addActionRowComponents(
      row(tab('home', 'Overview', '📊', 'home'), tab('give', 'Give', '🎁', 'give'), tab('sales', 'Sales', '🏷️', 'sales'), tab('specials', 'Specials', '⭐', 'specials'), tab('items', 'Items', '🧩', 'items')),
      row(tab('prices', 'Prices', '💲', 'prices'), tab('theme', 'Theme', '🎨', 'theme'), tab('logs', 'Logs', '🧾', 'logs'), tab('ann', 'Announce', '📢', 'ann'), button('sc_refresh', 'Refresh', '🔄')),
      row(tab('members', 'Members', '👥', 'members'))
    )
    .addSeparatorComponents(gap());

  if (notice) container.addTextDisplayComponents(text(`> ${notice}`));

  build(container);


  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

function discountLine(d) {
  if (d.special) {
    const item = ITEMS[d.target.slice(5)];
    return `⭐ ${item ? `${item.emoji} **${item.name}**` : d.target}  ·  **${d.percent}% off**  ·  ${ends(d)}`;
  }
  return `${saleLine(d)}${d.endsAt ? '' : '  ·  no end time'}`;
}

const discountLines = (list) => (list.length ? list.map(discountLine).join('\n') : '*None running*');

/* ---------- home ---------- */

function homePayload(notice = null) {
  const discounts = economy.activeDiscounts();
  const sales = discounts.filter((d) => !d.special);
  const specials = discounts.filter((d) => d.special);
  const hidden = economy.shopSettings().hidden.filter((k) => ITEMS[k]);
  const customCount = Object.keys(economy.shopSettings().custom).length;
  const boost = economy.boostState();
  const live = visibleKeys().filter((k) => !ITEMS[k].soon).length;
  const note = economy.announcement();

  return frame('home', notice, (container) => {
    container
      .addTextDisplayComponents(
        text(
          [
            `**${live}** items for sale   ·   **${sales.length}** sales   ·   **${specials.length}** specials   ·   2x VB **${economy.boostActive() ? 'on' : 'off'}**`,
            `🎨  Theme **${vcTheme.current().emoji} ${vcTheme.current().name}**   ·   💲 **${settings.changedCount()}** price${settings.changedCount() === 1 ? '' : 's'} changed   ·   🧾 Logs in <#${settings.logChannelId()}>`,
            economy.boostActive() && boost.endsAt ? `-# 2x VB ends <t:${Math.floor(boost.endsAt / 1000)}:R>` : '-# Turn 2x VB on or off with `/2x vb`',
          ].join('\n')
        )
      )
      .addSeparatorComponents(gap())
      .addTextDisplayComponents(text(`### 🏷️  Sales\n${discountLines(sales)}`))
      .addTextDisplayComponents(text(`### ⭐  Specials\n${discountLines(specials)}`))
      .addTextDisplayComponents(text(`### 📢  Announcement\n${note ? `${note.text}\n-# by <@${note.by}>` : '*None right now. Press Announce to post one.*'}`))
      .addTextDisplayComponents(
        text(
          [
            '### 🛒  Shop',
            hidden.length ? `**${hidden.length}** hidden: ${hidden.map((k) => ITEMS[k].name).join(', ')}` : 'Nothing hidden',
            `**${customCount}** of ${MAX_CUSTOM_ITEMS} custom items`,
          ].join('\n')
        )
      );
  });
}

/* ---------- give ---------- */

function givePayload(adminId, notice = null) {
  const pick = picks.get(adminId) || {};
  const itemText = !pick.item ? '*pick an item*' : pick.item === 'vb' ? '💰 VB (Void Bucks)' : itemLabel(pick.item);

  const userMenu = new UserSelectMenuBuilder().setCustomId('sc_give_user').setPlaceholder('Who gets it?');
  if (pick.user) userMenu.setDefaultUsers(pick.user);

  const vbOption = { label: 'VB (Void Bucks)', value: 'vb', description: 'Up to 100 VB at once', emoji: '💰', default: pick.item === 'vb' };
  const chunks = menuChunks(giveableKeys(), 24);
  const itemMenus = chunks.map((keys, index) => {
    const options = keys.map((key) => ({ ...itemOption(key, ITEMS[key].desc), default: pick.item === key }));
    if (index === 0) options.unshift(vbOption);

    return new StringSelectMenuBuilder()
      .setCustomId(index ? `sc_give_item_${index + 1}` : 'sc_give_item')
      .setPlaceholder(index ? 'More items' : 'What do they get?')
      .addOptions(options.slice(0, 25));
  });

  return frame('give', notice, (container) => {
    container
      .addTextDisplayComponents(
        text(
          [
            '### 🎁  Give an item',
            `**To:** ${pick.user ? `<@${pick.user}>` : '*pick a member*'}`,
            `**Item:** ${itemText}`,
            '-# VB and stackable items ask how many. The person is told in this channel.',
          ].join('\n')
        )
      )
      .addActionRowComponents(
        row(userMenu),
        ...itemMenus.map((menu) => row(menu)),
        row(button('sc_give_go', 'Give', '✅', ButtonStyle.Success).setDisabled(!(pick.user && pick.item)))
      );
  });
}

function amountModal(key) {
  return new ModalBuilder()
    .setCustomId('sc_give_amount')
    .setTitle('How many?')
    .addComponents(
      row(
        new TextInputBuilder()
          .setCustomId('amount')
          .setLabel(key === 'vb' ? 'VB to give' : 'How many to give')
          .setPlaceholder(`1 to ${maxAmount(key)}`)
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      )
    );
}

async function runGive(interaction, amount) {
  const adminId = interaction.user.id;
  const pick = picks.get(adminId) || {};
  const result = await giveItem({ guild: interaction.guild, targetId: pick.user, key: pick.item, amount });

  if (!result.ok) return givePayload(adminId, `❌ ${result.error}`);

  await interaction.channel
    .send({
      ...box(['## 🎁  Gift sent', `${interaction.user} gave <@${pick.user}>\n## ${result.given}`, result.tip ? `-# ${result.tip}` : null]),
      allowedMentions: { users: [pick.user] },
    })
    .catch(() => {});

  vbLog.gift(interaction.user, pick.user, result.given, 'Shop Center');

  return givePayload(adminId, `✅ Gave <@${pick.user}> **${result.given}**.`);
}


/* ---------- sales and specials ---------- */

function discountsPayload(special, notice = null) {
  const list = economy.activeDiscounts().filter((d) => Boolean(d.special) === special);

  const description = special
    ? 'A special puts one item at the top of the shop with its old price crossed out. Starting a new special for the same item replaces the old one.'
    : 'A sale takes a percentage off everything in the shop or a whole group. Starting a new sale for the same group replaces the old one.';

  const targetMenus = special
    ? menuChunks(visibleKeys().filter((k) => !ITEMS[k].soon)).map((keys) =>
        keys
          .map((k) => itemOption(k, `${economy.fmt(ITEMS[k].price)}  ·  ${ITEMS[k].desc}`))
          .map((o) => ({ ...o, value: `item:${o.value}` }))
      )
    : [SALE_TARGETS];

  return frame(special ? 'specials' : 'sales', notice, (container) => {
    container.addTextDisplayComponents(text([`### ${special ? '⭐  Specials' : '🏷️  Sales'}`, `-# ${description}`, '', discountLines(list)].join('\n')));

    const rows = targetMenus.map((targets, index) =>
      row(
        new StringSelectMenuBuilder()
          .setCustomId(special ? (index ? `sc_special_target_${index + 1}` : 'sc_special_target') : 'sc_sale_target')
          .setPlaceholder(special ? (index ? 'More items' : 'Make an item a special') : 'Start a sale on…')
          .addOptions(targets)
      )
    );

    if (list.length) {
      rows.push(
        row(
          new StringSelectMenuBuilder()
            .setCustomId(special ? 'sc_special_remove' : 'sc_sale_remove')
            .setPlaceholder('End one early')
            .addOptions(
              list.slice(0, 25).map((d) => ({
                label: `${d.percent}% off ${targetName(d.target)}`.replace(/[*_`]/g, '').slice(0, 100),
                value: d.id,
                description: ends(d),
              }))
            )
        )
      );
    }

    if (!special) {
      rows.unshift(
        row(
          new StringSelectMenuBuilder()
            .setCustomId('sc_hsale_pick')
            .setPlaceholder('🎄  Quick holiday sale')
            .addOptions(HOLIDAY_SALES.map((h) => ({ label: h.label, value: h.key, description: `${h.percent}% off for ${h.hours}h to start. You can change it`, emoji: h.emoji })))
        )
      );
    }

    container.addActionRowComponents(...rows);
  });
}

function holidayModal(key) {
  const h = HOLIDAY_SALES.find((entry) => entry.key === key);

  const input = (id, label, value, placeholder) =>
    row(new TextInputBuilder().setCustomId(id).setLabel(label).setValue(String(value)).setPlaceholder(placeholder).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(8));

  return new ModalBuilder()
    .setCustomId(`sc_hsale:${key}`)
    .setTitle(`${h.label}`.slice(0, 45))
    .addComponents(
      input('percent', 'Percent off everything (1 to 90)', h.percent, '25'),
      input('hours', 'How many hours it runs', h.hours, '72'),
      input('theme', h.theme ? `Switch the theme to ${vcTheme.PRESETS[h.theme].name}? (yes or no)` : 'Switch the theme? (not for this sale)', h.theme ? 'yes' : 'no', 'yes or no')
    );
}

function createHolidaySale(interaction, key) {
  const h = HOLIDAY_SALES.find((entry) => entry.key === key);
  if (!h) return { error: 'That sale does not exist.' };

  const percent = Number(interaction.fields.getTextInputValue('percent').trim());
  const hours = Number(interaction.fields.getTextInputValue('hours').trim());
  const switchTheme = /^(y|yes|true|1)$/i.test(interaction.fields.getTextInputValue('theme').trim());

  if (!Number.isInteger(percent) || percent < 1 || percent > 90) return { error: 'The percent must be a whole number from 1 to 90.' };
  if (!(hours > 0) || hours > 24 * 60) return { error: 'Hours must be a number above 0 (60 days at most).' };

  const current = economy.activeDiscounts();
  const replaced = current.filter((d) => d.target === 'all' && !d.special);

  if (current.length - replaced.length >= MAX_DISCOUNTS) return { error: `You can only have ${MAX_DISCOUNTS} sales and specials running at once.` };

  for (const d of replaced) economy.removeDiscount(d.id);

  economy.addDiscount({ target: 'all', percent, special: false, endsAt: Date.now() + Math.round(hours * 3600000), label: h.label, emoji: h.emoji });

  let themed = false;
  if (switchTheme && h.theme) themed = vcTheme.set(h.theme);

  vbLog.staff(interaction.user, `${h.label} started`, [`${h.emoji}  **${percent}% off** everything for **${hours}h**`, themed ? `🎨  Theme switched to **${vcTheme.PRESETS[h.theme].name}**` : null].filter(Boolean));

  return { error: null, label: h.label, themed };
}

function discountModal(special, target) {
  const name = targetName(target).replace(/[*_`]/g, '');

  return new ModalBuilder()
    .setCustomId(`${special ? 'sc_special_modal' : 'sc_sale_modal'}:${target}`)
    .setTitle(`${special ? 'Special' : 'Sale'}: ${name}`.slice(0, 45))
    .addComponents(
      row(
        new TextInputBuilder()
          .setCustomId('percent')
          .setLabel('Percent off')
          .setPlaceholder('1 to 90, for example 2 or 25')
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
      ),
      row(
        new TextInputBuilder()
          .setCustomId('hours')
          .setLabel('How many hours (optional)')
          .setPlaceholder('Leave empty to keep it going until you end it')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
      )
    );
}

function createDiscount(interaction, special, target) {
  const percent = Number(interaction.fields.getTextInputValue('percent').trim());
  const hoursRaw = interaction.fields.getTextInputValue('hours').trim();
  const hours = hoursRaw ? Number(hoursRaw) : null;

  if (!Number.isInteger(percent) || percent < 1 || percent > 90) return 'The percent must be a whole number from 1 to 90.';
  if (hours !== null && (!(hours > 0) || hours > 24 * 60)) return 'Hours must be a number above 0 (60 days at most), or empty.';

  const current = economy.activeDiscounts();
  const replaced = current.filter((d) => d.target === target && Boolean(d.special) === special);

  if (current.length - replaced.length >= MAX_DISCOUNTS) return `You can only have ${MAX_DISCOUNTS} sales and specials running at once.`;

  for (const d of replaced) economy.removeDiscount(d.id);

  economy.addDiscount({
    target,
    percent,
    special,
    endsAt: hours ? Date.now() + Math.round(hours * 3600000) : null,
  });

  vbLog.staff(interaction.user, special ? 'Special started' : 'Sale started', [`${special ? '⭐' : '🏷️'}  **${percent}% off** ${targetName(target)}`, hours ? `⏱️  Runs for **${hours}h**` : '⏱️  No end time']);

  return null;
}


/* ---------- items ---------- */

function itemsPayload(notice = null) {
  const keys = Object.keys(ITEMS).filter((k) => !ITEMS[k].soon);
  const hiddenKeys = keys.filter((k) => economy.isHidden(k));
  const shownKeys = keys.filter((k) => !economy.isHidden(k));
  const customKeys = Object.keys(economy.shopSettings().custom);

  return frame('items', notice, (container) => {
    container
      .addTextDisplayComponents(
        text(
          [
            '### 🧩  Items',
            '-# Pick an item in the first menu to take it out of the shop or put it back. People who already own it keep it. Add a custom role item to sell any normal role for VB.',
          ].join('\n')
        )
      )
      .addTextDisplayComponents(
        text(`**🟢  In the shop (${shownKeys.length})**\n${shownKeys.map((k) => `${ITEMS[k].emoji} ${ITEMS[k].name}  ·  ${economy.fmt(priceOf(k).price)}`).join('\n').slice(0, 1500) || 'Nothing'}`)
      )
      .addTextDisplayComponents(
        text(`**🔴  Hidden (${hiddenKeys.length})**\n${hiddenKeys.map((k) => `${ITEMS[k].emoji} ${ITEMS[k].name}`).join('\n').slice(0, 1000) || 'Nothing hidden'}`)
      )
      .addTextDisplayComponents(
        text(
          `**✨  Custom items (${customKeys.length}/${MAX_CUSTOM_ITEMS})**\n${customKeys.map((k) => `${ITEMS[k].emoji} ${ITEMS[k].name}  ·  ${economy.fmt(ITEMS[k].price)}  ·  <@&${ITEMS[k].roleId}>`).join('\n').slice(0, 1000) || 'None yet'}`
        )
      );

    const rows = menuChunks(keys).map((chunk, index) =>
      row(
        new StringSelectMenuBuilder()
          .setCustomId(index ? `sc_item_toggle_${index + 1}` : 'sc_item_toggle')
          .setPlaceholder(index ? 'More items' : 'Take out of the shop or put back')
          .addOptions(chunk.map((k) => itemOption(k, economy.isHidden(k) ? '🔴 Hidden. Pick to put it back' : '🟢 In the shop. Pick to hide it')))
      )
    );

    if (customKeys.length) {
      rows.push(
        row(
          new StringSelectMenuBuilder()
            .setCustomId('sc_item_delete')
            .setPlaceholder('Delete a custom item')
            .addOptions(customKeys.map((k) => itemOption(k, `${economy.fmt(ITEMS[k].price)}  ·  deletes it for good`)))
        )
      );
    }

    rows.push(row(button('sc_item_add', 'Add custom role item', '➕', ButtonStyle.Success).setDisabled(customKeys.length >= MAX_CUSTOM_ITEMS)));

    container.addActionRowComponents(...rows);
  });
}

/* ---------- announcement ---------- */

function annPayload(notice = null) {
  const note = economy.announcement();

  return frame('ann', notice, (container) => {
    container
      .addTextDisplayComponents(
        text(
          [
            '### 📢  Announcement',
            '-# Shows in small text at the top of the item shop with your name on it. Active sales and specials show there on their own.',
            '',
            note ? `**Right now**\n-# 📢 ${note.text} · announced by <@${note.by}>` : '*Nothing posted right now.*',
          ].join('\n')
        )
      )
      .addActionRowComponents(
        row(
          button('sc_ann_edit', note ? 'Change announcement' : 'Post announcement', '✏️', ButtonStyle.Success),
          button('sc_ann_clear', 'Remove', '🗑️', ButtonStyle.Danger).setDisabled(!note)
        )
      );
  });
}

function annModal() {
  const current = economy.announcement();
  const input = new TextInputBuilder()
    .setCustomId('text')
    .setLabel('Announcement')
    .setPlaceholder('e.g. New perks added, check the Features tab')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(150);

  if (current) input.setValue(current.text);

  return new ModalBuilder().setCustomId('sc_ann_modal').setTitle('Shop announcement').addComponents(row(input));
}

function itemModal() {
  const input = (id, label, placeholder, required, style = TextInputStyle.Short, max = 100) =>
    row(new TextInputBuilder().setCustomId(id).setLabel(label).setPlaceholder(placeholder).setStyle(style).setRequired(required).setMaxLength(max));

  return new ModalBuilder()
    .setCustomId('sc_item_modal')
    .setTitle('Add a custom role item')
    .addComponents(
      input('name', 'Name', 'e.g. Supporter', true, TextInputStyle.Short, 30),
      input('emoji', 'Emoji (optional)', 'e.g. 💎', false, TextInputStyle.Short, 60),
      input('price', 'Price in VB', `1 to ${MAX_SHOP_PRICE}`, true, TextInputStyle.Short, 6),
      input('role', 'Role ID', 'Right click the role, Copy Role ID', true, TextInputStyle.Short, 25),
      input('desc', 'Description (optional)', 'One short line', false, TextInputStyle.Short, 80)
    );
}

async function createItem(interaction) {
  const name = interaction.fields.getTextInputValue('name').trim();
  const emojiRaw = interaction.fields.getTextInputValue('emoji').trim();
  const price = Number(interaction.fields.getTextInputValue('price').trim());
  const roleId = interaction.fields.getTextInputValue('role').trim();
  const desc = interaction.fields.getTextInputValue('desc').trim() || 'A special role';

  if (Object.keys(economy.shopSettings().custom).length >= MAX_CUSTOM_ITEMS) return `You can only have ${MAX_CUSTOM_ITEMS} custom items.`;
  if (!name) return 'Give the item a name.';
  if (!Number.isInteger(price) || price < 1 || price > MAX_SHOP_PRICE) return `The price must be a whole number from 1 to ${MAX_SHOP_PRICE}.`;
  if (!/^\d{15,25}$/.test(roleId)) return 'That is not a role ID. Right click the role and press Copy Role ID.';

  const guild = interaction.guild;
  const role = guild.roles.cache.get(roleId) || (await guild.roles.fetch(roleId).catch(() => null));

  if (!role) return 'That role does not exist in this server.';
  if (role.id === guild.id || role.managed) return 'That role cannot be given out by the shop.';
  if (DANGEROUS.some((flag) => role.permissions.has(flag))) {
    return 'That role has staff permissions. The shop only sells roles without staff permissions.';
  }

  const me = guild.members.me;
  if (me && role.position >= me.roles.highest.position) return 'That role is above my highest role, so I could not give it out.';

  const emoji = /^(<a?:\w+:\d+>|\p{Extended_Pictographic}\uFE0F?)$/u.test(emojiRaw) ? emojiRaw : '✨';

  economy.addCustomItem(`custom_${Date.now().toString(36)}`, {
    type: 'role',
    name,
    emoji,
    price,
    roleId,
    buttonStyle: 'Secondary',
    desc,
  });

  return null;
}


/* ---------- theme ---------- */

function themePayload(notice = null) {
  const now = vcTheme.current();

  const menu = (id, placeholder, keys) =>
    row(
      new StringSelectMenuBuilder()
        .setCustomId(id)
        .setPlaceholder(placeholder)
        .addOptions(
          keys.map((key) => ({
            label: vcTheme.PRESETS[key].name,
            value: key,
            description: vcTheme.hexOf(vcTheme.PRESETS[key].color),
            emoji: vcTheme.PRESETS[key].emoji,
            default: now.key === key,
          }))
        )
    );

  return frame('theme', notice, (container) => {
    container
      .addTextDisplayComponents(
        text(
          [
            '### 🎨  VoidsCove Theme',
            '-# Changes the colour of the shop, bank, leaderboards, inventory, achievements, VB messages and logs. Profiles keep their own theme.',
            '',
            `**Right now**  ·  ${now.emoji}  ${now.name}  ·  \`${vcTheme.hexOf(now.color)}\``,
            now.greeting ? `-# ${now.greeting}` : '-# Holiday themes also add a greeting to the shop.',
          ].join('\n')
        )
      )
      .addActionRowComponents(
        menu('sc_theme_holiday', '🎃  Holiday themes', vcTheme.HOLIDAYS),
        menu('sc_theme_colour', '🎨  Colours', vcTheme.COLOURS),
        row(
          button('sc_theme_custom', 'Custom colour', '🖌️', ButtonStyle.Primary),
          button('sc_theme_preview', 'Preview shop', '🛒'),
          button('sc_theme_reset', 'Back to default', '↩️').setDisabled(now.key === 'default')
        )
      );
  });
}

function themeModal() {
  return new ModalBuilder()
    .setCustomId('sc_theme_modal')
    .setTitle('Custom theme colour')
    .addComponents(
      row(new TextInputBuilder().setCustomId('hex').setLabel('Hex colour').setPlaceholder('#FF8800').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7))
    );
}

/* ---------- prices ---------- */

const maxPriceFor = (key) => (ITEMS[key]?.type === 'discount' ? MAX_DISCOUNT_PRICE : MAX_SHOP_PRICE);

function pricesPayload(notice = null) {
  const keys = Object.keys(ITEMS).filter((k) => !ITEMS[k].soon);
  const changedItems = keys.filter((k) => settings.isChanged(k));
  const changedVc = VC_ITEMS.filter((v) => settings.isVcChanged(v.key));

  const changedLines = [
    ...changedItems.map((k) => `${ITEMS[k].emoji} **${ITEMS[k].name}**  ·  ${economy.fmt(ITEMS[k].price)}  ·  *was ${economy.fmt(settings.basePrice(k))}*`),
    ...changedVc.map((v) => `${v.emoji} **${v.label}**  ·  ${economy.fmt(cfg.PRICES[v.key])}  ·  *was ${economy.fmt(settings.baseVcPrice(v.key))}*`),
  ];

  return frame('prices', notice, (container) => {
    container.addTextDisplayComponents(
      text(
        [
          '### 💲  Prices',
          `-# Pick an item to set its price. Shop items go up to ${economy.fmt(MAX_SHOP_PRICE)} (discount codes up to ${economy.fmt(MAX_DISCOUNT_PRICE)}). Sales and specials work on top of these prices.`,
          '',
          changedLines.length ? `**✏️  Changed (${changedLines.length})**\n${changedLines.join('\n').slice(0, 1500)}` : '*Every price is on its default.*',
        ].join('\n')
      )
    );

    const rows = menuChunks(keys).map((chunk, index) =>
      row(
        new StringSelectMenuBuilder()
          .setCustomId(index ? `sc_price_item_${index + 1}` : 'sc_price_item')
          .setPlaceholder(index ? 'More items' : '🛒  Change a shop item price')
          .addOptions(
            chunk.map((k) =>
              itemOption(k, settings.isChanged(k) ? `✏️ ${economy.fmt(ITEMS[k].price)} now  ·  default ${economy.fmt(settings.basePrice(k))}` : `${economy.fmt(ITEMS[k].price)}  ·  ${ITEMS[k].desc}`)
            )
          )
      )
    );

    rows.push(
      row(
        new StringSelectMenuBuilder()
          .setCustomId('sc_price_vc')
          .setPlaceholder('🏦  Change a VoidsCove section price')
          .addOptions(
            VC_ITEMS.map((v) => ({
              label: v.label,
              value: v.key,
              description: `${economy.fmt(cfg.PRICES[v.key])} ${v.note}${settings.isVcChanged(v.key) ? `  ·  default ${economy.fmt(settings.baseVcPrice(v.key))}` : ''}`.slice(0, 100),
              emoji: v.emoji,
            }))
          )
      ),
      row(button('sc_price_reset', 'Reset every price', '↩️', ButtonStyle.Danger).setDisabled(!settings.changedCount()))
    );

    container.addActionRowComponents(...rows);
  });
}

function priceModal(key) {
  const vc = VC_ITEMS.find((v) => v.key === key);
  const name = vc ? vc.label : ITEMS[key]?.name || key;
  const current = vc ? cfg.PRICES[key] : ITEMS[key]?.price;
  const max = vc ? MAX_VC_PRICE : maxPriceFor(key);

  return new ModalBuilder()
    .setCustomId(`sc_price_modal:${vc ? `vc_${key}` : key}`)
    .setTitle(`Price: ${name}`.slice(0, 45))
    .addComponents(
      row(
        new TextInputBuilder()
          .setCustomId('price')
          .setLabel(`New price in VB (1 to ${max}, or reset)`.slice(0, 45))
          .setPlaceholder(String(current))
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(7)
      )
    );
}

function applyPrice(interaction, rawId) {
  const vc = rawId.startsWith('vc_');
  const key = vc ? rawId.slice(3) : rawId;
  const raw = interaction.fields.getTextInputValue('price').trim().toLowerCase().replace(/,/g, '');
  const vcItem = VC_ITEMS.find((v) => v.key === key);

  if (vc ? !vcItem : !ITEMS[key]) return { error: 'That item no longer exists.' };

  const name = vc ? vcItem.label : ITEMS[key].name;
  const emoji = vc ? vcItem.emoji : ITEMS[key].emoji;
  const before = vc ? cfg.PRICES[key] : ITEMS[key].price;

  if (raw === 'reset' || raw === 'default') {
    if (vc) settings.resetVcPrice(key);
    else settings.resetPrice(key);
    const after = vc ? cfg.PRICES[key] : ITEMS[key].price;
    vbLog.staff(interaction.user, 'Price reset', [`${emoji}  **${name}**`, `💲  ${economy.fmt(before)}  →  ${economy.fmt(after)}`]);
    return { error: null, notice: `↩️ **${name}** is back to ${economy.fmt(after)}.` };
  }

  const price = Number(raw);
  const max = vc ? MAX_VC_PRICE : maxPriceFor(key);

  if (!Number.isInteger(price) || price < 1 || price > max) return { error: `The price must be a whole number from 1 to ${max}.` };

  if (vc) settings.setVcPrice(key, price);
  else settings.setPrice(key, price);

  vbLog.staff(interaction.user, 'Price changed', [`${emoji}  **${name}**`, `💲  ${economy.fmt(before)}  →  ${economy.fmt(price)}`]);
  return { error: null, notice: `✅ **${name}** now costs ${economy.fmt(price)}.` };
}

/* ---------- logs ---------- */

function logsPayload(notice = null) {
  const keys = Object.keys(vbLog.CATEGORIES);

  return frame('logs', notice, (container) => {
    container
      .addTextDisplayComponents(
        text(
          [
            '### 🧾  VB Logs',
            `-# Every payment, purchase, gift, steal and more is recorded in <#${settings.logChannelId()}> with who, what and when.`,
            '',
            keys.map((k) => `${settings.logEnabled(k) ? '🟢' : '🔴'}  ${vbLog.CATEGORIES[k].emoji}  **${vbLog.CATEGORIES[k].name}**`).join('\n'),
          ].join('\n')
        )
      )
      .addActionRowComponents(
        row(
          new StringSelectMenuBuilder()
            .setCustomId('sc_log_cats')
            .setPlaceholder('Pick what gets logged')
            .setMinValues(0)
            .setMaxValues(keys.length)
            .addOptions(
              keys.map((k) => ({
                label: vbLog.CATEGORIES[k].name,
                value: k,
                emoji: vbLog.CATEGORIES[k].emoji,
                default: settings.logEnabled(k),
              }))
            )
        ),
        row(button('sc_log_channel', 'Change channel', '📍', ButtonStyle.Primary), button('sc_log_test', 'Send test log', '🧪'))
      );
  });
}

function logChannelModal() {
  return new ModalBuilder()
    .setCustomId('sc_log_modal')
    .setTitle('Log channel')
    .addComponents(
      row(new TextInputBuilder().setCustomId('channel').setLabel('Channel ID or #mention').setPlaceholder(settings.logChannelId()).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(40))
    );
}

/* ---------- members ---------- */

const memPicks = new Map();
const OWNED = { colour: 'colours', role: 'roles', feature: 'features', badge: 'badges', title: 'titles', theme: 'themes' };
const STOCK = {
  boxes: { label: 'Mystery Boxes', emoji: '📦' },
  extra: { label: 'Extra giveaway entries', emoji: '🎟️' },
  pass: { label: 'Count Passes', emoji: '⏩' },
  kits: { label: 'Bank Hack Kits', emoji: '🧰' },
};

const ownedKeys = (u) => Object.keys(OWNED).flatMap((type) => (u[OWNED[type]] || []).filter((k) => ITEMS[k]));
const stockOf = (u, field) => (field === 'kits' ? u.vc?.kits || 0 : u[field] || 0);

function membersPayload(adminId, notice = null) {
  const target = memPicks.get(adminId);
  const u = target ? economy.peek(target) : null;

  return frame('members', notice, (container) => {
    const userMenu = new UserSelectMenuBuilder().setCustomId('sc_mem_user').setPlaceholder('Pick a member');
    if (target) userMenu.setDefaultUsers(target);

    const lines = ['### 👥  Members', '-# Pick someone to take or give VB, remove badges and items, or take stock like boxes and entries. They get a DM and it is logged.'];

    if (u) {
      const group = (type) => (u[OWNED[type]] || []).filter((k) => ITEMS[k]).map((k) => ITEMS[k].emoji).join(' ') || '*none*';
      lines.push(
        '',
        `**Member**  ·  <@${target}>`,
        `💵 Cash **${economy.fmt(u.vb)}**   ·   🏦 Bank **${economy.fmt(u.vc?.bank || 0)}**`,
        `🏅 Badges  ${group('badge')}`,
        `🏷️ Titles  ${group('title')}   ·   🖌️ Themes  ${group('theme')}`,
        `🎨 Colours  ${group('colour')}`,
        `👑 Roles  ${group('role')}   ·   ✨ Features  ${group('feature')}`,
        `📦 ${stockOf(u, 'boxes')} boxes   ·   🎟️ ${stockOf(u, 'extra')} entries   ·   ⏩ ${stockOf(u, 'pass')} passes   ·   🧰 ${stockOf(u, 'kits')} kits`
      );
    }

    container.addTextDisplayComponents(text(lines.join('\n'))).addActionRowComponents(row(userMenu));

    if (!target) return;

    container.addActionRowComponents(
      row(button('sc_mem_take', 'Take VB', '💸', ButtonStyle.Danger), button('sc_mem_give', 'Give VB', '💰', ButtonStyle.Success)),
      row(
        new StringSelectMenuBuilder()
          .setCustomId('sc_mem_stock')
          .setPlaceholder('📦  Take stock (boxes, entries, passes, kits)')
          .addOptions(Object.entries(STOCK).map(([value, v]) => ({ label: v.label, value, emoji: v.emoji, description: `They have ${stockOf(u, value)}` })))
      )
    );

    const keys = ownedKeys(u);
    if (!keys.length) return;

    menuChunks(keys).slice(0, 2).forEach((chunk, index) => {
      container.addActionRowComponents(
        row(
          new StringSelectMenuBuilder()
            .setCustomId(index ? 'sc_mem_item_2' : 'sc_mem_item')
            .setPlaceholder(index ? 'More items they own' : '🗑️  Take away something they own')
            .addOptions(chunk.map((k) => itemOption(k, 'Remove it from them')))
        )
      );
    });
  });
}

function memberAmountModal(id, title, label) {
  return new ModalBuilder()
    .setCustomId(id)
    .setTitle(title)
    .addComponents(
      row(new TextInputBuilder().setCustomId('amount').setLabel(label).setPlaceholder('50').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(10)),
      ...(id === 'sc_mem_takem'
        ? [row(new TextInputBuilder().setCustomId('from').setLabel('Take from: cash, bank or both').setValue('cash').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(6))]
        : [])
    );
}

const parseWhole = (raw) => {
  const n = Number(String(raw).trim().toLowerCase().replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
};

async function tell(client, userId, lines) {
  const user = await client.users.fetch(userId).catch(() => null);
  if (user) await user.send(box(lines)).catch(() => {});
}

function takeVb(interaction, target, rawAmount, rawFrom) {
  const amount = parseWhole(rawAmount);
  const from = String(rawFrom).trim().toLowerCase();
  if (!amount) return { error: 'Type an amount like 50.' };
  if (!['cash', 'bank', 'both'].includes(from)) return { error: 'Take from must be cash, bank or both.' };

  const u = economy.user(target);
  let left = amount;
  let cash = 0;
  let bank = 0;

  if (from !== 'bank') {
    cash = Math.min(u.vb, left);
    left -= cash;
  }
  if (from !== 'cash') {
    bank = Math.min(u.vc.bank, left);
    left -= bank;
  }

  if (cash + bank <= 0) return { error: 'They do not have anything there to take.' };

  u.vb = Math.round((u.vb - cash) * 10) / 10;
  u.vc.bank = Math.round((u.vc.bank - bank) * 10) / 10;
  economy.touch();

  const lines = [`💸  **Taken**  ·  ${economy.fmt(cash + bank)}`, cash ? `💵  From cash  ·  ${economy.fmt(cash)}` : null, bank ? `🏦  From bank  ·  ${economy.fmt(bank)}` : null, `<@${target}> now has ${economy.fmt(u.vb)} cash and ${economy.fmt(u.vc.bank)} in the bank`].filter(Boolean);
  vbLog.staff(interaction.user, 'VB taken', [`🎯  <@${target}>`, ...lines]);
  tell(interaction.client, target, ['## 💸  VB was taken', `A staff member took **${economy.fmt(cash + bank)}** from you.`]);

  return { notice: `✅ Took ${economy.fmt(cash + bank)} from <@${target}>.` };
}

function giveVb(interaction, target, rawAmount) {
  const amount = parseWhole(rawAmount);
  if (!amount) return { error: 'Type an amount like 50.' };
  if (amount > 100000) return { error: 'You can give 100,000 VB at most at once.' };

  economy.addVb(target, amount);
  vbLog.gift(interaction.user, target, economy.fmt(amount), 'Members tab');
  tell(interaction.client, target, ['## 💰  You got VB', `A staff member gave you **${economy.fmt(amount)}**.`]);

  return { notice: `✅ Gave <@${target}> ${economy.fmt(amount)}.` };
}

function takeStock(interaction, target, field, rawAmount) {
  const amount = Math.floor(parseWhole(rawAmount) || 0);
  if (!STOCK[field]) return { error: 'That is not something I can take.' };
  if (amount < 1) return { error: 'Type a whole number like 5.' };

  const u = economy.user(target);
  const have = stockOf(u, field);
  const took = Math.min(have, amount);
  if (!took) return { error: 'They have none of that.' };

  if (field === 'kits') u.vc.kits -= took;
  else u[field] -= took;
  economy.touch();

  vbLog.staff(interaction.user, 'Stock taken', [`🎯  <@${target}>`, `${STOCK[field].emoji}  **${took}× ${STOCK[field].label}**`]);
  tell(interaction.client, target, ['## 📦  Items were taken', `A staff member took **${took}× ${STOCK[field].label}** from you.`]);

  return { notice: `✅ Took ${took}× ${STOCK[field].label} from <@${target}>.` };
}

async function removeOwned(interaction, target, key) {
  const item = ITEMS[key];
  if (!item || !OWNED[item.type]) return `❌ I can not take that.`;

  const u = economy.user(target);
  const field = OWNED[item.type];
  if (!(u[field] || []).includes(key)) return '❌ They do not own that any more.';

  u[field] = u[field].filter((k) => k !== key);
  if (u.profile?.title === key) u.profile.title = null;
  if (u.profile?.theme === key) u.profile.theme = null;

  let roleNote = '';
  const member = interaction.guild ? await interaction.guild.members.fetch(target).catch(() => null) : null;

  if (item.type === 'colour' && u.equipped === key) {
    u.equipped = null;
    const removed = member ? await require('./shop').wearColour(member, null).then(() => true).catch(() => false) : false;
    roleNote = removed ? '' : ' The colour role could not be removed.';
  }

  if ((item.type === 'role' || item.type === 'feature') && item.roleId && member) {
    const removed = await member.roles.remove(item.roleId, 'Taken in VoidsCove Center').then(() => true).catch(() => false);
    roleNote = removed ? ' The role was removed.' : ' The role could not be removed, check my role position.';
  }

  economy.touch();
  vbLog.staff(interaction.user, 'Item taken', [`🎯  <@${target}>`, `${item.emoji}  **${item.name}**`]);
  tell(interaction.client, target, ['## 🗑️  An item was taken', `A staff member removed **${item.name}** from you.`]);

  return `✅ Took ${item.emoji} **${item.name}** from <@${target}>.${roleNote}`;
}

/* ---------- router ---------- */

const refresh = (interaction, payload) =>
  interaction.isFromMessage?.() ? interaction.update(payload) : interaction.reply({ ...payload, flags: payload.flags | EPHEMERAL });

const warn = (interaction, text) => interaction.reply({ content: `❌ ${text}`, flags: EPHEMERAL });

async function handle(interaction) {
  if (!hasMaxPerms(interaction.member)) {
    return interaction.reply({ content: "You can't use this.", flags: EPHEMERAL });
  }

  const id = interaction.customId;
  const adminId = interaction.user.id;

  if (interaction.isButton()) {
    if (id === 'sc_home' || id === 'sc_refresh') return interaction.update(homePayload());
    if (id === 'sc_close') return interaction.update(box(['Shop Center closed.']));
    if (id === 'sc_give') return interaction.update(givePayload(adminId));
    if (id === 'sc_sales') return interaction.update(discountsPayload(false));
    if (id === 'sc_specials') return interaction.update(discountsPayload(true));
    if (id === 'sc_items') return interaction.update(itemsPayload());
    if (id === 'sc_prices') return interaction.update(pricesPayload());
    if (id === 'sc_members') return interaction.update(membersPayload(adminId));

    if (id === 'sc_mem_take' || id === 'sc_mem_give') {
      if (!memPicks.get(adminId)) return interaction.update(membersPayload(adminId, '❌ Pick a member first.'));
      return interaction.showModal(id === 'sc_mem_take' ? memberAmountModal('sc_mem_takem', 'Take VB', 'How much VB to take') : memberAmountModal('sc_mem_givem', 'Give VB', 'How much VB to give'));
    }
    if (id === 'sc_theme') return interaction.update(themePayload());
    if (id === 'sc_logs') return interaction.update(logsPayload());
    if (id === 'sc_theme_custom') return interaction.showModal(themeModal());
    if (id === 'sc_log_channel') return interaction.showModal(logChannelModal());

    if (id === 'sc_theme_preview') {
      const { shopPayload } = require('./shopCart');
      return interaction.reply(priv(shopPayload(adminId)));
    }

    if (id === 'sc_theme_reset') {
      vcTheme.set('default');
      vbLog.staff(interaction.user, 'Theme changed', ['🎨  Back to **Void Blue**']);
      return interaction.update(themePayload('↩️ Theme is back to the default.'));
    }

    if (id === 'sc_price_reset') {
      settings.resetAllPrices();
      vbLog.staff(interaction.user, 'Prices reset', ['↩️  Every price is back to its default']);
      return interaction.update(pricesPayload('↩️ Every price is back to its default.'));
    }

    if (id === 'sc_log_test') {
      vbLog.log('staff', { title: 'Test log', user: interaction.user, lines: ['🧪  If you can see this, VB logs are working.'] });
      return interaction.update(logsPayload(`🧪 Sent a test log to <#${settings.logChannelId()}>.`));
    }
    if (id === 'sc_item_add') return interaction.showModal(itemModal());
    if (id === 'sc_ann') return interaction.update(annPayload());
    if (id === 'sc_ann_edit') return interaction.showModal(annModal());

    if (id === 'sc_ann_clear') {
      economy.clearAnnouncement();
      return interaction.update(annPayload('🗑️ Announcement removed.'));
    }

    if (id === 'sc_give_go') {
      const pick = picks.get(adminId) || {};
      if (!pick.user || !pick.item) return warn(interaction, 'Pick a member and an item first.');
      if (needsAmount(pick.item)) return interaction.showModal(amountModal(pick.item));

      await interaction.deferUpdate();
      return interaction.editReply(await runGive(interaction, 1));
    }
    return null;
  }

  if (interaction.isUserSelectMenu?.() && id === 'sc_mem_user') {
    const picked = interaction.users.first();
    if (!picked || picked.bot) return interaction.update(membersPayload(adminId, '❌ Pick a real member.'));
    memPicks.set(adminId, picked.id);
    return interaction.update(membersPayload(adminId));
  }

  if (interaction.isUserSelectMenu?.() && id === 'sc_give_user') {
    const pick = picks.get(adminId) || {};
    pick.user = interaction.values[0];
    picks.set(adminId, pick);
    return interaction.update(givePayload(adminId));
  }

  if (interaction.isStringSelectMenu()) {
    const value = interaction.values[0];

    if (id === 'sc_give_item' || id.startsWith('sc_give_item_')) {
      const pick = picks.get(adminId) || {};
      pick.item = value;
      picks.set(adminId, pick);
      return interaction.update(givePayload(adminId));
    }

    if (id === 'sc_hsale_pick') return interaction.showModal(holidayModal(value));

    if (id === 'sc_mem_stock') {
      if (!memPicks.get(adminId)) return interaction.update(membersPayload(adminId, '❌ Pick a member first.'));
      return interaction.showModal(
        new ModalBuilder()
          .setCustomId(`sc_mem_stockm:${value}`)
          .setTitle(`Take ${STOCK[value].label}`.slice(0, 45))
          .addComponents(row(new TextInputBuilder().setCustomId('amount').setLabel('How many to take').setPlaceholder('1').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(7)))
      );
    }

    if (id === 'sc_mem_item' || id === 'sc_mem_item_2') {
      const target = memPicks.get(adminId);
      if (!target) return interaction.update(membersPayload(adminId, '❌ Pick a member first.'));
      await interaction.deferUpdate();
      const notice = await removeOwned(interaction, target, value);
      return interaction.editReply(membersPayload(adminId, notice));
    }

    if (id === 'sc_theme_holiday' || id === 'sc_theme_colour') {
      if (!vcTheme.set(value)) return interaction.update(themePayload('❌ That theme does not exist.'));
      const now = vcTheme.current();
      vbLog.staff(interaction.user, 'Theme changed', [`${now.emoji}  Now **${now.name}**`]);
      return interaction.update(themePayload(`✅ Theme is now ${now.emoji} **${now.name}**.`));
    }

    if (id === 'sc_price_item' || id.startsWith('sc_price_item_') || id === 'sc_price_vc') {
      return interaction.showModal(priceModal(value));
    }

    if (id === 'sc_log_cats') {
      settings.setLogOff(Object.keys(vbLog.CATEGORIES).filter((k) => !interaction.values.includes(k)));
      vbLog.staff(interaction.user, 'Log settings changed', [`🧾  Logging **${interaction.values.length}** of ${Object.keys(vbLog.CATEGORIES).length} categories`]);
      return interaction.update(logsPayload('✅ Log settings saved.'));
    }

    if (id === 'sc_sale_target') return interaction.showModal(discountModal(false, value));
    if (id === 'sc_special_target' || id.startsWith('sc_special_target_')) return interaction.showModal(discountModal(true, value));

    if (id === 'sc_sale_remove' || id === 'sc_special_remove') {
      economy.removeDiscount(value);
      vbLog.staff(interaction.user, id === 'sc_special_remove' ? 'Special ended early' : 'Sale ended early', []);
      return interaction.update(discountsPayload(id === 'sc_special_remove', 'Ended early.'));
    }

    if (id === 'sc_item_toggle' || id.startsWith('sc_item_toggle_')) {
      if (!ITEMS[value]) return interaction.update(itemsPayload('❌ That item no longer exists.'));
      const hide = !economy.isHidden(value);
      economy.setHidden(value, hide);
      vbLog.staff(interaction.user, hide ? 'Item hidden' : 'Item put back', [`${ITEMS[value].emoji}  **${ITEMS[value].name}**`]);
      return interaction.update(itemsPayload(`${hide ? '🔴 Hid' : '🟢 Put back'} **${ITEMS[value].name}**.`));
    }

    if (id === 'sc_item_delete') {
      const name = ITEMS[value]?.name || 'that item';
      economy.removeCustomItem(value);
      vbLog.staff(interaction.user, 'Custom item deleted', [`🗑️  **${name}**`]);
      return interaction.update(itemsPayload(`🗑️ Deleted **${name}**.`));
    }
    return null;
  }

  if (interaction.isModalSubmit()) {
    if (id === 'sc_give_amount') {
      const pick = picks.get(adminId) || {};
      const amount = Number(interaction.fields.getTextInputValue('amount').trim());

      if (!pick.user || !pick.item) return warn(interaction, 'Pick a member and an item first.');
      if (!Number.isInteger(amount) || amount < 1 || amount > maxAmount(pick.item)) {
        return warn(interaction, `The amount must be a whole number from 1 to ${maxAmount(pick.item)}.`);
      }

      await interaction.deferUpdate();
      return interaction.editReply(await runGive(interaction, amount));
    }

    if (id === 'sc_ann_modal') {
      const message = interaction.fields.getTextInputValue('text').replace(/\s+/g, ' ').trim();
      if (!message) return warn(interaction, 'Write the announcement first.');

      economy.setAnnouncement(message, adminId);
      vbLog.staff(interaction.user, 'Announcement posted', [`📢  ${message}`]);
      return refresh(interaction, annPayload('✅ Posted. It shows at the top of the item shop.'));
    }

    if (id.startsWith('sc_sale_modal:') || id.startsWith('sc_special_modal:')) {
      const special = id.startsWith('sc_special_modal:');
      const target = id.slice(id.indexOf(':') + 1);
      const error = createDiscount(interaction, special, target);

      if (error) return warn(interaction, error);
      return refresh(interaction, discountsPayload(special, `✅ ${special ? 'Special' : 'Sale'} started.`));
    }

    if (id === 'sc_mem_takem' || id === 'sc_mem_givem' || id.startsWith('sc_mem_stockm:')) {
      const target = memPicks.get(adminId);
      if (!target) return warn(interaction, 'Pick a member first.');

      const amount = interaction.fields.getTextInputValue('amount');
      const result =
        id === 'sc_mem_takem'
          ? takeVb(interaction, target, amount, interaction.fields.getTextInputValue('from'))
          : id === 'sc_mem_givem'
            ? giveVb(interaction, target, amount)
            : takeStock(interaction, target, id.slice('sc_mem_stockm:'.length), amount);

      if (result.error) return warn(interaction, result.error);
      return refresh(interaction, membersPayload(adminId, result.notice));
    }

    if (id === 'sc_theme_modal') {
      const colour = vcTheme.parseHex(interaction.fields.getTextInputValue('hex'));
      if (colour == null) return warn(interaction, 'That is not a hex colour. Try something like #FF8800.');

      vcTheme.setCustom(colour);
      vbLog.staff(interaction.user, 'Theme changed', [`🖌️  Custom colour **${vcTheme.hexOf(colour)}**`]);
      return refresh(interaction, themePayload(`✅ Theme is now the custom colour ${vcTheme.hexOf(colour)}.`));
    }

    if (id.startsWith('sc_price_modal:')) {
      const result = applyPrice(interaction, id.slice('sc_price_modal:'.length));
      if (result.error) return warn(interaction, result.error);
      return refresh(interaction, pricesPayload(result.notice));
    }

    if (id.startsWith('sc_hsale:')) {
      const result = createHolidaySale(interaction, id.slice('sc_hsale:'.length));
      if (result.error) return warn(interaction, result.error);
      return refresh(interaction, discountsPayload(false, `✅ ${result.label} started${result.themed ? ' and the theme was switched' : ''}.`));
    }

    if (id === 'sc_log_modal') {
      const match = interaction.fields.getTextInputValue('channel').match(/\d{15,25}/);
      const channel = match ? await interaction.client.channels.fetch(match[0]).catch(() => null) : null;

      if (!channel?.isTextBased?.() || !channel.guildId) return warn(interaction, 'I could not find that text channel.');

      settings.setLogChannel(channel.id);
      vbLog.staff(interaction.user, 'Log channel changed', [`📍  Now <#${channel.id}>`]);
      return refresh(interaction, logsPayload(`✅ Logs now go to <#${channel.id}>.`));
    }

    if (id === 'sc_item_modal') {
      const error = await createItem(interaction);
      if (error) return warn(interaction, error);
      vbLog.staff(interaction.user, 'Custom item added', ['➕  A custom role item was added to the shop']);
      return refresh(interaction, itemsPayload('✅ Custom item added. It is in the shop now.'));
    }
  }

  return null;
}

module.exports = { homePayload, membersPayload, themePayload, pricesPayload, logsPayload, discountsPayload, handle };
