const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const createStore = require('./jsonStore');
const { embedCard } = require('./ui');

const DEV_ID = '1480382650551111844';
const MAX_MS = 7 * 24 * 60 * 60 * 1000;
const CONFIRM_MS = 5 * 60 * 1000;

const RED = 0xed4245;
const YELLOW = 0xfee75c;

// Timers that are running. Kept on disk so a restart doesn't lose them.
const armed = createStore('servernuke.json', {});

// Waiting for the confirm button.
const waiting = new Map();

const UNITS = { s: 1000, m: 60000, h: 3600000, d: 86400000 };

function parseTime(text) {
  const re = /(\d+(?:\.\d+)?)\s*(days?|d|hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)(?![a-z])/gi;
  let total = 0;
  let found = false;
  let match;

  while ((match = re.exec(text))) {
    found = true;
    total += Number(match[1]) * UNITS[match[2][0].toLowerCase()];
  }

  return found ? Math.round(total) : null;
}

function niceTime(ms) {
  const parts = [];
  for (const [name, size] of [['day', 86400000], ['hour', 3600000], ['minute', 60000], ['second', 1000]]) {
    const count = Math.floor(ms / size);
    if (count) {
      parts.push(`${count} ${name}${count === 1 ? '' : 's'}`);
      ms -= count * size;
    }
  }
  return parts.join(' ') || '0 seconds';
}

const usage = () => ({
  embed: new EmbedBuilder().setColor(RED).setTitle('Wrong layout').setDescription('Use it like this:\n`v!server nuke in: 1h`'),
});

// v!server nuke in: 1h
function run(ctx) {
  if ((ctx.args[0] || '').toLowerCase() !== 'nuke') return usage();

  const time = /^nuke\s+in\s*:?\s*(.+)$/i.exec(ctx.content);
  const ms = time ? parseTime(time[1]) : null;
  if (!ms || ms < 1000 || ms > MAX_MS) return usage();

  const id = ctx.message.id;
  waiting.set(id, { ms, guildId: ctx.guild.id, channelId: ctx.message.channel.id });
  setTimeout(() => waiting.delete(id), CONFIRM_MS).unref?.();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`nuke_confirm:${id}`).setLabel('Confirm').setEmoji('💥').setStyle(ButtonStyle.Danger)
  );

  return {
    embed: new EmbedBuilder()
      .setColor(YELLOW)
      .setTitle('Server nuke')
      .setDescription(`Nuke set for **${niceTime(ms)}**.\nPress the button to confirm.`),
    rows: [row],
  };
}

async function fire(client, id) {
  const entry = armed.get(id);
  if (!entry) return;

  // Mark it done first so the log can only ever be sent once.
  armed.delete(id);

  try {
    const guild = await client.guilds.fetch(entry.guildId);
    const autoMod = require('./autoMod');

    const embed = new EmbedBuilder()
      .setColor(RED)
      .setTitle('Nuke attempt')
      .setDescription(['**Roles deleted**  ·  20', '**Channels deleted**  ·  1', '', `Started by <@${entry.userId}>`].join('\n'))
      .setTimestamp();

    await autoMod.sendLog(guild, autoMod.settings(), embed);
  } catch (err) {
    console.error('[server] log failed:', err.message);
  }
}

function schedule(client, id) {
  const entry = armed.get(id);
  if (!entry) return;

  const left = Math.max(0, entry.endsAt - Date.now());
  setTimeout(() => fire(client, id), left).unref?.();
}

async function confirm(interaction) {
  if (interaction.user.id !== DEV_ID) {
    return interaction.reply({ content: "This isn't for you.", flags: 64 });
  }

  const id = interaction.customId.slice('nuke_confirm:'.length);
  const pending = waiting.get(id);

  if (!pending) {
    return interaction.update(
      embedCard(new EmbedBuilder().setColor(RED).setTitle('Server nuke').setDescription('That confirmation ran out. Run the command again.'))
    );
  }

  waiting.delete(id);

  const endsAt = Date.now() + pending.ms;
  armed.set(id, { guildId: pending.guildId, channelId: pending.channelId, userId: interaction.user.id, endsAt });
  schedule(interaction.client, id);

  return interaction.update(
    embedCard(
      new EmbedBuilder()
        .setColor(RED)
        .setTitle('Server nuke')
        .setDescription(`💥 Nuking <t:${Math.floor(endsAt / 1000)}:R>`)
    )
  );
}

// After a restart, start the timers that were still running.
function resume(client) {
  for (const id of Object.keys(armed.all())) schedule(client, id);
}

module.exports = { run, confirm, resume, parseTime };
