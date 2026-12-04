const fs = require('fs');
const path = require('path');

const { hasBypassRole } = require('../utils/staffBypass');
const tempBans = require('../utils/tempBanManager');

const DATA_FILE = path.join(__dirname, '..', 'data', 'honeypots.json');

// Typing in a honeypot = banned for 7 days. Discord deletes the last 7 days of
// their messages itself (the ban's delete option), the bot doesn't delete anything.
const BAN_MS = 7 * 24 * 60 * 60 * 1000;
const DELETE_SECONDS = 7 * 24 * 60 * 60; // Discord's maximum

function loadData() {
  try {
    if (!fs.existsSync(DATA_FILE)) return {};
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (error) {
    console.error('[HONEYPOT] Failed to load data:', error);
    return {};
  }
}

function saveData(data) {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
  } catch (error) {
    console.error('[HONEYPOT] Failed to save data:', error);
  }
}

module.exports = {
  name: 'honeypot',

  register(client) {
    client.on('messageCreate', async (message) => {
      try {
        if (!message.guild) return;
        if (message.author?.bot) return;

        const data = loadData();
        const honeypot = data[message.channel.id];
        if (!honeypot) return;

        const member = message.member;
        if (!member) return;

        // Management bypass roles are never punished.
        if (hasBypassRole(member)) return;

        if (!member.bannable) {
          console.warn(
            `[HONEYPOT] Could not ban ${message.author.tag} (${message.author.id}). Check bot permissions and role position.`
          );
          return;
        }

        await message.guild.members.ban(message.author.id, {
          deleteMessageSeconds: DELETE_SECONDS,
          reason: 'Honeypot triggered (7 day ban)',
        });

        // Unban after 7 days (saved to disk so a restart doesn't lose it).
        const unbanAt = Date.now() + BAN_MS;
        tempBans.addTempBan(message.guild.id, message.author.id, unbanAt);
        tempBans.scheduleUnban(client, message.guild.id, message.author.id, unbanAt);

        honeypot.bans = Number(honeypot.bans || 0) + 1;
        saveData(data);

        console.log(
          `[HONEYPOT] Banned ${message.author.tag} (${message.author.id}) for 7 days in ${message.guild.name}. Total bans: ${honeypot.bans}`
        );
      } catch (error) {
        console.error('[HONEYPOT] Message handling error:', error);
      }
    });
  },
};
