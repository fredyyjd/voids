const {
  SlashCommandBuilder,
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ButtonBuilder,
  ButtonStyle,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');
const fs = require('fs');
const path = require('path');
const config = require('../config.json');
const { isAdmin } = require('../utils/permissions');

const BANNER = 'voidscove-banner.png';

const DESCRIPTIONS = {
  '1526927178749448354': 'Get pinged when we update our spawner prices',
  '1526927249604083904': 'Get pinged for giveaways',
  '1526927287486779566': 'Get pinged for quick drops',
  '1559105095289929758': 'Get pinged for streams',
  '1561287082670948463': 'Get pinged for lootdrops',
  '1536027286724157491': 'Get pinged for partnerships',
  '1529044305824448683': 'Get pinged to revive the chat',
  '1563403342972194896': 'Get pinged for games',
  '1583074593080475931': 'Get pinged when staff are streaming',
  '1583096507970756770': 'Get pinged when we do a poll',
};

const text = (content) => new TextDisplayBuilder().setContent(content);
const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

function buildPanel(rr) {
  const roles = rr.roles.slice(0, 10);
  const container = new ContainerBuilder().setAccentColor(0x3b82f6);
  const files = [];

  const bannerPath = path.join(__dirname, '..', 'assets', BANNER);
  if (fs.existsSync(bannerPath)) {
    files.push(new AttachmentBuilder(bannerPath, { name: BANNER }));
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BANNER}`))
    );
  }

  container.addTextDisplayComponents(text('## Pick your pings'));
  container.addSeparatorComponents(divider());

  roles.forEach((r) => {
    const detail = r.description || DESCRIPTIONS[r.roleId] || r.label || '';
    const title = `${r.emoji ? `${r.emoji}  ` : ''}<@&${r.roleId}>`;

    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text(detail ? `${title}\n${detail}` : title))
        .setButtonAccessory(new ButtonBuilder().setCustomId(`rr_${r.roleId}`).setLabel('Get').setStyle(ButtonStyle.Primary))
    );
  });

  container.addSeparatorComponents(divider());
  container.addTextDisplayComponents(text('-# Press Get to add a role, press it again to remove it.'));

  return { flags: MessageFlags.IsComponentsV2, components: [container], files, allowedMentions: { parse: [] } };
}

module.exports = {
  data: new SlashCommandBuilder().setName('roles').setDescription('Post the reaction roles panel'),

  async execute(interaction) {
    if (!isAdmin(interaction.member)) {
      return interaction.reply({ content: "You can't use this command.", flags: MessageFlags.Ephemeral });
    }

    const rr = config.reactionRoles;
    if (!rr || !rr.roles || rr.roles.length === 0) {
      return interaction.reply({ content: 'No reaction roles set up yet.', flags: MessageFlags.Ephemeral });
    }

    await interaction.channel.send(buildPanel(rr));
    await interaction.reply({ content: '✅ Panel posted.', flags: MessageFlags.Ephemeral });
  },
};
