const { EmbedBuilder, MessageFlags } = require('discord.js');
const { GUIDES, MENU_PREFIX, NAV_PREFIX, canUseGuides, guidePayload } = require('../utils/guides');
const { hasMaxPerms } = require('../utils/permissions');
const { COLOR } = require('../utils/theme');

const PREFIX = 'v!';
const COOLDOWN_MS = 5000;
const CROSS = '<:red_x_head:1573510477215174869>';
const uses = new Map();

function which(content) {
  const parts = content.slice(PREFIX.length).trim().toLowerCase().split(/\s+/);
  if (parts[0] === 'guide') return 'guide';
  if (parts[0] === 'staff' && parts[1] === 'guide') return 'staffguide';
  return null;
}

async function onMessage(message) {
  if (!message.guild || !message.author || message.author.bot || message.webhookId || message.system) return;

  const raw = message.content || '';
  if (raw.slice(0, PREFIX.length).toLowerCase() !== PREFIX) return;

  const name = which(raw);
  if (!name) return;

  const member = message.member || (await message.guild.members.fetch(message.author.id).catch(() => null));
  if (!member) return;

  if (!canUseGuides(member)) {
    await message.react(CROSS).catch(() => {});
    await message
      .reply({
        embeds: [new EmbedBuilder().setColor(0xed4245).setTitle('❌ No permission').setDescription("You can't use this command.")],
        allowedMentions: { parse: [], repliedUser: false },
      })
      .catch(() => {});
    return;
  }

  if (!hasMaxPerms(member)) {
    const wait = (uses.get(member.id) || 0) + COOLDOWN_MS - Date.now();
    if (wait > 0) {
      await message
        .reply({
          content: `Wait **${Math.ceil(wait / 1000)}s** before using this again.`,
          allowedMentions: { parse: [], repliedUser: false },
        })
        .catch(() => {});
      return;
    }
    uses.set(member.id, Date.now());
  }

  const payload = { ...guidePayload(name), allowedMentions: { parse: [], repliedUser: false } };
  const sent = await message.reply(payload).catch(() => null);
  if (!sent) await message.channel.send({ ...guidePayload(name), allowedMentions: { parse: [] } }).catch(() => {});
}

async function onInteraction(interaction) {
  const id = String(interaction.customId || '');
  let name;
  let section;

  if (interaction.isStringSelectMenu?.() && id.startsWith(MENU_PREFIX)) {
    name = id.slice(MENU_PREFIX.length);
    section = interaction.values[0];
  } else if (interaction.isButton?.() && id.startsWith(NAV_PREFIX)) {
    [name, , section] = id.slice(NAV_PREFIX.length).split(':');
  }

  if (!Object.hasOwn(GUIDES, name || '')) return;

  const payload = { ...guidePayload(name, section), allowedMentions: { parse: [] } };
  const isPrivate = interaction.message.flags.has(MessageFlags.Ephemeral);

  // High staff flip the posted guide itself.
  if (canUseGuides(interaction.member)) return interaction.update(payload);

  if (name !== 'guide') {
    return interaction.reply({ content: "You can't use this menu.", flags: MessageFlags.Ephemeral });
  }

  // Everyone else reads the server guide in their own private copy.
  if (isPrivate) return interaction.update(payload);
  return interaction.reply({ ...payload, flags: payload.flags | MessageFlags.Ephemeral });
}

module.exports = {
  name: 'guideCommands',

  register(client) {
    client.on('messageCreate', (message) => {
      onMessage(message).catch((err) => console.error('[guide] message error:', err));
    });

    client.on('interactionCreate', (interaction) => {
      onInteraction(interaction).catch((err) => console.error('[guide] menu error:', err));
    });
  },
};
