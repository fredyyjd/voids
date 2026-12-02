// spawner.js — /spawner panel | /spawner price
// Language: JavaScript (discord.js v14)  |  Runtime: Node.js  |  Target: Discord bot

const {
  SlashCommandBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  PermissionFlagsBits,
} = require('discord.js');

const { isAdmin } = require('../utils/permissions');

// Role that gets pinged when price updates
const SPAWNER_PING_ROLE = '1526927178749448354';

// High-staff role IDs — running /spawner price without one of these → redirect message
const HIGH_STAFF_ROLE_IDS = [
  '1526912674649083936', // vouchrole (top tier in config)
  '1526913504668287026', // admin role
];

// Max permission = Administrator bypass
function isHighStaff(member) {
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return HIGH_STAFF_ROLE_IDS.some(id => member.roles.cache.has(id));
}

// Stored price state — persists for the lifetime of the process
// { selling: string, buying: string, priceMessageId: string|null, priceChannelId: string|null }
const priceState = {
  selling: '14.7m',
  buying: '13.7m',
  priceMessageId: null,
  priceChannelId: null,
};

// Validates that value contains a k/m/b suffix (case insensitive), e.g. 14.7m, 500k, 2b
function validPrice(val) {
  return /^\d+(\.\d+)?[kmb]$/i.test(val.trim());
}

function buildSpawnerPanel() {
  return {
    embeds: [
      new EmbedBuilder()
        .setDescription(
          `## <:92274spawner:1540301819115470909>__Spawner Price Listings  <:92274spawner:1540301819115470909>__\n\n` +
          `**Buying:** ( You Sell To Us )\n` +
          `> - <:26915skeleton:1540301853433135124> : **${priceState.buying}**\n\n` +
          `**Selling:** ( We Sell To You )\n` +
          `> - <:26915skeleton:1540301853433135124> : **${priceState.selling}**\n\n` +
          `\`\`\`diff\n` +
          `- * MINIMUM 5+ SPAWNERS\n` +
          `- * WE DONT GO FIRST FOR ANY REASON! \n` +
          `- * NEVER TALK IN DMS FOR SPAWNER TRADES! \n` +
          `\`\`\`\n` +
          `### MAKE A TICKET╺╸ 👇👇👇\n\n` +
          `-# <@&1526912674649083936> don't go above 3b3\n` +
          `<@&1526913846776692776> don't go above 5b5\n` +
          `<@&1492833649123393676> don't go above 10b10\n` +
          `<@&1526911450466222203> can go all at once\n\n` +
          `📌Note: you can go above the set amount but if you get scammed it's not on us and no refund will be investigated`
        )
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
          .setStyle(ButtonStyle.Primary)
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('spawner')
    .setDescription('Spawner commands')
    .addSubcommand(sub =>
      sub
        .setName('panel')
        .setDescription('Post the spawner price panel')
    )
    .addSubcommand(sub =>
      sub
        .setName('price')
        .setDescription('Update spawner prices')
        .addStringOption(opt =>
          opt
            .setName('selling')
            .setDescription('Price we sell at (e.g. 14.7m)')
            .setRequired(true)
        )
        .addStringOption(opt =>
          opt
            .setName('buying')
            .setDescription('Price we buy at (e.g. 13.7m)')
            .setRequired(true)
        )
    ),

  priceState,

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    // ── /spawner panel ────────────────────────────────────────────────────────
    if (sub === 'panel') {
      if (!isAdmin(interaction.member)) {
        return interaction.reply({ content: "You can't use this.", flags: MessageFlags.Ephemeral });
      }

      await interaction.channel.send(buildSpawnerPanel());

      return interaction.reply({ content: '✅ Spawner panel posted.', flags: MessageFlags.Ephemeral });
    }

    // ── /spawner price ────────────────────────────────────────────────────────
    if (sub === 'price') {
      if (!isHighStaff(interaction.member)) {
        return interaction.reply({
          content: 'Please ping a high staff member to update the spawner price.',
          flags: MessageFlags.Ephemeral,
        });
      }

      const selling = interaction.options.getString('selling').trim();
      const buying  = interaction.options.getString('buying').trim();

      if (!validPrice(selling) || !validPrice(buying)) {
        return interaction.reply({
          content: '❌ Prices must include a unit — e.g. `14.7m`, `500k`, `2b`.',
          flags: MessageFlags.Ephemeral,
        });
      }

      priceState.selling = selling;
      priceState.buying  = buying;

      // Ping price role — remove old ping, re-ping
      const pingContent = `<@&${SPAWNER_PING_ROLE}> Spawner prices updated — Sell: **${selling}** | Buy: **${buying}**`;

      let pingMsg;
      if (priceState.priceMessageId && priceState.priceChannelId) {
        // delete old ping
        try {
          const oldCh = await interaction.client.channels.fetch(priceState.priceChannelId).catch(() => null);
          if (oldCh) await oldCh.messages.delete(priceState.priceMessageId).catch(() => {});
        } catch {}
      }

      pingMsg = await interaction.channel.send({ content: pingContent }).catch(() => null);
      if (pingMsg) {
        priceState.priceMessageId  = pingMsg.id;
        priceState.priceChannelId  = interaction.channelId;
      }

      return interaction.reply({
        content: `✅ Prices updated — Selling: **${selling}** | Buying: **${buying}**`,
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
