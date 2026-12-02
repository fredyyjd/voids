// service-tickets.js — posts the service panel with buttons (not dropdown)
// Only building_service and digging_service remain (regear removed)
const { MessageFlags, SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { isAdmin } = require('../utils/permissions');
const config = require('../config.json');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('services')
    .setDescription('Post the services panel'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return interaction.reply({ content: "You can't use this command.", flags: MessageFlags.Ephemeral });
    }

    const categories = (config.serviceCategories || []).filter(c =>
      c.id === 'building_service' || c.id === 'digging_service'
    );

    if (!categories.length) {
      return interaction.reply({ content: 'No services set up.', flags: MessageFlags.Ephemeral });
    }

    const text    = config.servicePanel?.description || 'Pick a service to open a ticket.';
    const footer  = config.servicePanel?.footer || 'Voids Services';

    // One button per service (max 5 fit in a row)
    const row = new ActionRowBuilder();
    for (const cat of categories.slice(0, 5)) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`service_ticket_open_${cat.id}`)
          .setLabel(String(cat.label || cat.id).slice(0, 80))
          .setStyle(ButtonStyle.Primary)
          .setEmoji(cat.emoji || undefined)
      );
    }

    // How it works button
    const infoRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('service_how_it_works')
        .setLabel('ℹ️ How it works')
        .setStyle(ButtonStyle.Secondary)
    );

    await interaction.channel.send({
      content: `${text}\n\n-# ${footer}`.slice(0, 2000),
      components: [row, infoRow],
    });

    await interaction.reply({ content: 'Panel posted.', flags: MessageFlags.Ephemeral });
  },
};
