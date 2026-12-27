const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');

const createStore = require('../utils/jsonStore');

const { embedCard, embedPayloadFor } = require('../utils/ui');
const store = createStore('spawnerPrices.json', {});

const SPAWNER_PING_ROLE = '1526927178749448354';
const PRICE_ROLE_ID = '1546692052031377568';

function canUpdatePrices(member) {
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return member.roles.cache.has(PRICE_ROLE_ID);
}
const DEFAULT_SPAWNERS = {
  skeleton:   { sell: '14.7m', buy: '13.7m' },
  pig:        { sell: 'n', buy: 'n' },
  cow:        { sell: 'n', buy: 'n' },
  iron_golem: { sell: 'n', buy: 'n' },
  creeper:    { sell: 'n', buy: 'n' },
};

function loadState() {
  const saved = store.all() || {};
  const spawners = {};
  for (const [key, prices] of Object.entries(DEFAULT_SPAWNERS)) {
    const s = (saved.spawners && saved.spawners[key]) || {};
    spawners[key] = {
      sell: typeof s.sell === 'string' && s.sell ? s.sell : prices.sell,
      buy:  typeof s.buy  === 'string' && s.buy  ? s.buy  : prices.buy,
    };
  }
  return {
    spawners,
    panelMessageId: saved.panelMessageId || null,
    panelChannelId: saved.panelChannelId || null,
    priceMessageId: saved.priceMessageId || null,
    priceChannelId: saved.priceChannelId || null,
  };
}

const priceState = loadState();

function saveState() {
  try {
    store.overwriteAll({
      spawners: priceState.spawners,
      panelMessageId: priceState.panelMessageId,
      panelChannelId: priceState.panelChannelId,
      priceMessageId: priceState.priceMessageId,
      priceChannelId: priceState.priceChannelId,
    });
  } catch (err) {
    console.error('[spawner] could not save prices:', err);
  }
}

function isListed(value) {
  const v = String(value || '').trim().toLowerCase();
  return v !== '' && v !== 'n';
}

const SPAWNER_EMOJI = {
  skeleton:   '<:26915skeleton:1540301853433135124>',
  pig:        '<:664766minecraftpigpixelemoji:1578994935745478736>',
  cow:        '<:756346minecraftcow:1578994912265765026>',
  iron_golem: '<:26915irongolen:1578994872570871869>',
  creeper:    '<:458047creeper:1578994894771458169>',
};

const SPAWNER_LABEL = {
  skeleton:   'Skeletons',
  pig:        'Pig',
  cow:        'Cow',
  iron_golem: 'Iron Golem',
  creeper:    'Creeper',
};

const MODAL_ID_PREFIX = 'spawner_stage_modal:';

function validPrice(val) {
  return /^\d+(\.\d+)?[kmb]$/i.test(val.trim());
}

function buildPriceDescription() {
  const lines = [];

  const buying = Object.entries(priceState.spawners).filter(([, p]) => isListed(p.buy));
  const selling = Object.entries(priceState.spawners).filter(([, p]) => isListed(p.sell));

  lines.push('### 📥  We buy');
  if (!buying.length) lines.push('> Nothing right now');
  for (const [key, prices] of buying) {
    lines.push(`> ${SPAWNER_EMOJI[key]} ${SPAWNER_LABEL[key]}  ·  **${prices.buy}**`);
  }

  lines.push('');
  lines.push('### 📤  We sell');
  if (!selling.length) lines.push('> Nothing right now');
  for (const [key, prices] of selling) {
    lines.push(`> ${SPAWNER_EMOJI[key]} ${SPAWNER_LABEL[key]}  ·  **${prices.sell}**`);
  }

  lines.push('');
  lines.push('### ⚠️  Rules');
  lines.push('- Minimum 5 spawners');
  lines.push("- We don't go first for any reason");
  lines.push('- Never trade spawners in DMs');
  lines.push('');
  lines.push('### 🔒  Staff limits');
  lines.push(`<@&1526912674649083936> 3b3`);
  lines.push(`<@&1526913846776692776> 5b5`);
  lines.push(`<@&1492833649123393676> 10b10`);
  lines.push(`<@&1526911450466222203> no limit`);
  lines.push("-# You can go over a limit, but if you get scammed it's not on us and there's no refund.");
  lines.push('');
  lines.push('**Make a ticket below to buy or sell.**');

  return lines.join('\n');
}
function buildSpawnerPanel(message = null) {
  return { ...embedPayloadFor(message, new EmbedBuilder()
        .setTitle('<:92274spawner:1540301819115470909>  Spawners')
        .setDescription(buildPriceDescription())
        .setColor(0x57f287), { rows: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('spawner_open_sell')
          .setLabel('Sell spawners')
          .setEmoji('📥')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('spawner_open_buy')
          .setLabel('Buy spawners')
          .setEmoji('📤')
          .setStyle(ButtonStyle.Primary),
      ),
    ] }), allowedMentions: { parse: [] } };
}
const pending = new Map();

const PING_ON_CONFIRM = true;

function getPending(userId) {
  if (!pending.has(userId)) pending.set(userId, {});
  return pending.get(userId);
}

function clearPending(userId) {
  pending.delete(userId);
}

function describePending(userId) {
  const changes = pending.get(userId) || {};
  const lines = [];
  for (const [key, c] of Object.entries(changes)) {
    const parts = [];
    if (c.sell !== undefined) parts.push(`sell ${isListed(c.sell) ? `**${c.sell}**` : '**not listed**'}`);
    if (c.buy !== undefined) parts.push(`buy ${isListed(c.buy) ? `**${c.buy}**` : '**not listed**'}`);
    if (parts.length) lines.push(`> ${SPAWNER_EMOJI[key]} ${SPAWNER_LABEL[key]} : ${parts.join('  |  ')}`);
  }
  return lines;
}

function buildPricePanel(userId) {
  const pendingLines = describePending(userId);

  const description = [
    'Press a spawner, set its price, then press **Confirm** when you are done.',
    '',
    '- Prices look like `14.7m`, `500k` or `2b`',
    '- Type `n` to hide that side',
    '- Leave a box empty to keep the price',
    '',
    '**Pending changes**',
    pendingLines.length ? pendingLines.join('\n') : '> None yet',
  ].join('\n');

  const embed = new EmbedBuilder()
    .setTitle('🏪 Spawner prices')
    .setDescription(description)
    .setColor(0x57f287);

  const keys = Object.keys(priceState.spawners);
  const row  = new ActionRowBuilder();

  for (const key of keys.slice(0, 5)) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`spawner_stage_btn:${key}`)
        .setLabel(SPAWNER_LABEL[key])
        .setEmoji(parseEmoji(SPAWNER_EMOJI[key]))
        .setStyle(ButtonStyle.Secondary),
    );
  }

  const controls = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('spawner_stage_confirm')
      .setLabel('Confirm')
      .setEmoji('✅')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!pendingLines.length),
    new ButtonBuilder()
      .setCustomId('spawner_stage_cancel')
      .setLabel('Cancel')
      .setEmoji('✖️')
      .setStyle(ButtonStyle.Danger),
  );

  return { ...embedCard(embed, { rows: [row, controls], ephemeral: true }) };
}

async function confirmChanges(client, userId) {
  const changes = pending.get(userId) || {};
  const applied = [];

  for (const [key, c] of Object.entries(changes)) {
    if (!priceState.spawners[key]) continue;
    if (c.sell !== undefined) priceState.spawners[key].sell = c.sell;
    if (c.buy !== undefined) priceState.spawners[key].buy = c.buy;
    applied.push(key);
  }

  pending.delete(userId);
  if (!applied.length) return applied;

  await refreshPanel(client);

  if (PING_ON_CONFIRM && priceState.panelChannelId) {
    const ch = await client.channels.fetch(priceState.panelChannelId).catch(() => null);
    if (ch) {
      await ch.send({
        content: `<@&${SPAWNER_PING_ROLE}> spawner prices were updated`,
        allowedMentions: { roles: [SPAWNER_PING_ROLE] },
      }).catch(() => {});
    }
  }

  return applied;
}

function parseEmoji(str) {
  const match = str.match(/<:([^:]+):(\d+)>/);
  if (!match) return undefined;
  return { name: match[1], id: match[2] };
}

async function refreshPanel(client) {
  saveState();
  if (!priceState.panelMessageId || !priceState.panelChannelId) return;
  try {
    const ch  = await client.channels.fetch(priceState.panelChannelId).catch(() => null);
    if (!ch) return;
    const msg = await ch.messages.fetch(priceState.panelMessageId).catch(() => null);
    if (!msg) return;
    await msg.edit(buildSpawnerPanel(msg));
  } catch (err) {
    console.error('[spawner] could not refresh panel:', err);
  }
}

function showPrice(value) {
  return isListed(value) ? value : 'not listed';
}

function buildPriceModal(spawnerKey, userId) {
  const base = priceState.spawners[spawnerKey];
  const staged = (userId && pending.get(userId) && pending.get(userId)[spawnerKey]) || {};
  const prices = {
    sell: staged.sell !== undefined ? staged.sell : base.sell,
    buy:  staged.buy  !== undefined ? staged.buy  : base.buy,
  };
  const label  = SPAWNER_LABEL[spawnerKey];

  return new ModalBuilder()
    .setCustomId(`${MODAL_ID_PREFIX}${spawnerKey}`)
    .setTitle(`Update ${label} prices`)
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('modal_sell')
          .setLabel(`Sell price (current: ${showPrice(prices.sell)})`)
          .setPlaceholder('e.g. 15m, n = not selling, empty = keep')
          .setStyle(TextInputStyle.Short)
          .setRequired(false),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('modal_buy')
          .setLabel(`Buy price (current: ${showPrice(prices.buy)})`)
          .setPlaceholder('e.g. 13m, n = not buying, empty = keep')
          .setStyle(TextInputStyle.Short)
          .setRequired(false),
      ),
    );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spawner')
    .setDescription('Spawners')
    .addSubcommand(sub =>
      sub.setName('price').setDescription('Update spawner prices')
    ),

  priceState,
  saveState,
  getPending,
  clearPending,
  confirmChanges,
  buildPricePanel,
  isListed,
  buildSpawnerPanel,
  buildPriceModal,
  refreshPanel,
  canUpdatePrices,
  validPrice,
  MODAL_ID_PREFIX,
  SPAWNER_LABEL,
  SPAWNER_EMOJI,

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'price') {
      if (!canUpdatePrices(interaction.member)) {
        return interaction.reply({
          content: 'You don\'t have permission to update spawner prices.',
          flags: MessageFlags.Ephemeral,
        });
      }

      clearPending(interaction.user.id);
      return interaction.reply(buildPricePanel(interaction.user.id));
    }
  },
};
