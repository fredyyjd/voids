const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');
const economy = require('./economy');
const vcTheme = require('./vcTheme');
const vbLog = require('./vbLog');
const { ITEMS, FOOTER, COUNTING } = require('./economyConfig');
const { ownsItem, grantItem, priceOf, priceText, visibleKeys, menuChunks, categoryOf, targetName, applyRole, saleLine } = require('./shopItems');
const shop = require('./shop');
const mysteryBox = require('./mysteryBox');
const { giftBox } = require('./discounts');
const vcShop = require('./vcShop');

const BANNER = path.join(__dirname, '..', 'assets', 'voidscove-banner.png');
const BANNER_NAME = 'voidscove-banner.png';
const MAX_QTY = 5000;
const MAX_CODES = 10;
const PAGE_SIZE = 4;

const carts = new Map();
const busy = new Set();

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const rule = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
const countable = (key) => ['entry', 'pass', 'box', 'discount'].includes(ITEMS[key]?.type);
const forSale = (key) => Boolean(ITEMS[key]) && !ITEMS[key].soon && !economy.isHidden(key);
const capOf = (key) => (ITEMS[key]?.type === 'discount' ? MAX_CODES : MAX_QTY);
const buyable = (userId, key) => forSale(key) && (countable(key) || !ownsItem(userId, key));
const num = (n) => Number(n).toLocaleString('en-US');

function cartOf(userId) {
  if (!carts.has(userId)) carts.set(userId, new Map());
  const cart = carts.get(userId);
  for (const key of [...cart.keys()]) if (!buyable(userId, key)) cart.delete(key);
  return cart;
}

const cartCount = (userId) => [...cartOf(userId).values()].reduce((sum, qty) => sum + qty, 0);

function cartTotal(userId) {
  let total = 0;
  for (const [key, qty] of cartOf(userId)) total += priceOf(key).price * qty;
  return total;
}

function viewOf(key) {
  const item = ITEMS[key];
  if (item?.type === 'colour') return 'colours';
  const category = categoryOf(item || {});
  if (category === 'perk' || category === 'discount') return 'perks';
  return category === 'profile' ? 'profile' : 'roles';
}

const ends = (d) => (d.endsAt ? ` · ends <t:${Math.floor(d.endsAt / 1000)}:R>` : '');

function ownedCount(userId, key) {
  const u = economy.peek(userId);
  const type = ITEMS[key]?.type;
  if (type === 'entry') return u.extra || 0;
  if (type === 'pass') return u.pass || 0;
  if (type === 'box') return u.boxes || 0;
  return null;
}

function buyButton(userId, key, page) {
  const q = cartOf(userId).get(key) || 0;
  const owned = !countable(key) && ownsItem(userId, key);
  const button = new ButtonBuilder().setCustomId(`cart_add:${key}:${page}`);

  if (owned) return button.setLabel('Owned').setEmoji('✔️').setStyle(ButtonStyle.Secondary).setDisabled(true);
  if (q && countable(key)) return button.setLabel(`In cart ×${num(q)}`).setEmoji('🛒').setStyle(ButtonStyle.Success);
  if (q) return button.setLabel('In cart').setEmoji('✅').setStyle(ButtonStyle.Success);
  return button.setLabel('Buy').setEmoji('🛒').setStyle(ButtonStyle.Success);
}

function productText(userId, key) {
  const item = ITEMS[key];
  const info = priceOf(key);
  const name = item.type === 'colour' ? shop.roleTag(item) : `**${item.name}**`;

  let price = `**${economy.fmt(info.base)}**`;
  if (info.percent) price = `~~${economy.fmt(info.base)}~~ **${economy.fmt(info.price)}**  🏷️ **−${info.percent}%**`;
  if (info.special) price = `⭐ ${price}`;

  const have = ownedCount(userId, key);
  const tail = have ? `  ·  you have ${num(have)}` : '';

  return `${item.emoji}  ${name}  ·  ${price}\n-# ${item.desc}${tail}`;
}

function tabsRow(view, count) {
  const tab = (id, label, emoji) =>
    new ButtonBuilder()
      .setCustomId(`cart_tab:${id}:0`)
      .setLabel(label)
      .setEmoji(emoji)
      .setStyle(view === id ? ButtonStyle.Primary : ButtonStyle.Secondary);

  const cartTab = new ButtonBuilder()
    .setCustomId('cart_tab:cart:0')
    .setLabel(count ? `Cart (${num(count)})` : 'Cart')
    .setEmoji('🛒')
    .setStyle(view === 'cart' ? ButtonStyle.Primary : count ? ButtonStyle.Success : ButtonStyle.Secondary);

  return [
    new ActionRowBuilder().addComponents(
      tab('colours', 'Colours', '🎨'),
      tab('perks', 'Perks', '🎁'),
      tab('roles', 'Roles', '👑'),
      tab('profile', 'Profile', '🪪'),
      tab('voidscove', 'Cove', '🏦')
    ),
    new ActionRowBuilder().addComponents(
      cartTab,
      new ButtonBuilder().setCustomId('shop_inv').setLabel('Inventory').setEmoji('🎒').setStyle(ButtonStyle.Secondary)
    ),
  ];
}

function bannerParts(container, withFile = true) {
  const files = [];

  if (fs.existsSync(BANNER)) {
    if (withFile) files.push(new AttachmentBuilder(BANNER, { name: BANNER_NAME }));
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BANNER_NAME}`))
    );
  }

  return files;
}

function newsLines() {
  const discounts = economy.activeDiscounts();
  const sales = discounts.filter((d) => !d.special);
  const specials = discounts.filter((d) => d.special && ITEMS[d.target.slice(5)] && !economy.isHidden(d.target.slice(5)));

  return [
    ...sales.map((d) => saleLine(d)),
    ...specials.map((d) => `⭐ **${ITEMS[d.target.slice(5)].name}**  ·  **${d.percent}% off**${ends(d)}`),
  ];
}

function frame(userId, view, notice, build) {
  const container = new ContainerBuilder().setAccentColor(vcTheme.color());
  const files = bannerParts(container);

  const count = cartCount(userId);
  const greeting = vcTheme.greeting();

  const header = [
    `# ${vcTheme.icon()}  VoidsCove Shop`,
    greeting ? `**${greeting}**` : null,
    '-# Name colours, perks, roles and profile items  ·  paid with Void Bucks',
    `💰  **${economy.fmt(economy.peek(userId).vb)}** in cash   ·   🛒  **${num(count)}** in your cart`,
    ...newsLines().map((line) => `-# ${line}`),
  ].filter(Boolean);

  if (notice) header.push('', `> ${notice}`);

  container
    .addTextDisplayComponents(text(header.join('\n')))
    .addSeparatorComponents(gap())
    .addActionRowComponents(...tabsRow(view, count))
    .addSeparatorComponents(gap());

  build(container);

  container.addSeparatorComponents(gap()).addTextDisplayComponents(text(`-# ${FOOTER}`));

  return { flags: MessageFlags.IsComponentsV2, components: [container], files, allowedMentions: shop.NO_PINGS };
}

function shelf(container, userId, view, title, sub, keys, page) {
  const pages = Math.max(1, Math.ceil(keys.length / PAGE_SIZE));
  const at = Math.min(Math.max(0, page), pages - 1);

  container.addTextDisplayComponents(text(sub ? `${title}\n-# ${sub}` : title));

  if (!keys.length) return container.addTextDisplayComponents(text('*Nothing here right now.*'));

  const shown = keys.slice(at * PAGE_SIZE, (at + 1) * PAGE_SIZE);

  for (const [index, key] of shown.entries()) {
    if (index) container.addSeparatorComponents(rule());

    if (ITEMS[key].soon) {
      container.addTextDisplayComponents(text(`${ITEMS[key].emoji}  **${ITEMS[key].name}**  ·  🕒 Coming soon\n-# ${ITEMS[key].desc}`));
      continue;
    }

    container.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(text(productText(userId, key))).setButtonAccessory(buyButton(userId, key, at))
    );
  }

  if (pages > 1) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`cart_pg:${view}:${at - 1}`).setLabel('Back').setEmoji('⬅️').setStyle(ButtonStyle.Secondary).setDisabled(at === 0),
        new ButtonBuilder().setCustomId('cart_page').setLabel(`${at + 1} / ${pages}`).setStyle(ButtonStyle.Secondary).setDisabled(true),
        new ButtonBuilder().setCustomId(`cart_pg:${view}:${at + 1}`).setLabel('Next').setEmoji('➡️').setStyle(ButtonStyle.Secondary).setDisabled(at >= pages - 1)
      )
    );
  }
}

function pickMenu(container, id, placeholder, free) {
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(id)
        .setPlaceholder(placeholder)
        .setMinValues(1)
        .setMaxValues(Math.min(free.length, 5))
        .addOptions(
          free.map((k) => ({
            label: ITEMS[k].name.slice(0, 100),
            value: k,
            description: `${economy.fmt(priceOf(k).price)}  ·  ${ITEMS[k].desc}`.slice(0, 100),
            emoji: ITEMS[k].emoji,
          }))
        )
    )
  );
}

function colourBody(container, userId, keys) {
  const groupOf = (item) => (item.gradient ? 'Gradient' : item.name.startsWith('Neon') ? 'Neon' : 'Solid');
  const groups = [
    ['Solid', '🎨'],
    ['Neon', '💡'],
    ['Gradient', '🌈'],
  ];

  const lines = ['### 🎨  Name Colours', '-# Only one colour is worn at a time. Pick as many as you like, then check out.'];

  for (const [group, icon] of groups) {
    const list = keys.filter((k) => groupOf(ITEMS[k]) === group);
    if (!list.length) continue;

    const tags = list.map((k) => `${ITEMS[k].emoji} ${shop.roleTag(ITEMS[k])}${ownsItem(userId, k) ? ' ✔️' : cartOf(userId).has(k) ? ' 🛒' : ''}`);
    lines.push('', `${icon}  **${group}**  ·  ${economy.fmt(priceOf(list[0]).price)} each`, tags.join('    '));
  }

  lines.push('', '-# ✔️ you own it   ·   🛒 in your cart');
  container.addTextDisplayComponents(text(lines.join('\n')));

  const free = keys.filter((k) => buyable(userId, k)).slice(0, 25);

  if (!free.length) {
    container.addTextDisplayComponents(text('🎉  You own every colour in the shop.'));
    return;
  }

  pickMenu(container, 'cart_pickcolour', '🛒  Buy colours: pick up to 5', free);
}

function discountBlock(container, userId) {
  const keys = visibleKeys().filter((k) => ITEMS[k].type === 'discount' && !ITEMS[k].soon);
  if (!keys.length) return;

  const lines = [
    '### 🎟️  Discount Codes',
    '-# One-time codes for build, dig and tree gear services. Your code is sent to your DMs after checkout.',
    ...keys.map((k) => {
      const q = cartOf(userId).get(k);
      return `${ITEMS[k].emoji}  **${ITEMS[k].name}**  ·  ${priceText(k)}${q ? `   🛒 ×${q}` : ''}`;
    }),
  ];

  container.addSeparatorComponents(rule()).addTextDisplayComponents(text(lines.join('\n')));
  pickMenu(container, 'cart_pickdisc', '🛒  Buy a discount code', keys);
}

function profileBody(container, userId, keys) {
  const groups = [
    ['Badges', 'badge', '🏅'],
    ['Titles', 'title', '🏷️'],
    ['Themes', 'theme', '🖌️'],
  ];

  const lines = ['### 🪪  Profile Items', '-# They show on your profile in `/voidscove profile`. Pick as many as you like, then check out.'];

  for (const [name, type, icon] of groups) {
    const list = keys.filter((k) => ITEMS[k].type === type);
    if (!list.length) continue;

    lines.push('', `${icon}  **${name}**`);
    for (const k of list) {
      const mark = ownsItem(userId, k) ? ' ✔️' : cartOf(userId).has(k) ? ' 🛒' : '';
      const label = type === 'title' ? `*${ITEMS[k].titleText}*` : `**${ITEMS[k].name}**`;
      lines.push(`${ITEMS[k].emoji}  ${label}  ·  ${economy.fmt(priceOf(k).price)}${mark}`);
    }
  }

  lines.push('', '-# ✔️ you own it   ·   🛒 in your cart');
  container.addTextDisplayComponents(text(lines.join('\n')));

  const free = keys.filter((k) => buyable(userId, k));
  if (!free.length) return container.addTextDisplayComponents(text('🎉  You own every profile item in the shop.'));

  menuChunks(free).forEach((chunk, index) => {
    pickMenu(container, index ? `cart_pickprofile_${index + 1}` : 'cart_pickprofile', index ? '🛒  More profile items' : '🛒  Buy profile items: pick up to 5', chunk);
  });
}

function cartBody(container, userId) {
  const cart = cartOf(userId);
  const balance = economy.peek(userId).vb;

  if (!cart.size) {
    container.addTextDisplayComponents(
      text(['### 🛒  Your cart', '*Nothing in here yet.* Press **Buy** on anything you like in the other tabs.'].join('\n'))
    );
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('cart_go:colours:0').setLabel('Start shopping').setEmoji('🛍️').setStyle(ButtonStyle.Success)
      )
    );
    return;
  }

  const total = cartTotal(userId);
  const afford = balance + 1e-9 >= total;

  const lines = [...cart].map(([key, qty]) => {
    const item = ITEMS[key];
    const each = qty > 1 ? `  ·  ${economy.fmt(priceOf(key).price)} each` : '';
    return `${item.emoji}  **${item.name}**${qty > 1 ? `  ×${num(qty)}` : ''}  ·  **${economy.fmt(priceOf(key).price * qty)}**${each}`;
  });

  container.addTextDisplayComponents(
    text(
      [
        '### 🛒  Your cart',
        lines.join('\n'),
        '',
        `🧾  **Total**  ·  ${economy.fmt(total)}`,
        `💰  **Your cash**  ·  ${economy.fmt(balance)}`,
        afford ? `✨  **After checkout**  ·  ${economy.fmt(balance - total)}` : `❌  **You need ${economy.fmt(total - balance)} more.** Remove something or earn more VB.`,
      ].join('\n')
    )
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('cart_remove')
        .setPlaceholder('Take something out of your cart')
        .addOptions(
          [...cart.keys()].slice(0, 25).map((key) => ({
            label: ITEMS[key].name.slice(0, 100),
            value: key,
            description: 'Remove from cart',
            emoji: ITEMS[key].emoji,
          }))
        )
    )
  );

  const bulk = [...cart.keys()].filter(countable);
  if (bulk.length) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cart_qtypick')
          .setPlaceholder('Change how many of something')
          .addOptions(
            bulk.slice(0, 25).map((key) => ({
              label: ITEMS[key].name.slice(0, 100),
              value: key,
              description: `${economy.fmt(priceOf(key).price)} each  ·  ${cart.get(key)} in cart`.slice(0, 100),
              emoji: ITEMS[key].emoji,
            }))
          )
      )
    );
  }

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('cart_checkout').setLabel(`Checkout  ·  ${economy.fmt(total)}`).setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(!afford),
      new ButtonBuilder().setCustomId('cart_go:colours:0').setLabel('Keep shopping').setEmoji('🛍️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('cart_clear').setLabel('Clear').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
    )
  );
}

function shopPayload(userId, view = 'colours', notice = null, page = 0) {
  const keys = (test) => visibleKeys().filter((k) => test(ITEMS[k]));

  return frame(userId, view, notice, (container) => {
    if (view === 'cart') return cartBody(container, userId);

    if (view === 'voidscove') return vcShop.body(container, userId);

    if (view === 'perks') {
      shelf(container, userId, view, '### 🎁  Perks', 'Press **Buy** and tell me how many. For a big order you can buy up to 5,000 of one perk, as long as you can afford it.', keys((i) => categoryOf(i) === 'perk'), page);
      return discountBlock(container, userId);
    }

    if (view === 'profile') return profileBody(container, userId, keys((i) => categoryOf(i) === 'profile'));

    if (view === 'roles' || view === 'features') {
      return shelf(
        container,
        userId,
        'roles',
        '### 👑  Roles and Perms',
        'Roles and the features they unlock. Buying one gives you the role.',
        keys((i) => ['role', 'feature'].includes(categoryOf(i))),
        page
      );
    }

    return colourBody(container, userId, keys((i) => i.type === 'colour'));
  });
}

function panelPayload(withBanner = true) {
  const container = new ContainerBuilder().setAccentColor(vcTheme.color());
  const files = bannerParts(container, withBanner);

  const note = economy.announcement();
  const greeting = vcTheme.greeting();

  container.addTextDisplayComponents(
    text(
      [
        `# ${vcTheme.icon()}  VoidsCove Shop`,
        greeting ? `**${greeting}**` : null,
        'Spend your Void Bucks (VB) on name colours, perks, roles and profile items.',
      ]
        .filter(Boolean)
        .join('\n')
    )
  );

  const news = [];
  if (note) news.push(`📢 ${note.text}\n-# announced by <@${note.by}>`);
  news.push(...newsLines());

  if (news.length) {
    container.addSeparatorComponents(gap()).addTextDisplayComponents(text(['### 📣  Right now', ...news].join('\n')));
  }

  container
    .addSeparatorComponents(rule())
    .addTextDisplayComponents(
      text(['### 📖  How it works', 'Press **Open Shop** below, press **Buy 🛒** on what you like, then check out from your cart. Only you can see your shop and cart.'].join('\n'))
    )
    .addSeparatorComponents(gap())
    .addTextDisplayComponents(
      text(
        [
          '### 💰  How to earn VB',
          `Chat in the server, count in the counting channel (${COUNTING.reward} VB, once every ${COUNTING.cooldownMs / 3600000} hours) and unlock achievements.`,
        ].join('\n')
      )
    )
    .addSeparatorComponents(gap())
    .addTextDisplayComponents(
      text(['### 🎟️  Discount codes', 'You can buy discount codes for our services (build, dig and tree gear) in the **Perks** tab. 10% off is 50 VB, up to 70% off.'].join('\n'))
    )
    .addSeparatorComponents(gap())
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('cart_open').setLabel('Open Shop').setEmoji('🛍️').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId('shop_balance').setLabel('Balance').setEmoji('💰').setStyle(ButtonStyle.Secondary)
      )
    )
    .addTextDisplayComponents(text(`-# ${FOOTER}`));

  const payload = { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: shop.NO_PINGS };
  if (files.length) payload.files = files;
  return payload;
}

function toggle(userId, key) {
  const item = ITEMS[key];
  if (!forSale(key)) return '❌ That item is not for sale right now.';
  if (!countable(key) && ownsItem(userId, key)) return `❌ You already own **${shop.label(item)}**.`;

  const cart = cartOf(userId);
  const q = cart.get(key) || 0;

  if (countable(key)) {
    if (q >= capOf(key)) return `❌ You can order ${num(capOf(key))} of **${item.name}** at most.`;
    if (cartTotal(userId) + priceOf(key).price > economy.peek(userId).vb + 1e-9) {
      return `❌ You can't afford another **${item.name}**.`;
    }
    cart.set(key, q + 1);
    return `✅ Added **${shop.label(item)}** to your cart.`;
  }

  if (q) {
    cart.delete(key);
    return `🗑️ Took **${shop.label(item)}** out of your cart.`;
  }

  cart.set(key, 1);
  return `✅ Added **${shop.label(item)}** to your cart.`;
}

function limitFor(userId, key) {
  const cart = cartOf(userId);
  const price = priceOf(key).price;
  const others = cartTotal(userId) - (cart.get(key) || 0) * price;
  const room = Math.max(0, Math.floor((economy.peek(userId).vb - others + 1e-9) / price));
  return Math.min(room, capOf(key));
}

function setQty(userId, key, raw) {
  const cart = cartOf(userId);

  if (!countable(key) || !forSale(key)) return '❌ That item is not for sale.';

  const limit = limitFor(userId, key);
  const clean = String(raw).trim().toLowerCase().replace(/,/g, '');
  const want = clean === 'max' || clean === 'all' ? limit : Math.floor(Number(clean));
  const item = ITEMS[key];

  if (!Number.isFinite(want) || want < 0) return '❌ Type a number like 10, or max.';

  if (want > limit) {
    if (!limit) {
      cart.delete(key);
      return `❌ You can't afford any **${item.name}**.`;
    }
    cart.set(key, limit);
    return `❌ You can afford ${num(limit)} at most, so I set it to ${num(limit)}.`;
  }

  if (want === 0) {
    cart.delete(key);
    return `🗑️ Took **${item.name}** out of your cart.`;
  }

  cart.set(key, want);
  return `✅ **${num(want)}× ${shop.label(item)}** is in your cart  ·  ${economy.fmt(priceOf(key).price * want)}`;
}

function qtyModal(userId, key, page, customId = null) {
  const item = ITEMS[key];
  const limit = limitFor(userId, key);
  const have = cartOf(userId).get(key);

  const input = new TextInputBuilder()
    .setCustomId('qty')
    .setLabel(`How many? 1 to ${num(limit)}, or type max`.slice(0, 45))
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('1')
    .setRequired(true)
    .setMaxLength(6);

  if (have) input.setValue(String(have));

  return new ModalBuilder()
    .setCustomId(customId || `cart_bq:${key}:${page}`)
    .setTitle(`Buy ${item.name}`.slice(0, 45))
    .addComponents(new ActionRowBuilder().addComponents(input));
}

async function checkout(interaction) {
  const userId = interaction.user.id;
  const cart = cartOf(userId);

  if (!cart.size) return shopPayload(userId, 'cart', 'Your cart is empty.');
  if (busy.has(userId)) return shopPayload(userId, 'cart', 'Hold on, your last order is still going through.');

  busy.add(userId);

  try {
    const entries = [...cart];
    const costOf = (key, qty) => priceOf(key).price * qty;
    const total = entries.reduce((sum, [key, qty]) => sum + costOf(key, qty), 0);

    if (!economy.spendVb(userId, total)) {
      return shopPayload(userId, 'cart', `❌ You need ${economy.fmt(total - economy.peek(userId).vb)} more VB.`);
    }

    const u = economy.user(userId);
    const good = [];
    const bad = [];
    const bought = [];
    let refunded = 0;
    let boxesBought = 0;
    const codes = [];

    const refund = (key, qty, reason) => {
      const cost = costOf(key, qty);
      economy.addVb(userId, cost);
      refunded += cost;
      bad.push(`❌  **${shop.label(ITEMS[key])}**  ·  ${reason}`);
    };

    const colours = entries.filter(([key]) => ITEMS[key].type === 'colour');

    if (colours.length) {
      const last = colours[colours.length - 1][0];

      try {
        await shop.wearColour(interaction.member, last);
        for (const [key] of colours) {
          u.colours.push(key);
          good.push(`${ITEMS[key].emoji}  **${ITEMS[key].name}** colour`);
          bought.push(`${ITEMS[key].emoji} ${ITEMS[key].name} colour`);
        }
        u.equipped = last;
        economy.touch();
      } catch (err) {
        if (!(err instanceof shop.ShopError)) console.error('[shop] colour checkout failed:', err);
        for (const [key, qty] of colours) refund(key, qty, err instanceof shop.ShopError ? err.message : 'Something went wrong.');
      }
    }

    for (const [key, qty] of entries) {
      const item = ITEMS[key];
      if (item.type === 'colour') continue;

      try {
        if (item.type === 'role' || item.type === 'feature') {
          if (!item.roleId) throw new shop.ShopError('That role is not set up yet. Tell an admin.');
          const ok = await applyRole(interaction.guild, userId, item.roleId);
          if (!ok) throw new shop.ShopError('I could not give the role. My role must be above it.');
          u[item.type === 'role' ? 'roles' : 'features'].push(key);
          economy.touch();
          good.push(item.type === 'role' ? `${item.emoji}  **${item.name}** role` : `${item.emoji}  **${item.name}** unlocked`);
          bought.push(`${item.emoji} ${item.name}`);
          continue;
        }

        const result = grantItem(userId, key, qty);
        if (!result.ok) throw new shop.ShopError("That item can't be bought yet.");

        const name = qty > 1 ? `${num(qty)}× ${item.emoji}  **${item.name}**` : `${item.emoji}  **${item.name}**`;
        if (result.boxes) boxesBought += result.boxes;
        if (result.codes) codes.push(...result.codes);
        good.push(name);
        bought.push(`${qty > 1 ? `${num(qty)}× ` : ''}${item.emoji} ${item.name}`);
      } catch (err) {
        if (!(err instanceof shop.ShopError)) console.error('[shop] checkout failed:', err);
        refund(key, qty, err instanceof shop.ShopError ? err.message : 'Something went wrong.');
      }
    }

    cart.clear();

    const boxSent = boxesBought ? await mysteryBox.offer(interaction.client, userId) : null;

    const paid = total - refunded;
    const out = [`## ${good.length ? '✅  Order complete' : '❌  Order failed'}`];
    if (good.length) out.push(['### 🧾  Receipt', good.join('\n')].join('\n'));
    if (bad.length) out.push(bad.join('\n') + '\n-# Those were refunded.');
    out.push(`💸  **Paid**  ·  −${economy.fmt(paid)}\n💰  **New balance**  ·  ${economy.fmt(economy.peek(userId).vb)}`);
    if (colours.length && good.some((l) => l.includes('colour'))) out.push('-# Swap colours any time in `/inv`.');
    if (entries.some(([key]) => categoryOf(ITEMS[key]) === 'profile') && good.length) out.push('-# Pick your title and theme with `/voidscove profile`, then Edit Profile.');
    if (codes.length) {
      let dmOk = true;
      for (const entry of codes) await interaction.user.send(giftBox(entry)).catch(() => { dmOk = false; });

      out.push(
        ['🎟️  **Your discount code' + (codes.length === 1 ? '' : 's') + '**', codes.map((c) => `\`${c.code}\`  ·  ${c.percent}% off`).join('\n'), dmOk ? '-# Also sent to your DMs. Each code works once.' : "-# I couldn't DM you, so save this now. Each code works once."].join('\n')
      );
    }
    if (boxesBought) {
      out.push(boxSent ? '📬  **Check your DMs** to open your Mystery Box now, or wait and open it later in `/inv`.' : "⚠️  I couldn't DM you. Open your Mystery Box from `/inv` instead.");
    }

    if (bought.length) {
      const extra = codes.length ? [`🎟️  **Codes**  ·  ${codes.map((c) => `\`${c.code}\` (${c.percent}%)`).join(', ')}`] : [];
      vbLog.purchase(interaction.user, bought, paid, economy.peek(userId).vb, extra);
    }

    return frame(userId, 'receipt', null, (container) => {
      container.addTextDisplayComponents(text(out.join('\n\n')));
      container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('cart_go:colours:0').setLabel('Back to the shop').setEmoji('🛍️').setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId('shop_inv').setLabel('My Inventory').setEmoji('🎒').setStyle(ButtonStyle.Secondary)
        )
      );
    });
  } finally {
    busy.delete(userId);
  }
}

async function handle(interaction) {
  const id = interaction.customId;
  const userId = interaction.user.id;

  if (interaction.isButton() && id === 'cart_open') {
    await interaction.reply({ ...shopPayload(userId), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });

    interaction.message.edit(panelPayload(false)).catch(() => {});
    return null;
  }

  if (interaction.isButton()) {
    if (id.startsWith('cart_tab:') || id.startsWith('cart_go:') || id.startsWith('cart_pg:')) {
      const [, view, page] = id.split(':');
      return interaction.update(shopPayload(userId, view, null, Number(page) || 0));
    }

    if (id.startsWith('cart_add:')) {
      const [, key, page] = id.split(':');

      if (ITEMS[key] && countable(key) && forSale(key)) {
        if (limitFor(userId, key) < 1 && !cartOf(userId).has(key)) {
          return interaction.update(shopPayload(userId, viewOf(key), `❌ You can't afford a **${ITEMS[key].name}** yet. It costs ${economy.fmt(priceOf(key).price)}.`, Number(page) || 0));
        }
        return interaction.showModal(qtyModal(userId, key, Number(page) || 0));
      }

      const notice = toggle(userId, key);
      return interaction.update(shopPayload(userId, ITEMS[key] ? viewOf(key) : 'colours', notice, Number(page) || 0));
    }

    if (id === 'cart_clear') {
      cartOf(userId).clear();
      return interaction.update(shopPayload(userId, 'cart', '🗑️ Cart cleared.'));
    }

    if (id === 'cart_checkout') {
      await interaction.deferUpdate();
      return interaction.editReply(await checkout(interaction));
    }
  }

  if (interaction.isStringSelectMenu() && (id === 'cart_pickcolour' || id.startsWith('cart_pickprofile'))) {
    const cart = cartOf(userId);
    let added = 0;

    for (const key of interaction.values) {
      if (!ITEMS[key] || !buyable(userId, key) || cart.has(key)) continue;
      cart.set(key, 1);
      added += 1;
    }

    const what = id === 'cart_pickcolour' ? 'colour' : 'item';
    const notice = added ? `✅ Added ${added} ${what}${added === 1 ? '' : 's'} to your cart.` : 'Those are already in your cart.';
    return interaction.update(shopPayload(userId, id === 'cart_pickcolour' ? 'colours' : 'profile', notice));
  }

  if (interaction.isStringSelectMenu() && id === 'cart_pickdisc') {
    const lines = interaction.values.map((key) => toggle(userId, key));
    return interaction.update(shopPayload(userId, 'perks', lines.join('\n')));
  }

  if (interaction.isStringSelectMenu() && id === 'cart_qtypick') {
    const key = interaction.values[0];
    if (!countable(key) || !cartOf(userId).has(key)) return interaction.update(shopPayload(userId, 'cart', 'That item is not in your cart.'));

    return interaction.showModal(qtyModal(userId, key, 0, `cart_qty:${key}`));
  }

  if (interaction.isModalSubmit() && (id.startsWith('cart_qty:') || id.startsWith('cart_bq:'))) {
    const fromBuy = id.startsWith('cart_bq:');
    const [, key, page] = id.split(':');
    const notice = setQty(userId, key, interaction.fields.getTextInputValue('qty'));
    const payload = fromBuy ? shopPayload(userId, ITEMS[key] ? viewOf(key) : 'perks', notice, Number(page) || 0) : shopPayload(userId, 'cart', notice);

    return interaction.isFromMessage()
      ? interaction.update(payload)
      : interaction.reply({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  }

  if (interaction.isStringSelectMenu() && id === 'cart_remove') {
    const key = interaction.values[0];
    cartOf(userId).delete(key);
    return interaction.update(shopPayload(userId, 'cart', `🗑️ Took **${ITEMS[key]?.name || 'that item'}** out of your cart.`));
  }

  return null;
}

module.exports = { MAX_QTY, shopPayload, panelPayload, handle };
