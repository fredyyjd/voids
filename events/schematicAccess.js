const fs = require('fs');
const path = require('path');

const CHANNEL_ID = '1583654336851091487';
const ROLE_ID = '1583654550147960983';
const TICK = '✅';
const INTRO_TEXT = 'If you want access to the schematics react to the msgs below';
const PANEL_TEXT = 'Schematics access';

const DATA_DIR = process.env.DATA_DIR || '/app/data';
const FILE = path.join(DATA_DIR, 'schematicAccess.json');

let saved = null;

function read() {
  if (saved) return saved;
  try {
    saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    saved = {};
  }
  return saved;
}

function write(data) {
  saved = data;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(data));
  } catch (err) {
    console.error('[schematic access] could not save:', err.message);
  }
}

async function ensure(client) {
  const channel = await client.channels.fetch(CHANNEL_ID).catch(() => null);
  if (!channel?.isTextBased?.()) return;

  const data = read();
  let intro = data.introId ? await channel.messages.fetch(data.introId).catch(() => null) : null;
  let panel = data.panelId ? await channel.messages.fetch(data.panelId).catch(() => null) : null;

  if (!intro || !panel) {
    if (intro) await intro.delete().catch(() => {});
    if (panel) await panel.delete().catch(() => {});

    intro = await channel.send({ content: INTRO_TEXT, allowedMentions: { parse: [] } });
    panel = await channel.send({ content: PANEL_TEXT, allowedMentions: { parse: [] } });
    write({ introId: intro.id, panelId: panel.id });
  }

  await panel.react(TICK).catch((err) => console.error('[schematic access] could not react:', err.message));
}

async function change(client, guildId, userId, give) {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;

  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member || member.user.bot) return;

  if (give) await member.roles.add(ROLE_ID, 'Reacted for schematics access');
  else await member.roles.remove(ROLE_ID, 'Removed reaction for schematics access');
}

module.exports = {
  name: 'schematicAccess',

  register(client) {
    const start = () => ensure(client).catch((err) => console.error('[schematic access] setup failed:', err.message));

    if (client.isReady()) start();
    else client.once('ready', start);

    client.on('raw', (packet) => {
      if (packet.t !== 'MESSAGE_REACTION_ADD' && packet.t !== 'MESSAGE_REACTION_REMOVE') return;

      const d = packet.d;
      if (!d || d.channel_id !== CHANNEL_ID || d.emoji?.name !== TICK) return;
      if (!d.guild_id || d.user_id === client.user?.id) return;
      if (d.message_id !== read().panelId) return;

      change(client, d.guild_id, d.user_id, packet.t === 'MESSAGE_REACTION_ADD').catch((err) =>
        console.error('[schematic access] role change failed:', err.message)
      );
    });
  },
};
