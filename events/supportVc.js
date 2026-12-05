const supportVc = require('../utils/supportVc');

// Support voice channels the bot made are closed once they have been empty for 10 minutes.
// (Closing logs it in the transcript channel and deletes it. No transcript is kept.)
const EMPTY_MS = 10 * 60 * 1000;
const CHECK_MS = 60 * 1000;

module.exports = {
  register(client) {
    async function sweep() {
      for (const [id, info] of Object.entries(supportVc.all())) {
        const channel = await client.channels.fetch(id).catch(() => null);

        // Someone deleted it by hand.
        if (!channel) {
          supportVc.remove(id);
          continue;
        }

        if (channel.members.size > 0) {
          if (info.emptySince) {
            const channels = supportVc.all();
            if (channels[id]) {
              channels[id].emptySince = null;
              supportVc.save(channels);
            }
          }
          continue;
        }

        if (!info.emptySince) {
          const channels = supportVc.all();
          if (channels[id]) {
            channels[id].emptySince = Date.now();
            supportVc.save(channels);
          }
        } else if (Date.now() - info.emptySince >= EMPTY_MS) {
          await supportVc.closeSupportVc(client, channel, { reason: 'Closed automatically, empty for 10 minutes' });
        }
      }
    }

    client.once('ready', () => {
      setInterval(() => sweep().catch((err) => console.error('[support vc] sweep failed:', err.message)), CHECK_MS);
    });
  },
};
