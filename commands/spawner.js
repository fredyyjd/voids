// spawner.js — /spawner price  |  panel posted via /panel spawners
// Language: JavaScript (discord.js v14)  |  Runtime: Node.js 20  |  Target: Discord bot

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

// Role pinged on price update
const SPAWNER_PING_ROLE = '1526927178749448354';

// High-staff roles — required to run /spawner price
const HIGH_STAFF_ROLE_IDS = [
  '1526912674649083936', // vouchrole
  '1526913504668287026', // admin
];

function isHighStaff(member) {
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return HIGH_STAFF_ROLE_IDS.some(id => member.roles.cache.has(id));
}

// In-process state — survives until bot restarts
const priceState = {
  // Per-spawner sell/buy prices
  spawners: {
    skeleton:   { sell: '14.7m', buy: '13.7m' },
    pig:        { sell: '8.5m',  buy: '7.5m'  },
    cow:        { sell: '11.2m', buy: '10.2m' },
    iron_golem: { sell: '32.0m', buy: '30.0m' },
    creeper:    { sell: '21.6m', buy: '20.0m' },
  },

  // Panel message reference so /spawner price can edit it live
  panelMessageId:  null,
  panelChannelId:  null,

  // Ping message reference — deleted + re-sent on each update
  priceMessageId:  null,
  priceChannelId:  null,
};

// Custom IDs for the per-spawner price modal
// spawner_price_modal:<spawner_key>
const MODAL_ID_PREFIX = 'spawner_price_modal:';

// Emoji map — Discord custom emoji strings per spawner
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

// Valid price: digits + optional decimal + k/m/b, e.g. 14.7m, 500k, 2b
function validPrice(val) {
  return /^\d+(\.\d+)?[kmb]$/i.test(val.trim());
}

// Build the description block showing all spawner prices
function buildPriceDescription() {
  const lines = [];

  lines.push(`**Buying:** ( You Sell To Us )`);
  for (const [key, prices] of Object.entries(priceState.spawners)) {
    lines.push(`> - ${SPAWNER_EMOJI[key]} ${SPAWNER_LABEL[key]} : **${prices.buy}**`);
  }

  lines.push('');
  lines.push(`**Selling:** ( We Sell To You )`);
  for (const [key, prices] of Object.entries(priceState.spawners)) {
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
  lines.push('📌Note: you can go above the set amount but if you get scammed it\'s not on us and no refund will be investigated');

  return lines.join('\n');
}

// Build the full panel message payload
function buildSpawnerPanel() {
  const embed = new EmbedBuilder()
    .setTitle('<:92274spawner:1540301819115470909> Spawners <:92274spawner:1540301819115470909>')
    .setDescription(buildPriceDescription())
    .setColor(0x57f287);

  // One button per spawner for price updates — row 1 (max 5)
  const priceRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('spawner_price_btn:skeleton')
      .setEmoji({ id: '1540301853433135124', name: '26915skeleton' })
      .setLabel('Skeletons')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('spawner_price_btn:pig')
      .setEmoji({ id: '1578994935745478736', name: '664766minecraftpigpixelemoji' })
      .setLabel('Pig')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('spawner_price_btn:cow')
      .setEmoji({ id: '1578994912265765026', name: '756346minecraftcow' })
      .setLabel('Cow')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('spawner_price_btn:iron_golem')
      .setEmoji({ id: '1578994872570871869', name: '26915irongolen' })
      .setLabel('Iron Golem')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('spawner_price_btn:creeper')
      .setEmoji({ id: '1578994894771458169', name: '458047creeper' })
      .setLabel('Creeper')
      .setStyle(ButtonStyle.Secondary),
  );

  // Ticket open buttons — row 2
  const ticketRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('spawner_open_sell')
      .setLabel('📥 Sell Spawners')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('spawner_open_buy')
      .setLabel('📥 Buy Spawners')
      .setStyle(ButtonStyle.Primary),
  );

  return {
    embeds: [embed],
    components: [priceRow, ticketRow],
    allowedMentions: { parse: [] },
  };
}

// Edit the live panel message if we have a reference to it
async function refreshPanel(client) {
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

// Show the price-update modal for one spawner
function buildPriceModal(spawnerKey) {
  const prices = priceState.spawners[spawnerKey];
  const label  = SPAWNER_LABEL[spawnerKey];

  const modal = new ModalBuilder()
    .setCustomId(`${MODAL_ID_PREFIX}${spawnerKey}`)
    .setTitle(`Update ${label} prices`);

  const sellInput = new TextInputBuilder()
    .setCustomId('modal_sell')
    .setLabel(`Sell price (current: ${prices.sell})`)
    .setPlaceholder('e.g. 15m — type n to skip')
    .setStyle(TextInputStyle.Short)
    .setRequired(false);

  const buyInput = new TextInputBuilder()
    .setCustomId('modal_buy')
    .setLabel(`Buy price (current: ${prices.buy})`)
    .setPlaceholder('e.g. 13m — type n to skip')
    .setStyle(TextInputStyle.Short)
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder().addComponents(sellInput),
    new ActionRowBuilder().addComponents(buyInput),
  );

  return modal;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spawner')
    .setDescription('Spawner commands')
    .addSubcommand(sub =>
      sub
        .setName('price')
        .setDescription('Update all spawner prices at once')
        .addStringOption(opt =>
          opt.setName('skeleton_sell').setDescription('Skeleton sell price (e.g. 14.7m)').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('skeleton_buy').setDescription('Skeleton buy price (e.g. 13.7m)').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('pig_sell').setDescription('Pig sell price').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('pig_buy').setDescription('Pig buy price').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('cow_sell').setDescription('Cow sell price').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('cow_buy').setDescription('Cow buy price').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('iron_golem_sell').setDescription('Iron Golem sell price').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('iron_golem_buy').setDescription('Iron Golem buy price').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('creeper_sell').setDescription('Creeper sell price').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('creeper_buy').setDescription('Creeper buy price').setRequired(false)
        )
    ),

  priceState,
  buildSpawnerPanel,
  MODAL_ID_PREFIX,
  buildPriceModal,
  refreshPanel,
  isHighStaff,
  validPrice,

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'price') {
      if (!isHighStaff(interaction.member)) {
        return interaction.reply({
          content: 'Please ping a high staff member to update the spawner price.',
          flags: MessageFlags.Ephemeral,
        });
      }

      const fields = [
        ['skeleton',   'skeleton_sell',   'skeleton_buy'],
        ['pig',        'pig_sell',        'pig_buy'],
        ['cow',        'cow_sell',        'cow_buy'],
        ['iron_golem', 'iron_golem_sell', 'iron_golem_buy'],
        ['creeper',    'creeper_sell',    'creeper_buy'],
      ];

      const errors  = [];
      const updated = [];

      for (const [key, sellOpt, buyOpt] of fields) {
        const rawSell = interaction.options.getString(sellOpt);
        const rawBuy  = interaction.options.getString(buyOpt);

        if (rawSell && rawSell.toLowerCase() !== 'n') {
          if (!validPrice(rawSell)) { errors.push(`❌ ${SPAWNER_LABEL[key]} sell: \`${rawSell}\` invalid`); continue; }
          priceState.spawners[key].sell = rawSell.trim();
          updated.push(`${SPAWNER_EMOJI[key]} sell → **${rawSell.trim()}**`);
        }
        if (rawBuy && rawBuy.toLowerCase() !== 'n') {
          if (!validPrice(rawBuy)) { errors.push(`❌ ${SPAWNER_LABEL[key]} buy: \`${rawBuy}\` invalid`); continue; }
          priceState.spawners[key].buy = rawBuy.trim();
          updated.push(`${SPAWNER_EMOJI[key]} buy → **${rawBuy.trim()}**`);
        }
      }

      if (errors.length) {
        return interaction.reply({
          content: errors.join('\n') + '\nPrices must include a unit — e.g. `14.7m`, `500k`, `2b`.',
          flags: MessageFlags.Ephemeral,
        });
      }

      if (!updated.length) {
        return interaction.reply({
          content: 'No prices were changed. Pass at least one option, or type `n` to skip a field.',
          flags: MessageFlags.Ephemeral,
        });
      }

      // Edit the live panel
      await refreshPanel(interaction.client);

      // Delete old ping, send new one
      if (priceState.priceMessageId && priceState.priceChannelId) {
        try {
          const oldCh = await interaction.client.channels.fetch(priceState.priceChannelId).catch(() => null);
          if (oldCh) await oldCh.messages.delete(priceState.priceMessageId).catch(() => {});
        } catch {}
      }

      const pingMsg = await interaction.channel.send({
        content: `<@&${SPAWNER_PING_ROLE}> Spawner prices updated:\n${updated.join('\n')}`,
      }).catch(() => null);

      if (pingMsg) {
        priceState.priceMessageId = pingMsg.id;
        priceState.priceChannelId = interaction.channelId;
      }

      return interaction.reply({
        content: `✅ Updated:\n${updated.join('\n')}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
