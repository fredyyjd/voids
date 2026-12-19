const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
} = require('discord.js');

const fs = require('fs');
const path = require('path');

const { embedCard } = require('../utils/ui');
const DATA_FILE = path.join(__dirname, '..', 'data', 'honeypots.json');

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
  data: new SlashCommandBuilder()
    .setName('honeypot')
    .setDescription('Set up a honeypot channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  async execute(interaction) {
    // This channel is now a honeypot: the event handler watches it.
    const data = loadData();
    data[interaction.channel.id] = {
      guildId: interaction.guild.id,
      channelId: interaction.channel.id,
      messageId: null,
      bans: 0,
      times: [],
    };

    const embed = new EmbedBuilder()
      .setColor(0x3b82f6)
      .setTitle('Honeypot Channel')
      .setDescription(
        'This is a honeypot made to catch spam scripts and bots, Typing in here will result in a soft ban'
      )
      .setFooter({ text: 'No reason to type here - type if you dare' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('honeypot_info')
        .setLabel('Info')
        .setEmoji('ℹ️')
        .setStyle(ButtonStyle.Primary)
    );

    const message = await interaction.channel.send({ ...embedCard(embed, { rows: [row] }) });

    data[interaction.channel.id].messageId = message.id;
    saveData(data);

    await interaction.reply({ content: '✅ Honeypot is live.', flags: MessageFlags.Ephemeral });
  },
};
