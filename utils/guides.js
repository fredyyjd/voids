const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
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
const NAV_PREFIX = 'guide_nav:';

const canUseGuides = (member) => hasMaxPerms(member) || Boolean(member?.roles?.cache?.has(HIGH_STAFF_ROLE_ID));

const guideText = (name) =>
  String(overrides.get(GUIDES[name].key, '') || 'For now, set this in `/config edit`.').slice(0, 4000);

// Home, Back and Next. Pages go round: Overview, every section, then Overview again.
function navRow(name, data, section) {
  const pages = ['start', ...data.sections.map((s) => s.key)];
  const at = Math.max(0, pages.indexOf(section));
  const button = (action, label, emoji, target, disabled = false) =>
    new ButtonBuilder()
      .setCustomId(`${NAV_PREFIX}${name}:${action}:${target}`)
      .setLabel(label)
      .setEmoji(emoji)
      .setStyle(action === 'next' ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(disabled);

  return new ActionRowBuilder().addComponents(
    button('back', 'Back', '⬅️', pages[Math.max(0, at - 1)], at === 0),
    button('home', 'Overview', '📖', 'start', at === 0),
    button('next', 'Next', '➡️', pages[Math.min(pages.length - 1, at + 1)], at === pages.length - 1)
  );
}

function guidePayload(name, section = 'start') {
  const guide = GUIDES[name];
  const data = guide.content;
  const found = data.sections.find((s) => s.key === section);

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`${MENU_PREFIX}${name}`)
    .setPlaceholder('Jump to a topic')
    .addOptions([
      { label: 'Overview', value: 'start', emoji: '📖', default: !found },
      ...data.sections.map((s) => ({
        label: s.label.slice(0, 100),
        value: s.key,
        emoji: s.emoji,
        description: s.hint.slice(0, 100),
        default: found?.key === s.key,
      })),
    ]);

  const rows = [new ActionRowBuilder().addComponents(menu), navRow(name, data, found?.key || 'start')];

  if (!found) {
    const extra = String(overrides.get(guide.key, '') || '').trim();
    return card({
      header: `## 📖  ${data.title}`,
      blocks: [data.intro, data.sections.map((s) => `${s.emoji}  **${s.label}**\n-# ${s.hint}`).join('\n'), extra ? extra.slice(0, 1200) : null],
      footer: data.credit,
      rows,
    });
  }

  return card({
    header: `## ${found.emoji}  ${found.label}`,
    blocks: found.body,
    footer: `${data.title}  ·  ${data.sections.indexOf(found) + 1} of ${data.sections.length}`,
    rows,
  });
}

module.exports = { GUIDES, MENU_PREFIX, NAV_PREFIX, canUseGuides, guideText, guidePayload };
