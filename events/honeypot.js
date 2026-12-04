const fs = require('fs');
const path = require('path');

const { EmbedBuilder, MessageFlags } = require('discord.js');
const { hasBypassRole } = require('../utils/staffBypass');
const tempBans = require('../utils/tempBanManager');

const DATA_FILE = path.join(__dirname, '..', 'data', 'honeypots.json');

// Typing in a honeypot = banned for 7 days. Discord deletes the last 7 days of
// their messages itself (the ban's delete option), the bot doesn't delete anything.
const BAN_MS = 7 * 24 * 60 * 60 * 1000;
const DELETE_SECONDS = 7 * 24 * 60 * 60; // Discord's maximum

const DAY = 24 * 60 * 60 * 1000;
const KEEP_MS = 35 * DAY; // only the last 35 days of times are kept, the all time number is a counter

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

/* ---------- Info button ---------- */

function buildInfo(honeypot) {
  const now = Date.now();
  const times = (honeypot && honeypot.times) || [];
  const within = (ms) => times.filter((t) => now - t < ms).length;

  // Bans from before this update were counted as kicks, they still count towards all time.
  const allTime = Number((honeypot && honeypot.bans) || 0) + Number((honeypot && honeypot.kicks) || 0);

  return new EmbedBuilder()
    .setColor(0x3b82f6)
    .setTitle('🍯 Honeypot Info')
    .setDescription(
      [
        'This channel is a **trap for spam scripts and bots**. Real members have no reason to type here.',
        '',
        '**If you send a message here:**',
        '> 🔨 You are banned for **7 days**',
        '> 🧹 Discord deletes your messages from the last 7 days',
        '> ⏳ You are unbanned automatically when the 7 days are up',
        '',
        '-# Staff with the management roles are never banned.',
      ].join('\n')
    )
    .addFields(
      { name: '🕒 Last 24 hours', value: `**${within(DAY)}**`, inline: true },
      { name: '📅 Last 7 days', value: `**${within(7 * DAY)}**`, inline: true },
      { name: '🗓️ Last 30 days', value: `**${within(30 * DAY)}**`, inline: true },
      { name: '♾️ All time', value: `**${allTime}** people caught`, inline: false }
    )
    .setFooter({ text: 'No reason to type here - type if you dare' });
}

module.exports = {
  name: 'honeypot',

  register(client) {
    client.on('interactionCreate', async (interaction) => {
      try {
        if (!interaction.isButton() || interaction.customId !== 'honeypot_info') return;

        const honeypot = loadData()[interaction.channelId];
        await interaction.reply({ embeds: [buildInfo(honeypot)], flags: MessageFlags.Ephemeral });
      } catch (error) {
        console.error('[HONEYPOT] Info button error:', error);
      }
    });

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
        const now = Date.now();
        honeypot.times = [...(honeypot.times || []), now].filter((t) => now - t < KEEP_MS);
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
