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

const MODAL_ID_PREFIX = 'spawner_price_modal:';

function validPrice(val) {
  return /^\d+(\.\d+)?[kmb]$/i.test(val.trim());
}

function buildPriceDescription() {
  const lines = [];

  const buying = Object.entries(priceState.spawners).filter(([, p]) => isListed(p.buy));
  const selling = Object.entries(priceState.spawners).filter(([, p]) => isListed(p.sell));

  lines.push('**Buying:** ( You Sell To Us )');
  if (!buying.length) lines.push('> - None right now');
  for (const [key, prices] of buying) {
    lines.push(`> - ${SPAWNER_EMOJI[key]} ${SPAWNER_LABEL[key]} : **${prices.buy}**`);
  }

  lines.push('');
  lines.push('**Selling:** ( We Sell To You )');
  if (!selling.length) lines.push('> - None right now');
  for (const [key, prices] of selling) {
    lines.push(`> - ${SPAWNER_EMOJI[key]} ${SPAWNER_LABEL[key]} : **${prices.sell}**`);
  }

  lines.push('');
  lines.push('```diff');
  lines.push('- * MINIMUM 5+ SPAWNERS');
  lines.push('- * WE DONT GO FIRST FOR ANY REASON! ');
  lines.push('- * NEVER TALK IN DMS FOR SPAWNER TRADES! ');
  lines.push('```');
  lines.push('### MAKE A TICKET╺╸ 👇👇👇');
  lines.push('');
  lines.push(`-# <@&1526912674649083936> don't go above 3b3`);
  lines.push(`<@&1526913846776692776> don't go above 5b5`);
  lines.push(`<@&1492833649123393676> don't go above 10b10`);
  lines.push(`<@&1526911450466222203> can go all at once`);
  lines.push('');
  lines.push("📌Note: you can go above the set amount but if you get scammed it's not on us and no refund will be investigated");

  return lines.join('\n');
}
function buildSpawnerPanel() {
  return {
    embeds: [
      new EmbedBuilder()
        .setTitle('<:92274spawner:1540301819115470909> Spawners <:92274spawner:1540301819115470909>')
        .setDescription(buildPriceDescription())
        .setColor(0x57f287),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('spawner_open_sell')
          .setLabel('📥 Sell Spawners')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId('spawner_open_buy')
          .setLabel('📥 Buy Spawners')
          .setStyle(ButtonStyle.Primary),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}
function buildPricePanel() {
  const embed = new EmbedBuilder()
    .setTitle('🏪 Update Spawner Prices')
    .setDescription('Click a spawner to update its buy/sell price.')
    .setColor(0x57f287);
  const keys = Object.keys(priceState.spawners);
  const row  = new ActionRowBuilder();

  for (const key of keys.slice(0, 5)) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`spawner_price_btn:${key}`)
        .setLabel(SPAWNER_LABEL[key])
        .setEmoji(parseEmoji(SPAWNER_EMOJI[key]))
        .setStyle(ButtonStyle.Secondary),
    );
  }

  return { embeds: [embed], components: [row], flags: MessageFlags.Ephemeral };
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
    await msg.edit(buildSpawnerPanel());
  } catch (err) {
    console.error('[spawner] could not refresh panel:', err);
  }
}

function showPrice(value) {
  return isListed(value) ? value : 'not listed';
}

function buildPriceModal(spawnerKey) {
  const prices = priceState.spawners[spawnerKey];
  const label  = SPAWNER_LABEL[spawnerKey];

  return new ModalBuilder()
    .setCustomId(`${MODAL_ID_PREFIX}${spawnerKey}`)
    .setTitle(`Update ${label} prices`)
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('modal_sell')
          .setLabel(`Sell price (current: ${showPrice(prices.sell)})`)
          .setPlaceholder('e.g. 15m — type n to skip')
          .setStyle(TextInputStyle.Short)
          .setRequired(false),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('modal_buy')
          .setLabel(`Buy price (current: ${showPrice(prices.buy)})`)
          .setPlaceholder('e.g. 13m — type n to skip')
          .setStyle(TextInputStyle.Short)
          .setRequired(false),
      ),
    );
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spawner')
    .setDescription('Spawner commands')
    .addSubcommand(sub =>
      sub.setName('price').setDescription('Update spawner prices')
    ),

  priceState,
  saveState,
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

      return interaction.reply(buildPricePanel());
    }
  },
};
