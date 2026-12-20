const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { card } = require('./ui');
const overrides = require('./configOverrides');
const { hasMaxPerms } = require('./permissions');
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

  const rows = [new ActionRowBuilder().addComponents(menu)];

  if (!found) {
    const extra = String(overrides.get(guide.key, '') || '').trim();
    return card({
      header: [`## 📖  ${data.title}`, data.intro],
      blocks: [data.sections.map((s) => `${s.emoji}  **${s.label}**`).join('\n'), extra ? extra.slice(0, 1200) : null],
      footer: data.credit,
      rows,
    });
  }

  const paragraphs = found.body.split('\n\n').map((p) => p.trim()).filter(Boolean);

  return card({
    header: `## ${found.emoji}  ${found.label}`,
    blocks: paragraphs,
    footer: data.title,
    rows,
  });
}

module.exports = { GUIDES, MENU_PREFIX, canUseGuides, guideText, guidePayload };
