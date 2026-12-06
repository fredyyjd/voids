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

const SPAWNER_PING_ROLE = '1526927178749448354';

const HIGH_STAFF_ROLE_IDS = [
  '1526912674649083936',
  '1526913504668287026',
];

function isHighStaff(member) {
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return HIGH_STAFF_ROLE_IDS.some(id => member.roles.cache.has(id));
}

// Spawners wreck user will add to — start with skellies only
const priceState = {
  spawners: {
    skeleton: { sell: '14.7m', buy: '13.7m' },
  },

  panelMessageId: null,
  panelChannelId: null,
  priceMessageId: null,
  priceChannelId: null,
};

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

  lines.push('**Buying:** ( You Sell To Us )');
  for (const [key, prices] of Object.entries(priceState.spawners)) {
    lines.push(`> - ${SPAWNER_EMOJI[key]} ${SPAWNER_LABEL[key]} : **${prices.buy}**`);
  }

  lines.push('');
  lines.push('**Selling:** ( We Sell To You )');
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
  lines.push("📌Note: you can go above the set amount but if you get scammed it's not on us and no refund will be investigated");

  return lines.join('\n');
}

// Public panel — only the two ticket buttons, no price buttons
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

// Modal shown to high staff when they use /spawner price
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
          .setLabel(`Sell price (current: ${prices.sell})`)
          .setPlaceholder('e.g. 15m — type n to skip')
          .setStyle(TextInputStyle.Short)
          .setRequired(false),
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('modal_buy')
          .setLabel(`Buy price (current: ${prices.buy})`)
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
      sub
        .setName('price')
        .setDescription('Update spawner prices')
        .addStringOption(opt =>
          opt.setName('spawner').setDescription('Which spawner').setRequired(true)
            .addChoices(
              { name: 'Skeletons',   value: 'skeleton'   },
              { name: 'Pig',         value: 'pig'         },
              { name: 'Cow',         value: 'cow'         },
              { name: 'Iron Golem',  value: 'iron_golem'  },
              { name: 'Creeper',     value: 'creeper'     },
            )
        )
        .addStringOption(opt =>
          opt.setName('sell').setDescription('Sell price (e.g. 14.7m) — type n to skip').setRequired(false)
        )
        .addStringOption(opt =>
          opt.setName('buy').setDescription('Buy price (e.g. 13.7m) — type n to skip').setRequired(false)
        )
    ),

  priceState,
  buildSpawnerPanel,
  buildPriceModal,
  refreshPanel,
  isHighStaff,
  validPrice,
  MODAL_ID_PREFIX,
  SPAWNER_LABEL,
  SPAWNER_EMOJI,

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'price') {
      if (!isHighStaff(interaction.member)) {
        return interaction.reply({
          content: 'Please ping a high staff member to update the spawner price.',
          flags: MessageFlags.Ephemeral,
        });
      }

      const key     = interaction.options.getString('spawner');
      const rawSell = (interaction.options.getString('sell') || '').trim();
      const rawBuy  = (interaction.options.getString('buy')  || '').trim();

      const skipSell = rawSell === '' || rawSell.toLowerCase() === 'n';
      const skipBuy  = rawBuy  === '' || rawBuy.toLowerCase()  === 'n';

      if (skipSell && skipBuy) {
        return interaction.reply({
          content: 'No prices changed — pass at least one value, or type `n` to skip a field.',
          flags: MessageFlags.Ephemeral,
        });
      }

      // Add spawner to state if it doesn't exist yet
      if (!priceState.spawners[key]) {
        priceState.spawners[key] = { sell: '0m', buy: '0m' };
      }

      const errors  = [];
      const updated = [];

      if (!skipSell) {
        if (!validPrice(rawSell)) {
          errors.push(`❌ Sell \`${rawSell}\` invalid — use e.g. \`14.7m\`, \`500k\`, \`2b\``);
        } else {
          priceState.spawners[key].sell = rawSell;
          updated.push(`sell → **${rawSell}**`);
        }
      }
      if (!skipBuy) {
        if (!validPrice(rawBuy)) {
          errors.push(`❌ Buy \`${rawBuy}\` invalid — use e.g. \`13m\`, \`500k\`, \`2b\``);
        } else {
          priceState.spawners[key].buy = rawBuy;
          updated.push(`buy → **${rawBuy}**`);
        }
      }

      if (errors.length) {
        return interaction.reply({ content: errors.join('\n'), flags: MessageFlags.Ephemeral });
      }

      await refreshPanel(interaction.client);

      // Delete old ping, send new one
      if (priceState.priceMessageId && priceState.priceChannelId) {
        try {
          const oldCh = await interaction.client.channels.fetch(priceState.priceChannelId).catch(() => null);
          if (oldCh) await oldCh.messages.delete(priceState.priceMessageId).catch(() => {});
        } catch {}
      }

      const pingMsg = await interaction.channel.send({
        content: `<@&${SPAWNER_PING_ROLE}> ${SPAWNER_EMOJI[key]} **${SPAWNER_LABEL[key]}** prices updated — ${updated.join(' | ')}`,
      }).catch(() => null);

      if (pingMsg) {
        priceState.priceMessageId = pingMsg.id;
        priceState.priceChannelId = interaction.channelId;
      }

      return interaction.reply({
        content: `✅ ${SPAWNER_LABEL[key]}: ${updated.join(', ')}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
