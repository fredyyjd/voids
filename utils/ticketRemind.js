const { ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionsBitField } = require('discord.js');
const { getMeta, getStaffRoleIds } = require('./ticketManager');
const { box } = require('./box');

const COOLDOWN_MS = 10 * 60 * 1000; // per ticket
const lastSent = new Map(); // channelId -> time

function canRemind(member, channel, meta) {
  if (member.permissions.has(PermissionsBitField.Flags.ManageChannels)) return true;
  if (meta.isThread && meta.claimedBy === member.id) return true;
  if (getStaffRoleIds(meta).some((id) => member.roles.cache.has(id))) return true;

  // Whoever claimed a channel ticket keeps their own access to it.
  const own = channel.permissionOverwrites?.cache.get(member.id);
  return Boolean(own?.allow.has(PermissionsBitField.Flags.ManageMessages));
}

function reminderDm(guild, channel, userId, note) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setLabel('Open ticket')
      .setStyle(ButtonStyle.Link)
      .setURL(`https://discord.com/channels/${guild.id}/${channel.id}`)
  );

  return box(
    [
      '## 🔔  Ticket reminder',
      `Hey <@${userId}>, it seems like you forgot about your ticket in **${guild.name}**.\n**Ticket:** <#${channel.id}>`,
      note ? `**Note from staff**\n${note}` : null,
    ],
    { rows: [row] }
  );
}

// Used by /remind and v!remind. DMs whoever opened the ticket.
async function remind({ guild, channel, member, client, note = null }) {
  const meta = getMeta(channel);
  if (!meta) return { ok: false, text: 'Use this inside a ticket.' };
  if (!canRemind(member, channel, meta)) return { ok: false, text: 'Only ticket staff can do that.' };
  if (meta.userId === member.id) return { ok: false, text: 'This is your own ticket.' };

  const last = lastSent.get(channel.id);
  if (last && last + COOLDOWN_MS > Date.now()) {
    return { ok: false, text: `They were just reminded. Try again <t:${Math.ceil((last + COOLDOWN_MS) / 1000)}:R>.` };
  }

  // Set before sending so two people can't remind at the same moment.
  lastSent.set(channel.id, Date.now());

  try {
    const user = await client.users.fetch(meta.userId);
    await user.send(reminderDm(guild, channel, user.id, note ? String(note).slice(0, 500) : null));
    return { ok: true, text: `Reminded <@${user.id}> in DMs.` };
  } catch {
    lastSent.delete(channel.id);
    return { ok: false, text: `I couldn't DM <@${meta.userId}>. Their DMs are probably off.` };
  }
}

module.exports = { remind };
