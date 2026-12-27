const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  AttachmentBuilder,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const path = require('path');

const config = require('../config.json');
const extra = require('../extraConfig');
const { isAdmin, hasMaxPerms } = require('./permissions');
const { fail, done, NO_PERMS } = require('./reply');

// Every panel /panel can post. Each one is a function that gets the /panel interaction.

async function tickets(interaction) {
    const { buildTicketPanel } = require('./panelDesign');

    await interaction.channel.send(buildTicketPanel());

    await interaction.reply({
      content: '✅ Panel posted.',
      flags: MessageFlags.Ephemeral,
    });
}

async function services(interaction) {
    const categories = (config.serviceCategories || []).filter(c =>
      c.id === 'building_service' || c.id === 'digging_service'
    );

    if (!categories.length) {
      return interaction.reply({ content: 'No services set up.', flags: MessageFlags.Ephemeral });
    }

    const text = config.servicePanel?.description || 'Pick a service to open a ticket.';
    const footer = config.servicePanel?.footer || 'VoidsCove Services';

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
        .setLabel('How it works')
        .setEmoji('📋')
        .setStyle(ButtonStyle.Secondary)
    );

    const { box } = require('./box');
    const parts = text.split(/\n{2,}/).filter((p) => p.trim());
    await interaction.channel.send({
      ...box([...parts, `-# ${footer}`], { rows: [row, infoRow] }),
      allowedMentions: { parse: [] },
    });

    await interaction.reply({ content: '✅ Panel posted.', flags: MessageFlags.Ephemeral });
}

async function legitPanel(interaction) {
  const legit = require('./legitPanel');

    try {
      const msg = await interaction.channel.send({ embeds: [legit.buildPanelEmbed()] });

      // yes first, then no
      await msg.react(`${legit.YES_EMOJI.name}:${legit.YES_EMOJI.id}`);
      await msg.react(`${legit.NO_EMOJI.name}:${legit.NO_EMOJI.id}`);

      const data = legit.load();
      data[msg.id] = { channelId: msg.channelId, guildId: interaction.guildId };
      legit.save(data);

      return done(interaction, 'Panel posted.');
    } catch (err) {
      console.error('[legit] could not post panel:', err);
      return fail(interaction, "I couldn't post it. Check I can send messages, add reactions and use external emojis there.");
    }
}

async function schematics(interaction) {
  const schem = require('./schematics');

    const countId = extra.schematics.countChannelId;
    const channel =
      (countId && !String(countId).startsWith('PUT_')
        ? await interaction.guild.channels.fetch(countId).catch(() => null)
        : null) || interaction.channel;

    if (!channel || !channel.isTextBased()) {
      return fail(interaction, "I can't find the schematic count channel.");
    }

    // Replace the old panel so there is only ever one auto-updating panel.
    const old = schem.getPanelRef();
    if (old) {
      const oldChannel = await interaction.client.channels.fetch(old.channelId).catch(() => null);
      const oldMessage = oldChannel ? await oldChannel.messages.fetch(old.messageId).catch(() => null) : null;
      if (oldMessage) await oldMessage.delete().catch(() => {});
    }

    const sent = await channel.send(schem.buildPanelMessage()).catch((err) => {
      console.error('[schematics] could not post the panel:', err);
      return null;
    });

    if (!sent) return fail(interaction, "Couldn't post the panel. Check I can send messages + embeds there.");

    schem.setPanelRef({ channelId: channel.id, messageId: sent.id });
    return done(interaction, `Schematic panel posted in ${channel}.`);
}

async function spawners(interaction) {
  const { buildSpawnerPanel, priceState, saveState } = require('../commands/spawner');

  const sent = await interaction.channel.send(buildSpawnerPanel());
  priceState.panelMessageId = sent.id;
  priceState.panelChannelId = sent.channelId;
  saveState();

  return interaction.reply({ content: '✅ Spawner panel posted.', flags: MessageFlags.Ephemeral });
}

async function applications(interaction) {
  const { buildApplicationPanel } = require('./appPanel');
  const appControl = require('./appControl');

  if (!(config.applications || []).length) {
    return interaction.reply({ content: 'No applications set up yet.', flags: MessageFlags.Ephemeral });
  }

  const sent = await interaction.channel.send(buildApplicationPanel());
  appControl.addPanel(sent.channelId, sent.id);

  return interaction.reply({ content: '✅ Panel posted.', flags: MessageFlags.Ephemeral });
}

async function ads(interaction) {
  const { postPanel } = require('./paidAds');

  if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

  try {
    await postPanel(interaction.channel);
  } catch (err) {
    console.error('[paid ads] could not post the panel:', err);
    return fail(interaction, "I couldn't post the panel here. Check I can send messages and attach files in this channel.");
  }

  return done(interaction, 'Paid ads panel posted. Use `/paidad center` to change prices and packages.');
}

module.exports = {
  PANELS: {
    tickets,
    services,
    spawners,
    applications,
    ads,
    legit: legitPanel,
    schematics,
  },
};
