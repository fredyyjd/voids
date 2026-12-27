const extra = require('../extraConfig');
const config = require('../config.json');

const DEFAULTS = {
  enabled: true,
  bypassRoleIds: [],
  exemptFromAntiNuke: true,
  baseRoleId: null,
  ladder: [],
  manualOnlyRoleIds: [],
  reportChannelId: null,
  staffOfTheWeekRoleId: null,
  staffOfTheWeekAllowBypass: false,
  excludedMessageChannelIds: [],
  excludeTicketChannels: true,

  messages: {
    minChars: 8,
    minWords: 2,
    minGapSeconds: 8,
    maxPerHour: 40,
    maxPerDay: 150,
    conversationWindowMinutes: 15,
    minMessagesForActiveDay: 3,
  },

  tickets: { minCloseAgeSeconds: 120, maxClosesPerHour: 12 },
  giveaways: { minEntrants: 3, minRuntimeSeconds: 300, expectedPerWeek: 1 },
  schematics: { maxPerDay: 10 },

  // Staff with enough points in a week are safe from automatic warnings and
  // strikes. Schematic posts can only make up postPointsMax of those points,
  // so the rest has to come from tickets (closes, claims, renames).
  protection: { points: 10, postPointsMax: 5 },

  // The weekly score comes straight from the staff points:
  // score = counted points / pointsPerScore (2 = 1 score for every 2 points).
  // Warns and strikes take a little off. A week is "ok" from okScore and
  // "strong" (counts towards promotion) from strongScore.
  scoring: {
    pointsPerScore: 2,
    warnPenalty: 1,
    strikePenalty: 3,
    strongScore: 10,
    okScore: 5,
    minActiveDaysForStrong: 0,
    minMessagesForStrong: 0,
    minContributionKinds: 0,
  },

  // everyWeeks: reviewed every N weeks at that rank. strongWeeks: consecutive strong weeks needed.
  // trial → srhelper: easier/faster. mod+: harder, every 2 weeks.
  promotion: {
    trial:    { everyWeeks: 1, strongWeeks: 1 },
    helper:   { everyWeeks: 1, strongWeeks: 2 },
    srhelper: { everyWeeks: 1, strongWeeks: 2 },
    mod:      { everyWeeks: 2, strongWeeks: 4 },
    srmod:    { everyWeeks: 2, strongWeeks: 5 },
  },

  conduct: { warnLookbackDays: 10, strikeLookbackWeeks: 3 },
  strikes: { expiryDays: 60 },

  staffOfTheWeek: { minPoints: 30, minScore: 12, cooldownWeeks: 3, equalMargin: 3, cleanWeeks: 4, minHistoryWeeks: 2, minConsistency: 0.75 },

  maxDowntimeHoursForPromotions: 12,
  historyWeeks: 26,
};

function merge(base, over) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over === undefined ? base : over;
  const out = { ...base };
  for (const [key, value] of Object.entries(over || {})) {
    out[key] =
      value && typeof value === 'object' && !Array.isArray(value) && typeof base[key] === 'object' && !Array.isArray(base[key])
        ? merge(base[key], value)
        : value;
  }
  return out;
}

function isSet(id) {
  return typeof id === 'string' && /^\d{15,25}$/.test(id);
}

const cfg = merge(DEFAULTS, extra.staffManagement || {});

cfg.bypassRoleIds = (cfg.bypassRoleIds || []).filter(isSet);
cfg.manualOnlyRoleIds = (cfg.manualOnlyRoleIds || []).filter(isSet);
cfg.baseRoleId = isSet(cfg.baseRoleId) ? cfg.baseRoleId : null;
cfg.reportChannelId = isSet(cfg.reportChannelId) ? cfg.reportChannelId : null;
cfg.staffOfTheWeekRoleId = isSet(cfg.staffOfTheWeekRoleId) ? cfg.staffOfTheWeekRoleId : null;
cfg.excludedMessageChannelIds = (cfg.excludedMessageChannelIds || []).filter(isSet);

// A ladder role that is also bypass or manual only is dropped, never managed.
const blocked = new Set([...cfg.bypassRoleIds, ...cfg.manualOnlyRoleIds]);
cfg.ladder = (cfg.ladder || []).filter((r) => r && r.key && isSet(r.roleId) && !blocked.has(r.roleId));

cfg.ladderIds = new Set(cfg.ladder.map((r) => r.roleId));
cfg.managedRoleIds = new Set(
  [...cfg.ladderIds, cfg.baseRoleId, cfg.staffOfTheWeekRoleId].filter(Boolean)
);
cfg.loaRoleId = isSet(extra.loa?.roleId) ? extra.loa.roleId : null;

function ticketCategoryIds() {
  const ids = [
    config.ticketCategoryId,
    config.applicationTicketCategoryId,
    config.serviceTicketCategoryId,
    ...Object.values(config.ticketCategoryParents || {}),
    ...Object.values(config.ticketThreadChannels || {}),
    config.applicationLogChannelId,
    config.giveawayHostedChannelId,
  ];
  return new Set(ids.filter(isSet));
}

cfg.ticketCategoryIds = ticketCategoryIds();
cfg.isSet = isSet;
cfg.DEFAULTS = DEFAULTS;

module.exports = cfg;
