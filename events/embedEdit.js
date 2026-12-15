const { EmbedBuilder, MessageFlags } = require('discord.js');
const { hasMaxPerms } = require('../utils/permissions');

// Saves the form from /embed change onto the bot's embed.
module.exports = {
  register(client) {
    client.on('interactionCreate', async (interaction) => {
      if (!interaction.isModalSubmit() || !interaction.customId.startsWith('embedchange_')) return;

      const reply = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});

      try {
        if (!hasMaxPerms(interaction.member)) return reply("You can't use this.");

        const [, channelId, messageId] = interaction.customId.split('_');
        const channel = await client.channels.fetch(channelId).catch(() => null);
        const message = channel?.messages ? await channel.messages.fetch(messageId).catch(() => null) : null;

        if (!message || !message.embeds[0]) return reply("❌ I couldn't find that embed any more.");

        const get = (id) => interaction.fields.getTextInputValue(id).trim();
        const title = get('title');
        const description = get('description');
        const footer = get('footer');
        const color = get('color');
        const image = get('image');

        if (!title && !description) return reply('❌ An embed needs a title or some text.');
        if (color && !/^#?[0-9a-fA-F]{6}$/.test(color)) return reply('❌ The color must be a hex code like `#3B82F6`.');
        if (image && !/^https?:\/\//i.test(image)) return reply('❌ The image must be a link starting with https://');

        const old = message.embeds[0];
        const embed = EmbedBuilder.from(old);

        embed.setTitle(title || null);
        embed.setDescription(description || null);
        embed.setFooter(footer ? { text: footer, iconURL: old.footer?.iconURL } : null);
        if (color) embed.setColor(color.startsWith('#') ? color : `#${color}`);
        embed.setImage(image || null);

        await message.edit({ embeds: [embed, ...message.embeds.slice(1)] });
        return reply(`✅ Embed updated: ${message.url}`);
      } catch (err) {
        console.error('[embed change] failed:', err);
        return reply('❌ That did not work. Check the link in the image field and try again.');
      }
    });
  },
};
