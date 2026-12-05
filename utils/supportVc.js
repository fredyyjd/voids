const { EmbedBuilder } = require('discord.js');
const config = require('../config.json');
const createStore = require('./jsonStore');
const { COLOR } = require('./theme');

// Support voice channels the bot made:
// channelId -> { createdAt, emptySince, openerId, targetId, access }
const store = createStore('support_vcs.json', { channels: {} });

const all = () => store.get('channels') || {};
const save = (channels) => store.set('channels', channels);

function add(channelId, info = {}) {
  const channels = all();
  channels[channelId] = { createdAt: Date.now(), emptySince: Date.now(), ...info };
  save(channels);
}

function remove(channelId) {
  const channels = all();
  delete channels[channelId];
  save(channels);
}

const unix = (ms) => Math.floor(ms / 1000);

function duration(ms) {
  const mins = Math.max(1, Math.round(ms / 60000));
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'}`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return `${hours}h${rest ? ` ${rest}m` : ''}`;
}

// Closing a support vc: NO transcript is made. The person gets a DM saying
// their chat is private, the transcript channel only gets a short note that the vc
// happened, and the channel is deleted.
async function closeSupportVc(client, channel, { closedBy = null, reason = null } = {}) {
  const info = all()[channel.id] || {};
  const now = Date.now();

  // 1. DM the person it was for.
  if (info.targetId) {
    const user = await client.users.fetch(info.targetId).catch(() => null);
    if (user) {
      await user
        .send({
          embeds: [
            new EmbedBuilder()
              .setColor(COLOR)
              .setTitle('🔒 Your chat is safe')
              .setDescription(
                'Your support vc has been closed.\n\n' +
                  'Nothing from it was saved. There is no transcript and no recording, it was all private and it will not get out.'
              )
              .setFooter({ text: channel.guild?.name || 'Support' })
              .setTimestamp(),
          ],
        })
        .catch(() => {});
    }
  }

  // 2. A short note in the transcript channel (no chat content).
  const logId = config.transcriptLogChannelId;
  if (logId && !String(logId).startsWith('PUT_')) {
    const logChannel = await client.channels.fetch(logId).catch(() => null);

    if (logChannel?.isTextBased()) {
      const lines = [
        `**Support vc opened by** ${info.openerId ? `<@${info.openerId}>` : 'Unknown'}`,
        `**For** ${info.targetId ? `<@${info.targetId}>` : 'Unknown'}`,
        `**Access** ${info.access === 'management' ? 'Management' : 'Staff'}`,
        `**Opened** <t:${unix(info.createdAt || now)}:f>`,
        `**Closed** <t:${unix(now)}:f>${info.createdAt ? ` (open for ${duration(now - info.createdAt)})` : ''}`,
        `**Closed by** ${closedBy ? `<@${closedBy}>` : reason || 'Unknown'}`,
        '',
        '-# No transcript is kept for support vcs.',
      ];

      await logChannel
        .send({
          embeds: [new EmbedBuilder().setColor(COLOR).setTitle('🆘 Support VC').setDescription(lines.join('\n')).setTimestamp()],
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    }
  }

  // 3. Delete it.
  remove(channel.id);
  await channel.delete(reason || `Support vc closed by ${closedBy || 'the bot'}`).catch(() => {});
}

module.exports = { all, save, add, remove, closeSupportVc };
