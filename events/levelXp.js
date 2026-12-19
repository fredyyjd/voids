const levels = require('../utils/levels');

module.exports = {
  name: 'levelXp',

  register(client) {
    client.on('messageCreate', (message) => {
      levels.handleMessage(message).catch((err) => console.error('[levels] message error:', err));
    });
  },
};
