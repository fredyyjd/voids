const { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const overrides = require('./configOverrides');
const { hasMaxPerms } = require('./permissions');
const { COLOR } = require('./theme');
const content = require('./guideContent');

const HIGH_STAFF_ROLE_ID = '1546692052031377568';

const GUIDES = {
  guide: { key: 'guideText', title: 'Guide', command: 'v!guide', content: content.SERVER },
  staffguide: { key: 'staffGuideText', title: 'Staff Guide', command: 'v!staff guide', content: content.STAFF },
};

const MENU_PREFIX = 'guide_menu:';

const canUseGuides = (member) => hasMaxPerms(member) || Boolean(member?.roles?.cache?.has(HIGH_STAFF_ROLE_ID));

const guideText = (name) =>
  String(overrides.get(GUIDES[name].key, '') || 'For now, set this in `/config edit`.').slice(0, 4000);

function guidePayload(name, section = 'start') {
  const guide = GUIDES[name];
  const data = guide.content;
  const found = data.sections.find((s) => s.key === section);

  const embed = new EmbedBuilder().setColor(COLOR);

  if (!found) {
    const list = data.sections.map((s) => `${s.emoji}  **${s.label}**`).join('\n');
    const extra = String(overrides.get(guide.key, '') || '').trim();
    const parts = [data.intro, '', list];
    if (extra) parts.push('', extra.slice(0, 1200));
    if (data.credit) parts.push('', `-# ${data.credit}`);
    embed.setTitle(`📖  ${data.title}`).setDescription(parts.join('\n').slice(0, 4000));
  } else {
    embed.setTitle(`${found.emoji}  ${found.label}`).setDescription(found.body.slice(0, 4000)).setFooter({ text: data.title });
  }

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${MENU_PREFIX}${name}`)
    .setPlaceholder('Choose a section…')
    .addOptions([
      { label: 'Overview', value: 'start', emoji: '📖', description: 'Back to the start', default: !found },
      ...data.sections.map((s) => ({
        label: s.label.slice(0, 100),
        value: s.key,
        emoji: s.emoji,
        description: s.hint.slice(0, 100),
        default: found?.key === s.key,
      })),
    ]);

  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}

module.exports = { GUIDES, MENU_PREFIX, canUseGuides, guideText, guidePayload };
