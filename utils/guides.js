const config = require('../config.json');
const overrides = require('./configOverrides');
const { hasMaxPerms } = require('./permissions');

const HIGH_STAFF_ROLE_ID = '1546692052031377568';

const GUIDES = {
  guide: { key: 'guideText', title: 'Guide', command: 'v!guide' },
  staffguide: { key: 'staffGuideText', title: 'Staff Guide', command: 'v!staff guide' },
};

const canUseGuides = (member) => hasMaxPerms(member) || Boolean(member?.roles?.cache?.has(HIGH_STAFF_ROLE_ID));

const guideText = (name) =>
  String(overrides.get(GUIDES[name].key, '') || 'For now, set this in `/config edit`.').slice(0, 4000);

module.exports = { GUIDES, canUseGuides, guideText };
