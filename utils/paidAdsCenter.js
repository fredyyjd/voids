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
  MessageFlags,
} = require('discord.js');

const { COLOR } = require('./theme');
const { box } = require('./box');
const { hasMaxPerms } = require('./permissions');
const paid = require('./paidAds');

const { money, plainName, itemLine, itemsOf, load, save, newId, parsePrice, syncPanel, MAX_PER_SECTION } = paid;

const SECTION_NAMES = { pings: 'ping', addons: 'add-on', packages: 'package' };
const SECTION_TITLES = { pings: 'Pings', addons: 'Add ons', packages: 'Packages' };
const PANEL_LIMIT = 3800;

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const row = (...components) => new ActionRowBuilder().addComponents(...components);
const button = (id, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style);

const input = (id, label, { style = TextInputStyle.Short, value, placeholder, required = true, max = 100 } = {}) => {
  const field = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(required).setMaxLength(max);
  if (placeholder) field.setPlaceholder(placeholder);
  if (value !== undefined && value !== null && String(value).length) field.setValue(String(value).slice(0, max));
  return row(field);
};

function frame(notice, build) {
  const container = new ContainerBuilder()
    .setAccentColor(COLOR)
    .addTextDisplayComponents(
      text('# 📣  Paid Ads Center\n-# Change prices, add packages and edit the panel from here. The live panel updates by itself.')
    )
    .addSeparatorComponents(gap());

  if (notice) container.addTextDisplayComponents(text(`> ${notice}`));

  build(container);

  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

async function syncNotice(client, base) {
  const result = await syncPanel(client);
  if (result === 'updated') return `${base} The live panel was updated.`;
  if (result === 'failed') return `${base} ⚠️ I couldn't update the live panel. Check I can see that channel.`;
  return `${base} The panel isn't posted yet. Use \`/panel\` (Paid ads) in the channel you want.`;
}

/* ---------- home ---------- */

function homePayload(guild, notice = null) {
  const settings = load();
  const length = paid.panelLength(settings);

  const lines = (section) => {
    const items = itemsOf(settings, section);
    if (!items.length) return '*nothing yet*';
    return items
      .map((i) =>
        section === 'packages'
          ? `${i.emoji ? `${i.emoji} ` : ''}**${plainName(i.name, guild)}** — ${money(i.price)}`
          : plainName(itemLine(i), guild)
      )
      .join('\n');
  };

  const panelLine = settings.panel
    ? `📌 Panel is live in <#${settings.panel.channelId}> and updates by itself.`
    : '📌 Panel not posted yet. Use `/panel` (Paid ads) in the channel you want it in.';

  return frame(length > PANEL_LIMIT ? `⚠️ The panel text is too long (${length}/${PANEL_LIMIT}). Shorten something or it will be cut off.` : notice, (container) => {
    container.addTextDisplayComponents(text(panelLine));
    container.addSeparatorComponents(gap());

    for (const section of ['pings', 'addons', 'packages']) {
      container.addTextDisplayComponents(text(`### ${SECTION_TITLES[section]}\n${lines(section)}`));
    }

    container.addSeparatorComponents(gap());

    for (const section of ['pings', 'addons', 'packages']) {
      const items = itemsOf(settings, section).slice(0, MAX_PER_SECTION);
      if (!items.length) continue;

      container.addActionRowComponents(
        row(
          new StringSelectMenuBuilder()
            .setCustomId(`pac_pick:${section}`)
            .setPlaceholder(`Edit a ${SECTION_NAMES[section]}…`)
            .addOptions(
              items.map((item) => ({
                label: plainName(item.name, guild).slice(0, 100),
                value: item.id,
                description: `${money(item.price)}${item.perDay ? ' per day' : ''}`,
              }))
            )
        )
      );
    }

    container.addActionRowComponents(
      row(
        button('pac_add:pings', 'Add Ping', '🔔', ButtonStyle.Success),
        button('pac_add:addons', 'Add Add-on', '➕', ButtonStyle.Success),
        button('pac_add:packages', 'Add Package', '📦', ButtonStyle.Success)
      ),
      row(
        button('pac_titles', 'Edit Titles', '🏷️'),
        button('pac_text', 'Edit Text', '📝'),
        button('pac_refresh', 'Refresh Panel', '🔄'),
        button('pac_close', 'Close', '✖️')
      )
    );
  });
}

/* ---------- one item ---------- */

function itemPayload(guild, id, notice = null) {
  const settings = load();
  const item = settings.items.find((i) => i.id === id);
  if (!item) return homePayload(guild, '❌ That item no longer exists.');

  const details = [
    `### ${item.emoji ? `${item.emoji} ` : ''}${plainName(item.name, guild)}`,
    `**Price:** ${money(item.price)}${item.perDay ? ' per day' : ''}`,
    `**Section:** ${SECTION_TITLES[item.section]}`,
  ];

  if (item.section === 'packages') details.push(`**Included:** ${item.included}`);
  details.push('', `**Shows on the panel as**\n${item.section === 'packages' ? `${money(item.price)} package` : itemLine(item)}`);

  return frame(notice, (container) => {
    container.addTextDisplayComponents(text(details.join('\n')));
    container.addSeparatorComponents(gap());
    container.addActionRowComponents(
      row(
        button(`pac_price:${id}`, 'Change Price', '💲', ButtonStyle.Primary),
        button(`pac_edit:${id}`, 'Edit Details', '✏️'),
        button(`pac_del:${id}`, 'Delete', '🗑️', ButtonStyle.Danger),
        button('pac_home', 'Back', '⬅️')
      )
    );
  });
}

function deletePayload(guild, id) {
  const item = load().items.find((i) => i.id === id);
  if (!item) return homePayload(guild, '❌ That item no longer exists.');

  return frame(null, (container) => {
    container.addTextDisplayComponents(text(`### Delete **${plainName(item.name, guild)}**?\nIt will be removed from the panel and the order menu.`));
    container.addActionRowComponents(
      row(button(`pac_delyes:${id}`, 'Yes, delete', '🗑️', ButtonStyle.Danger), button(`pac_item:${id}`, 'Cancel', '↩️'))
    );
  });
}

/* ---------- modals ---------- */

function addModal(section) {
  const modal = new ModalBuilder().setCustomId(`pac_add:${section}`).setTitle(`Add a ${SECTION_NAMES[section]}`);

  const nameLabel = section === 'pings' ? 'What it shows (@here, @everyone, role mention)' : section === 'packages' ? 'Package name' : 'Name';

  modal.addComponents(
    input('name', nameLabel, { max: 80, placeholder: section === 'packages' ? 'Diamond Package' : section === 'pings' ? '@here' : 'nitro basic' }),
    input('price', 'Price in AUD', { max: 10, placeholder: '5 or 3.50' })
  );

  if (section === 'addons') {
    modal.addComponents(input('perday', 'Charged per day? (yes or no)', { required: false, max: 3, placeholder: 'no' }));
  }

  if (section === 'packages') {
    modal.addComponents(
      input('emoji', 'Emoji (optional)', { required: false, max: 60, placeholder: '<:gold_star:1576517458943152168>' }),
      input('included', "What's included", { style: TextInputStyle.Paragraph, max: 400, placeholder: 'nitro basic, own channel (7 days), @everyonex1' })
    );
  }

  return modal;
}

function editModal(item) {
  const modal = new ModalBuilder().setCustomId(`pac_edit:${item.id}`).setTitle('Edit details');

  modal.addComponents(input('name', item.section === 'packages' ? 'Package name' : 'Name', { value: item.name, max: 80 }));

  if (item.section === 'addons') {
    modal.addComponents(input('perday', 'Charged per day? (yes or no)', { value: item.perDay ? 'yes' : 'no', required: false, max: 3 }));
  }

  if (item.section === 'packages') {
    modal.addComponents(
      input('emoji', 'Emoji (optional)', { value: item.emoji || '', required: false, max: 60 }),
      input('included', "What's included", { style: TextInputStyle.Paragraph, value: item.included, max: 400 })
    );
  }

  return modal;
}

const priceModal = (item) =>
  new ModalBuilder()
    .setCustomId(`pac_price:${item.id}`)
    .setTitle('Change price')
    .addComponents(input('price', 'New price in AUD', { value: Number(item.price), max: 10 }));

function titlesModal() {
  const s = load();
  return new ModalBuilder()
    .setCustomId('pac_titles')
    .setTitle('Panel titles')
    .addComponents(
      input('main', 'Main title', { value: s.title, max: 150 }),
      input('pings', 'Pings heading', { value: s.sections.pings.title, max: 150 }),
      input('addons', 'Add ons heading', { value: s.sections.addons.title, max: 150 }),
      input('packages', 'Packages heading', { value: s.sections.packages.title, max: 150 })
    );
}

function textModal() {
  const s = load().sections;
  return new ModalBuilder()
    .setCustomId('pac_text')
    .setTitle('Panel text')
    .addComponents(
      input('mtitle', 'Guaranteed Members heading', { value: s.members.title, max: 150 }),
      input('mbody', 'Guaranteed Members text', { style: TextInputStyle.Paragraph, value: s.members.body, max: 600 }),
      input('ptitle', 'Payments heading', { value: s.payments.title, max: 150 }),
      input('pbody', 'Payments text', { style: TextInputStyle.Paragraph, value: s.payments.body, max: 800 })
    );
}

/* ---------- handling ---------- */

const yes = (value) => /^(y|yes|true|1)/i.test(String(value || '').trim());

async function handle(interaction) {
  if (!hasMaxPerms(interaction.member)) {
    return interaction.reply({ content: "You can't use this.", flags: MessageFlags.Ephemeral });
  }

  const id = interaction.customId;
  const [action, arg] = id.split(':');
  const guild = interaction.guild;
  const bad = (message) => interaction.reply({ ...box(`❌ ${message}`), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });

  if (interaction.isButton()) {
    if (action === 'pac_home') return interaction.update(homePayload(guild));
    if (action === 'pac_close') return interaction.update(box('Paid Ads Center closed.'));

    if (action === 'pac_refresh') {
      const result = await syncPanel(interaction.client);
      const notice =
        result === 'updated' ? '🔄 Panel refreshed.' : result === 'failed' ? "⚠️ Couldn't update the panel." : "The panel isn't posted yet. Use `/panel` (Paid ads).";
      return interaction.update(homePayload(guild, notice));
    }

    if (action === 'pac_add') return interaction.showModal(addModal(arg));
    if (action === 'pac_titles') return interaction.showModal(titlesModal());
    if (action === 'pac_text') return interaction.showModal(textModal());
    if (action === 'pac_item') return interaction.update(itemPayload(guild, arg));
    if (action === 'pac_del') return interaction.update(deletePayload(guild, arg));

    if (action === 'pac_price' || action === 'pac_edit') {
      const item = load().items.find((i) => i.id === arg);
      if (!item) return interaction.update(homePayload(guild, '❌ That item no longer exists.'));
      return interaction.showModal(action === 'pac_price' ? priceModal(item) : editModal(item));
    }

    if (action === 'pac_delyes') {
      const settings = load();
      settings.items = settings.items.filter((i) => i.id !== arg);
      save(settings);
      return interaction.update(homePayload(guild, await syncNotice(interaction.client, '🗑️ Deleted.')));
    }

    return null;
  }

  if (interaction.isStringSelectMenu() && action === 'pac_pick') {
    return interaction.update(itemPayload(guild, interaction.values[0]));
  }

  if (!interaction.isModalSubmit()) return null;

  const field = (name) => (interaction.fields.getTextInputValue(name) || '').trim();

  if (action === 'pac_add') {
    const section = arg;
    if (!SECTION_NAMES[section]) return bad('Unknown section.');

    const settings = load();
    if (itemsOf(settings, section).length >= MAX_PER_SECTION) return bad(`You can have at most ${MAX_PER_SECTION} in this section.`);

    const price = parsePrice(field('price'));
    if (price === null) return bad('That price is not a number. Use something like `5` or `3.50`.');

    const item = { id: newId(), section, name: field('name'), price };

    if (section === 'addons') item.perDay = yes(field('perday'));

    if (section === 'packages') {
      item.included = field('included');
      const emoji = field('emoji');
      if (emoji) item.emoji = emoji;
    }

    settings.items.push(item);
    save(settings);

    return interaction.update(homePayload(guild, await syncNotice(interaction.client, `✅ Added **${plainName(item.name, guild)}**.`)));
  }

  if (action === 'pac_price') {
    const price = parsePrice(field('price'));
    if (price === null) return bad('That price is not a number. Use something like `5` or `3.50`.');

    const settings = load();
    const item = settings.items.find((i) => i.id === arg);
    if (!item) return interaction.update(homePayload(guild, '❌ That item no longer exists.'));

    item.price = price;
    save(settings);

    return interaction.update(itemPayload(guild, arg, await syncNotice(interaction.client, `✅ Price is now **${money(price)}**.`)));
  }

  if (action === 'pac_edit') {
    const settings = load();
    const item = settings.items.find((i) => i.id === arg);
    if (!item) return interaction.update(homePayload(guild, '❌ That item no longer exists.'));

    item.name = field('name');

    if (item.section === 'addons') item.perDay = yes(field('perday'));

    if (item.section === 'packages') {
      item.included = field('included');
      const emoji = field('emoji');
      if (emoji) item.emoji = emoji;
      else delete item.emoji;
    }

    save(settings);

    return interaction.update(itemPayload(guild, arg, await syncNotice(interaction.client, '✅ Saved.')));
  }

  if (action === 'pac_titles') {
    const settings = load();
    settings.title = field('main');
    settings.sections.pings.title = field('pings');
    settings.sections.addons.title = field('addons');
    settings.sections.packages.title = field('packages');
    save(settings);

    return interaction.update(homePayload(guild, await syncNotice(interaction.client, '✅ Titles saved.')));
  }

  if (action === 'pac_text') {
    const settings = load();
    settings.sections.members.title = field('mtitle');
    settings.sections.members.body = field('mbody');
    settings.sections.payments.title = field('ptitle');
    settings.sections.payments.body = field('pbody');
    save(settings);

    return interaction.update(homePayload(guild, await syncNotice(interaction.client, '✅ Text saved.')));
  }

  return null;
}

module.exports = { homePayload, handle };
