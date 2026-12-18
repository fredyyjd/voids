const { lockAll } = require('../utils/ticketThreads');

// On startup, make sure every ticket channel has the right permissions:
// nobody can type in the channel itself, staff can type in threads.
module.exports = {
  name: 'ready',
  once: true,
  execute(client) {
    lockAll(client).catch((err) => console.error('[ticket perms] failed:', err));
  },
};
