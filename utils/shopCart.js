const fs = require('fs');
const path = require('path');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');
const economy = require('./economy');
const { COLOR } = require('./theme');
const { ITEMS, FOOTER } = require('./economyConfig');
const { ownsItem, grantItem, priceOf, visibleKeys, categoryOf, targetName, applyRole } = require('./shopItems');
const { priv } = require('./box');
const shop = require('./shop');
const mysteryBox = require('./mysteryBox');

const BANNER = path.join(__dirname, '..', 'assets', 'voidscove-banner.png');
const BANNER_NAME = 'voidscove-banner.png';
const MAX_QTY = 10;

const carts = new Map();
const busy = new Set();

const text = (content) => new TextDisplayBuilder().setContent(String(content).slice(0, 3800));
const gap = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);
const countable = (key) => ['entry', 'pass', 'box'].includes(ITEMS[key]?.type);
const forSale = (key) => Boolean(ITEMS[key]) && !ITEMS[key].soon && !economy.isHidden(key);
const buyable = (userId, key) => forSale(key) && (countable(key) || !ownsItem(userId, key));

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

const ends = (d) => (d.endsAt ? ` · ends <t:${Math.floor(d.endsAt / 1000)}:R>` : '');

/* ---------- the shop in the channel ---------- */

const keysOf = (test) => visibleKeys().filter((k) => !ITEMS[k].soon && test(ITEMS[k]));

function groups() {
  return [
    { id: 'colours', title: '🎨  Name Colours', placeholder: 'Pick a name colour', keys: keysOf((i) => i.type === 'colour') },
    {
      id: 'perks',
      title: '🎁  Perks & Roles',
      placeholder: 'Pick a perk or role',
      keys: keysOf((i) => ['perk', 'role', 'feature'].includes(categoryOf(i))),
    },
    { id: 'badges', title: '🏅  Badges & Titles', placeholder: 'Pick a badge or title', keys: keysOf((i) => ['badge', 'title'].includes(i.type)) },
    { id: 'themes', title: '🖼️  Profile Themes', placeholder: 'Pick a profile theme', keys: keysOf((i) => i.type === 'theme') },
  ].filter((g) => g.keys.length);
}

const priceRange = (keys) => {
  const prices = [...new Set(keys.map((k) => priceOf(k).price))].sort((a, b) => a - b);
  if (!prices.length) return '';
  return prices.length === 1 ? `${economy.fmt(prices[0])} each` : `${economy.fmt(prices[0])} – ${economy.fmt(prices[prices.length - 1])}`;
};

const priceTag = (key) => {
  const info = priceOf(key);
  return info.percent ? `~~${economy.fmt(info.base)}~~ **${economy.fmt(info.price)}**` : economy.fmt(info.base);
};

function sectionText(group) {
  const items = group.keys;

  if (group.id === 'colours') {
    return [`**${group.title}**  ·  ${priceRange(items)}`, items.map((k) => `${ITEMS[k].emoji} ${shop.roleTag(ITEMS[k])}`).join('  ')].join('\n');
  }

  if (group.id === 'badges') {
    const badges = items.filter((k) => ITEMS[k].type === 'badge');
    const titles = items.filter((k) => ITEMS[k].type === 'title');
    const lines = [`**${group.title}**`];
    if (badges.length) lines.push(`${badges.map((k) => ITEMS[k].emoji).join(' ')}  ·  badges  ·  ${priceRange(badges)}`);
    if (titles.length) lines.push(`${titles.map((k) => `*${ITEMS[k].titleText}*`).join(', ')}  ·  titles  ·  ${priceRange(titles)}`);
    return lines.join('\n');
  }

  if (group.id === 'themes') {
    return [`**${group.title}**  ·  ${priceRange(items)}`, items.map((k) => `${ITEMS[k].emoji} ${ITEMS[k].name}`).join('  ')].join('\n');
  }

  return [`**${group.title}**`, ...items.map((k) => `${ITEMS[k].emoji} **${ITEMS[k].name}**  ·  ${priceTag(k)}\n-# ${ITEMS[k].desc}`)].join('\n');
}

function pickMenu(group) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`cart_pick:${group.id}`)
      .setPlaceholder(group.placeholder)
      .setMinValues(1)
      .setMaxValues(Math.min(group.keys.length, 5))
      .addOptions(
        group.keys.slice(0, 25).map((k) => ({
          label: ITEMS[k].name.slice(0, 100),
          value: k,
          description: `${economy.fmt(priceOf(k).price)}  ·  ${ITEMS[k].desc}`.slice(0, 100),
          emoji: ITEMS[k].emoji,
        }))
      )
  );
}

// The public shop message. Pass withBanner = false when only editing an existing shop message.
function panelPayload(withBanner = true) {
  const container = new ContainerBuilder().setAccentColor(COLOR);
  const files = [];

  if (withBanner && fs.existsSync(BANNER)) {
    files.push(new AttachmentBuilder(BANNER, { name: BANNER_NAME }));
  }

  if (fs.existsSync(BANNER)) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BANNER_NAME}`))
    );
  }

  const discounts = economy.activeDiscounts();
  const sales = discounts.filter((d) => !d.special);
  const specials = discounts.filter((d) => d.special && ITEMS[d.target.slice(5)] && !economy.isHidden(d.target.slice(5)));
  const note = economy.announcement();

  const header = ['# 🛒  VoidsCove Shop', '-# Pay with Void Bucks. Pick something below and it goes in your own cart.'];
  if (note) header.push(`-# 📢 ${note.text} · announced by <@${note.by}>`);
  for (const d of sales) header.push(`-# 🏷️ ${d.percent}% off ${targetName(d.target)}${ends(d)}`);
  for (const d of specials) header.push(`-# ⭐ ${ITEMS[d.target.slice(5)].name} ${d.percent}% off${ends(d)}`);

  container.addTextDisplayComponents(text(header.join('\n'))).addSeparatorComponents(gap());

  const list = groups();

  list.forEach((group, index) => {
    if (index) container.addSeparatorComponents(new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents(text(sectionText(group)));
  });

  container.addSeparatorComponents(gap());
  for (const group of list) container.addActionRowComponents(pickMenu(group));

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('cart_view').setLabel('My cart').setEmoji('🛒').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('shop_balance').setLabel('Balance').setEmoji('💰').setStyle(ButtonStyle.Secondary)
    )
  );

  container.addTextDisplayComponents(text(`-# ${FOOTER}`));

  const payload = { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: shop.NO_PINGS };
  if (files.length) payload.files = files;
  return payload;
}

/* ---------- your cart (only you see it) ---------- */

function cartFrame(build) {
  const container = new ContainerBuilder().setAccentColor(COLOR);
  build(container);
  return { flags: MessageFlags.IsComponentsV2, components: [container], allowedMentions: shop.NO_PINGS };
}

function cartPayload(userId, notice = null) {
  const cart = cartOf(userId);
  const balance = economy.peek(userId).vb;

  return cartFrame((container) => {
    if (!cart.size) {
      container.addTextDisplayComponents(
        text(['### 🛒  Your cart', notice ? `${notice}\n` : null, '*Nothing in here yet.* Pick something in the shop to add it.'].filter(Boolean).join('\n'))
      );
      return;
    }

    const total = cartTotal(userId);
    const afford = balance + 1e-9 >= total;

    const lines = [...cart].map(([key, qty]) => {
      const item = ITEMS[key];
      return `${item.emoji}  **${item.name}**${qty > 1 ? `  ×${qty}` : ''}  ·  ${economy.fmt(priceOf(key).price * qty)}`;
    });

    container.addTextDisplayComponents(
      text(
        [
          '### 🛒  Your cart',
          notice,
          lines.join('\n'),
          `**Total:** ${economy.fmt(total)}   ·   **Balance:** ${economy.fmt(balance)}`,
          afford ? null : `❌ You need **${economy.fmt(total - balance)}** more. Remove something or earn more VB.`,
        ]
          .filter(Boolean)
          .join('\n\n')
      )
    );

    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cart_remove')
          .setPlaceholder('Take something out')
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

    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('cart_checkout').setLabel(`Checkout  ·  ${economy.fmt(total)}`).setEmoji('✅').setStyle(ButtonStyle.Success).setDisabled(!afford),
        new ButtonBuilder().setCustomId('cart_clear').setLabel('Clear').setEmoji('🗑️').setStyle(ButtonStyle.Danger)
      )
    );
  });
}

/* ---------- cart actions ---------- */

function addToCart(userId, key) {
  const item = ITEMS[key];
  if (!forSale(key)) return { ok: false, line: '❌ That item is not for sale right now.' };
  if (!countable(key) && ownsItem(userId, key)) return { ok: false, line: `❌ You already own **${shop.label(item)}**.` };

  const cart = cartOf(userId);
  const q = cart.get(key) || 0;

  if (countable(key)) {
    if (q >= MAX_QTY) return { ok: false, line: `❌ You can order ${MAX_QTY} of **${item.name}** at most.` };
    cart.set(key, q + 1);
    return { ok: true, line: `✅ Added **${shop.label(item)}**.` };
  }

  if (q) return { ok: false, line: `**${shop.label(item)}** is already in your cart.` };

  cart.set(key, 1);
  return { ok: true, line: `✅ Added **${shop.label(item)}**.` };
}

async function checkout(interaction) {
  const userId = interaction.user.id;
  const cart = cartOf(userId);

  if (!cart.size) return cartPayload(userId, 'Your cart is empty.');
  if (busy.has(userId)) return cartPayload(userId, 'Hold on, your last order is still going through.');

  busy.add(userId);

  try {
    const entries = [...cart];
    const costOf = (key, qty) => priceOf(key).price * qty;
    const total = entries.reduce((sum, [key, qty]) => sum + costOf(key, qty), 0);

    if (!economy.spendVb(userId, total)) {
      return cartPayload(userId, `❌ You need ${economy.fmt(total - economy.peek(userId).vb)} more VB.`);
    }

    const u = economy.user(userId);
    const good = [];
    const bad = [];
    let refunded = 0;
    let boxesBought = 0;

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
          continue;
        }

        const result = grantItem(userId, key, qty);
        if (!result.ok) throw new shop.ShopError("That item can't be bought yet.");

        const name = qty > 1 ? `${qty}× ${item.emoji}  **${item.name}**` : `${item.emoji}  **${item.name}**`;
        if (result.boxes) boxesBought += result.boxes;
        good.push(name);
      } catch (err) {
        if (!(err instanceof shop.ShopError)) console.error('[shop] checkout failed:', err);
        refund(key, qty, err instanceof shop.ShopError ? err.message : 'Something went wrong.');
      }
    }

    cart.clear();

    const boxSent = boxesBought ? await mysteryBox.offer(interaction.client, userId) : null;

    const paid = total - refunded;
    const out = [`## ${good.length ? '✅  Order complete' : '❌  Order failed'}`];
    if (good.length) out.push(good.join('\n'));
    if (bad.length) out.push(bad.join('\n') + '\n-# Those were refunded.');
    out.push(`**Paid:** −${economy.fmt(paid)}\n**New balance:** ${economy.fmt(economy.peek(userId).vb)}`);
    if (colours.length && good.some((l) => l.includes('colour'))) out.push('-# Swap colours any time in `/inv`.');
    if (entries.some(([key]) => categoryOf(ITEMS[key]) === 'profile') && good.length) out.push('-# Pick your title and theme with `/voidscove`, then Edit Profile.');
    if (boxesBought) {
      out.push(boxSent ? '📬  **Check your DMs** to open your Mystery Box now, or wait and open it later in `/inv`.' : "⚠️  I couldn't DM you. Open your Mystery Box from `/inv` instead.");
    }

    const payload = cartFrame((container) => {
      container.addTextDisplayComponents(text(out.join('\n\n')));
      container.addActionRowComponents(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('shop_inv').setLabel('My Inventory').setEmoji('🎒').setStyle(ButtonStyle.Secondary)
        )
      );
    });

    return payload;
  } finally {
    busy.delete(userId);
  }
}

/* ---------- router ---------- */

async function handle(interaction) {
  const id = interaction.customId;
  const userId = interaction.user.id;

  if (interaction.isStringSelectMenu() && id.startsWith('cart_pick:')) {
    const notice = [...new Set(interaction.values)].map((key) => addToCart(userId, key).line).join('\n');

    await interaction.reply(priv(cartPayload(userId, notice)));

    // Editing the shop message puts the dropdowns back to blank so the same item can be picked again.
    interaction.message.edit(panelPayload(false)).catch(() => {});
    return null;
  }

  if (interaction.isButton() && id === 'cart_view') {
    return interaction.reply(priv(cartPayload(userId)));
  }

  if (interaction.isButton() && id === 'cart_clear') {
    cartOf(userId).clear();
    return interaction.update(cartPayload(userId, '🗑️ Cart cleared.'));
  }

  if (interaction.isButton() && id === 'cart_checkout') {
    await interaction.deferUpdate();
    return interaction.editReply(await checkout(interaction));
  }

  if (interaction.isStringSelectMenu() && id === 'cart_remove') {
    const key = interaction.values[0];
    cartOf(userId).delete(key);
    return interaction.update(cartPayload(userId, `🗑️ Took **${ITEMS[key]?.name || 'that item'}** out.`));
  }

  return interaction.reply(priv({ flags: MessageFlags.IsComponentsV2, components: [new ContainerBuilder().setAccentColor(COLOR).addTextDisplayComponents(text('❌ This shop message is out of date. Use the newest shop message in the channel.'))] }));
}

module.exports = { panelPayload, cartPayload, handle };
