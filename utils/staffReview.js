const { EmbedBuilder } = require('discord.js');
const extra = require('../extraConfig');
const config = require('../config.json');
const cfg = require('./staffConfig');
const records = require('./staffRecords');
const store = require('./staffStore');
const scoring = require('./staffScoring');
const activityCheck = require('./activityCheck');
const { hasBypassRole } = require('./staffBypass');
const { weekStartFor, protection } = require('./staffPoints');

const DAY = 24 * 60 * 60 * 1000;
const BLUE = 0x3b82f6;
const GREEN = 0x57f287;
const RED = 0xed4245;
const GREY = 0x95a5a6;

const LADDER = cfg.ladder;
const rankIndexByKey = new Map(LADDER.map((r, i) => [r.key, i]));

let running = false;
const lastAttempt = new Map();

const reviewId = (week) => `review-${week}`;
const labelOf = (key) => LADDER.find((r) => r.key === key)?.label || key;

/* =========================================================
   ROSTER: who is on the team and what can be done to them
========================================================= */

function classify(member) {
  const roles = member.roles.cache;
  const held = LADDER.map((r, i) => (roles.has(r.roleId) ? i : -1)).filter((i) => i >= 0);
  const hasBase = !!cfg.baseRoleId && roles.has(cfg.baseRoleId);
  const bypass = hasBypassRole(member);

  let manualReason = null;
  if (member.id === member.guild.ownerId) manualReason = 'server owner';
  else if (cfg.manualOnlyRoleIds.some((id) => roles.has(id))) manualReason = 'manual-only rank';
  else if (
    roles.some(
      (r) =>
        r.id !== member.guild.id &&
        !cfg.managedRoleIds.has(r.id) &&
        !cfg.bypassRoleIds.includes(r.id) &&
        r.permissions?.has?.('Administrator')
    )
  ) {
    manualReason = 'holds a manual Administrator role';
  }

  const onLoa = !!cfg.loaRoleId && roles.has(cfg.loaRoleId);

  let rankKey = null;
  let rankLabel = 'Staff (no rank role)';
  let ambiguous = false;
  let extraRoleIds = []; // lower rank roles left over next to their real rank

  if (held.length >= 1) {
    // Holding more than one rank role: their rank is the highest one,
    // and the lower ones are leftovers that get cleaned up.
    const top = Math.max(...held);
    rankKey = LADDER[top].key;
    rankLabel = LADDER[top].label;
    extraRoleIds = held.filter((i) => i !== top).map((i) => LADDER[i].roleId);
  } else if (!hasBase) {
    rankLabel = 'Management';
  }

  let exemptReason = null;
  if (bypass) exemptReason = 'bypass role';
  else if (manualReason) exemptReason = manualReason;

  return { rankKey, rankLabel, hasBase, held, bypass, manual: manualReason, exemptReason, onLoa, ambiguous, extraRoleIds };
}

// Asking the gateway for every member can be rate limited (opcode 8). If that happens
// and the members are already cached from earlier, use the cache instead of failing.
async function fetchAllMembers(guild) {
  try {
    return await guild.members.fetch({ time: 120000 });
  } catch (err) {
    if (guild.members.cache.size > 1) return guild.members.cache;
    throw err;
  }
}

async function buildRoster(guild, week) {
  const members = await fetchAllMembers(guild);
  const roster = new Map();
  const activeIds = new Set(store.weekUserIds(week));

  for (const member of members.values()) {
    if (member.user.bot) continue;

    const info = classify(member);
    const onTeam = info.hasBase || info.held.length > 0;

    // Management only shows up when they actually did something this week.
    if (!onTeam && !(info.exemptReason && activeIds.has(member.id))) continue;
    roster.set(member.id, { member, ...info });
  }

  return { roster, members };
}

/* =========================================================
   PLANNING (one synchronous block, so it is saved atomically)
========================================================= */

function conductFor(userId, from, to, now) {
  const warnFrom = Math.max(from, to - cfg.conduct.warnLookbackDays * DAY);
  return {
    warns: records.warnsBetween(userId, from, to).length,
    strikes: records.strikesBetween(userId, from, to).length,
    recentWarns: records.warnsBetween(userId, warnFrom, to).length,
    recentStrikes: records.strikesBetween(userId, to - cfg.conduct.strikeLookbackWeeks * 7 * DAY, to).length,
    valid: records.validStrikes(userId, now),
  };
}

function snapshotStats(stats, activeDays) {
  return {
    msgs: stats.msgs,
    activeDays,
    handled: stats.handled,
    closed: stats.closed,
    giveaways: stats.giveaways,
    schematics: stats.schematics,
    duties: stats.mod + stats.events,
  };
}

function sotwAllowed(info) {
  return !info.exemptReason || (cfg.staffOfTheWeekAllowBypass && info.bypass && !info.manual);
}

function plan({ week, weekStart, weekEnd, guildId, roster, now = Date.now() }) {
  const degraded = store.downtimeMs(week) > cfg.maxDowntimeHoursForPromotions * 60 * 60 * 1000;
  const entries = {};
  const qualifiers = [];
  const pointWinners = []; // everyone who earned the weekly points target

  for (const [userId, info] of roster) {
    const stats = store.weekStats(week, userId);
    const active = store.activeDays(stats);
    const conduct = conductFor(userId, weekStart, weekEnd, now);
    const prot = protection(userId, weekStart);
    const result = scoring.scoreWeek(stats, active, { warns: conduct.warns, strikes: conduct.strikes }, undefined, prot.counted);

    const entry = {
      rank: info.rankKey,
      rankLabel: info.rankLabel,
      exempt: info.exemptReason,
      loa: info.onLoa,
      stats: snapshotStats(stats, active),
      conduct: {
        warns: conduct.warns,
        strikes: conduct.strikes,
        valid: conduct.valid.length,
      },
      score: result.score,
      points: prot.counted,
      safe: prot.safe,
      strong: result.strong,
      ok: result.ok,
      kinds: result.kinds,
      decision: null,
      rec: 'MAINTAIN',
      reason: '',
    };
    entries[userId] = entry;

    // Leftover lower rank roles (like Sr Helper + Mod) are removed when the review is applied.
    if (!info.exemptReason && info.extraRoleIds.length) {
      entry.cleanup = {
        state: 'pending',
        labels: info.extraRoleIds.map((id) => LADDER.find((r) => r.roleId === id)?.label || 'role'),
      };
    }

    // Staff of the Week: anyone who earned 30+ points this week gets it.
    if (prot.total >= cfg.staffOfTheWeek.minPoints && sotwAllowed(info)) {
      pointWinners.push({ userId, points: Math.round(prot.total * 100) / 100 });
    }

    if (info.exemptReason) {
      entry.rec = 'EXEMPT';
      entry.reason = `Exempt (${info.exemptReason}). No automatic promotion, demotion, strike or timeout.`;

      // Only when management explicitly allows it can a bypass holder win Staff of the Week.
      if (sotwAllowed(info) && !info.onLoa && !degraded && result.strong && result.score >= cfg.staffOfTheWeek.minScore) {
        qualifiers.push({ userId, score: result.score, consistency: 0, kinds: result.kinds });
      }
      continue;
    }

    if (!info.rankKey) {
      entry.rec = 'MANUAL';
      entry.reason = info.ambiguous
        ? 'Holds more than one rank role, so nothing was changed automatically. Fix the roles by hand.'
        : 'Has the Staff role but no rank role, so there is no rank to review. Handle by hand.';
      continue;
    }

    // Weekly result goes into the member's history before anything is decided.
    store.pushHistory(userId, {
      week,
      rank: info.rankKey,
      score: result.score,
      strong: result.strong,
      ok: result.ok,
      kinds: result.kinds,
      activeDays: active,
      loa: info.onLoa,
      // Under the minimum this week (what "Needs improvement" means).
      under: !result.ok && !result.strong && !prot.safe,
    });

    const history = store.getHistory(userId);

    // How many weeks in a row they have been under the minimum, this week included.
    let underStreak = 0;
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].loa) continue;
      if (!history[i].under) break;
      underStreak += 1;
    }
    entry.underStreak = underStreak;
    const idx = rankIndexByKey.get(info.rankKey);

    // 1) Strikes decide demotions: two valid strikes = one step down, once per review.
    if (conduct.valid.length >= records.STRIKES_FOR_DEMOTION) {
      const to = idx > 0 ? LADDER[idx - 1] : null;
      entry.decision = {
        type: to ? 'demote' : 'remove',
        from: info.rankKey,
        to: to ? to.key : null,
        state: 'pending',
        strikeIds: conduct.valid.slice(0, records.STRIKES_FOR_DEMOTION).map((s) => s.id),
      };
      entry.rec = to ? `DEMOTE to ${to.label}` : 'REMOVE from staff team';
      entry.reason = `${conduct.valid.length} valid strikes (limit ${records.STRIKES_FOR_DEMOTION}).`;
      continue;
    }

    if (info.onLoa) {
      entry.rec = 'ON LOA';
      entry.reason = 'On leave. Not judged this week and not counted against promotion progress.';
      continue;
    }

    // 2) Promotion.
    const next = LADDER[idx + 1] || null;
    const progress = scoring.streakAtRank(history, info.rankKey);
    let clean = { ok: true };
    if (conduct.valid.length > 0) clean = { ok: false, why: `${conduct.valid.length} valid strike(s) on record` };
    else if (conduct.recentStrikes > 0) clean = { ok: false, why: 'a strike was issued in the last few weeks' };
    else if (conduct.recentWarns > 0) clean = { ok: false, why: 'recent warning on record' };
    else if (degraded) clean = { ok: false, why: 'activity data for this week is incomplete (bot downtime)' };

    const check = scoring.promotionCheck({ entries: history, rankKey: info.rankKey, nextLabel: next?.label, clean });

    // Kept for the little comment under each person in the report.
    const promoRule = cfg.promotion[info.rankKey];
    entry.promo = {
      autoPromo: Boolean(promoRule && next),
      needed: promoRule ? promoRule.strongWeeks : null,
      strongRun: check.strongRun || 0,
      weeks: check.weeks || 0,
    };

    if (check.eligible) {
      const avg = scoring.averageScore(history, info.rankKey, check.needed);
      entry.decision = { type: 'promote', from: info.rankKey, to: next.key, state: 'pending' };
      entry.rec = `PROMOTE to ${next.label}`;
      entry.reason = `${check.strongRun} strong weeks in a row (avg score ${avg}), clean conduct, ${check.weeks} weeks at ${info.rankLabel}.`;
    } else if (result.strong) {
      entry.rec = 'MAINTAIN';
      entry.reason = `Strong week (${result.score}). Promotion: ${check.why}.`;
    } else if (result.ok) {
      entry.rec = 'MAINTAIN';
      entry.reason = `Acceptable week (${result.score}), not strong enough to count towards promotion.${gapNote(entry)}`;
    } else if (prot.safe) {
      entry.rec = 'MAINTAIN';
      entry.reason = `Score ${result.score} is low, but ${prot.counted} staff points this week keeps them safe from warnings and strikes.`;
    } else {
      entry.rec = 'NEEDS IMPROVEMENT';
      entry.reason = `Score ${result.score} is below the minimum (${prot.counted}/${prot.needed} staff points this week). No automatic action, management follow-up suggested.`;
    }

    // Candidates for Staff of the Week.
    const sotw = cfg.staffOfTheWeek;
    const cons = scoring.consistency(history);
    const clear = conduct.valid.length === 0 && conduct.recentStrikes === 0 && conduct.warns === 0;
    const steady = cons.of >= sotw.minHistoryWeeks && cons.ok / cons.of >= sotw.minConsistency;
    if (!degraded && !entry.decision && clear && steady && result.strong && result.score >= sotw.minScore) {
      qualifiers.push({
        userId,
        score: result.score,
        consistency: cons.of ? cons.ok / cons.of : 0,
        kinds: result.kinds,
      });
    }
  }

  // Staff of the Week: the person with the most points, as long as it is 30 or more.
  // Tie: the higher score wins, then whoever got there first alphabetically by id.
  pointWinners.sort(
    (a, b) =>
      b.points - a.points ||
      (entries[b.userId]?.score || 0) - (entries[a.userId]?.score || 0) ||
      String(a.userId).localeCompare(String(b.userId))
  );
  const winner = pointWinners[0] || null;
  const minPoints = cfg.staffOfTheWeek.minPoints;

  return {
    week,
    weekStart,
    weekEnd,
    guildId,
    startedAt: now,
    status: 'applying',
    degraded,
    entries,
    sotw: {
      state: 'pending',
      winner: winner ? winner.userId : null,
      winners: winner ? [winner.userId] : [],
      points: winner ? { [winner.userId]: winner.points } : {},
      others: pointWinners.slice(1).map((w) => ({ userId: w.userId, points: w.points })),
      reason: winner
        ? `Most staff points this week (needs ${minPoints}+).`
        : `Nobody earned ${minPoints}+ staff points this week.`,
    },
    report: { parts: 0, sent: 0, done: false },
  };
}

function gapNote(entry) {
  const need = cfg.protection.points - (entry.points || 0);
  return need > 0 ? ` Needs ${Math.ceil(need)} more points this week to be safe.` : '';
}

/* =========================================================
   APPLYING ROLE CHANGES (idempotent, bypass roles are never touched)
========================================================= */

function assertSafe(roleId) {
  if (cfg.bypassRoleIds.includes(roleId)) throw new Error('refusing to touch a bypass role');
  if (!cfg.managedRoleIds.has(roleId)) throw new Error('role is not a managed staff role');
}

async function addRole(member, roleId, reason) {
  assertSafe(roleId);
  if (member.roles.cache.has(roleId)) return;

  const role = member.guild.roles.cache.get(roleId);
  if (!role) throw new Error(`role ${roleId} does not exist`);
  if (!role.editable) throw new Error(`I can't manage **${role.name}**, move my role above it`);

  await member.roles.add(roleId, reason);
}

async function removeRole(member, roleId, reason) {
  assertSafe(roleId);
  if (!member.roles.cache.has(roleId)) return;

  const role = member.guild.roles.cache.get(roleId);
  if (role && !role.editable) throw new Error(`I can't manage **${role.name}**, move my role above it`);

  await member.roles.remove(roleId, reason);
}

function currentRank(member) {
  // Several rank roles count as the highest one (the lower ones are cleaned up separately).
  const held = LADDER.filter((r) => member.roles.cache.has(r.roleId));
  return held.length === 0 ? null : held[held.length - 1].key;
}

async function dm(user, text) {
  await user.send(text).catch(() => {});
}

async function applyDecision(guild, userId, entry, week) {
  const decision = entry.decision;
  if (!decision || decision.state !== 'pending') return;

  const finish = (state, error = null) => {
    decision.state = state;
    decision.error = error;
    store.saveNow();
  };

  const member = await guild.members.fetch({ user: userId, force: true }).catch(() => null);
  if (!member) return finish('skipped', 'no longer in the server');

  // Re-checked at apply time: roles can change between planning and applying.
  const info = classify(member);
  if (info.exemptReason) return finish('skipped', `exempt (${info.exemptReason})`);

  const now = currentRank(member);
  const target = decision.to;

  if (now === target && (target !== null || !member.roles.cache.has(cfg.baseRoleId))) {
    // Already there (e.g. the bot restarted after the role change).
    return finish('applied');
  }
  // A removal that stopped half way has no rank role left but still has the base role.
  const resumable = decision.type === 'remove' && now === null;
  if (now !== decision.from && !resumable) return finish('skipped', 'rank was changed manually in the meantime');

  const reason = `Staff review: ${decision.type} (${labelOf(decision.from)} -> ${target ? labelOf(target) : 'removed'})`;
  const from = LADDER[rankIndexByKey.get(decision.from)];

  try {
    if (decision.type === 'remove') {
      for (const rank of LADDER) await removeRole(member, rank.roleId, reason);
      if (cfg.baseRoleId) await removeRole(member, cfg.baseRoleId, reason);
    } else {
      const to = LADDER[rankIndexByKey.get(target)];
      // New rank first, so a failure never leaves the member without a rank.
      await addRole(member, to.roleId, reason);
      if (cfg.baseRoleId) await addRole(member, cfg.baseRoleId, reason);
      await removeRole(member, from.roleId, reason);
    }
  } catch (err) {
    console.error(`[staff review] could not apply ${decision.type} for ${userId}:`, err);
    return finish('failed', err.message);
  }

  if (decision.type !== 'promote') {
    const used = records.consumeStrikes(userId, records.STRIKES_FOR_DEMOTION, reviewId(week));
    decision.strikesConsumed = used;
  }

  finish('applied');

  const guildName = guild.name;
  if (decision.type === 'promote') {
    await dm(member.user, `Congratulations! You were promoted to **${labelOf(target)}** in **${guildName}**.\n${entry.reason}`);
  } else if (decision.type === 'demote') {
    await dm(member.user, `Your staff rank in **${guildName}** was lowered to **${labelOf(target)}**.\nReason: ${entry.reason}`);
  } else {
    await dm(member.user, `You were removed from the staff team in **${guildName}**.\nReason: ${entry.reason}`);
  }
}

// Removes leftover lower rank roles (someone with Sr Helper + Mod keeps only Mod).
async function applyCleanup(guild, userId, entry, week) {
  const cleanup = entry.cleanup;
  if (!cleanup || cleanup.state !== 'pending') return;

  const finish = (state, error = null) => {
    cleanup.state = state;
    cleanup.error = error;
    store.saveNow();
  };

  const member = await guild.members.fetch({ user: userId, force: true }).catch(() => null);
  if (!member) return finish('skipped', 'no longer in the server');

  const info = classify(member);
  if (info.exemptReason) return finish('skipped', `exempt (${info.exemptReason})`);

  try {
    for (const roleId of info.extraRoleIds) {
      await removeRole(member, roleId, 'Staff review: leftover lower rank role');
    }
  } catch (err) {
    console.error(`[staff review] could not clean up roles for ${userId}:`, err);
    return finish('failed', err.message);
  }

  finish('done');
}

async function applySotw(guild, review) {
  const sotw = review.sotw;
  if (sotw.state !== 'pending') return;

  const roleId = cfg.staffOfTheWeekRoleId;
  if (!roleId) {
    sotw.state = 'skipped';
    sotw.error = 'Staff of the Week role is not configured';
    return store.saveNow();
  }

  try {
    assertSafe(roleId);

    const winnerId = sotw.winner || null;
    const state = store.getSotw();

    // Last week's holder(s) lose the role. Looked up by id (REST), so there is no
    // gateway "fetch every member" call here that could get rate limited.
    const role = guild.roles.cache.get(roleId) || (await guild.roles.fetch(roleId).catch(() => null));
    const holderIds = new Set([...(role ? role.members.keys() : []), state.current, ...(state.currents || [])].filter(Boolean));
    const removedFrom = [];

    for (const id of holderIds) {
      if (id === winnerId) continue;
      const holder = guild.members.cache.get(id) || (await guild.members.fetch(id).catch(() => null));
      if (holder && holder.roles.cache.has(roleId)) {
        await removeRole(holder, roleId, 'Staff of the Week ended');
        removedFrom.push(id);
      }
    }
    sotw.removedFrom = removedFrom;

    let given = [];
    if (winnerId) {
      const winner = await guild.members.fetch(winnerId).catch(() => null);
      if (winner && sotwAllowed(classify(winner))) {
        await addRole(winner, roleId, 'Staff of the Week');
        given = [winnerId];
      } else {
        sotw.reason = 'The winner left the server or became exempt before the role was given.';
      }
    }

    sotw.winners = given;
    sotw.winner = given[0] || null;

    state.current = sotw.winner;
    state.currents = given;
    state.history = [
      ...state.history.filter((h) => h.week !== review.week),
      ...given.map((userId) => ({ week: review.week, userId })),
    ].slice(-52);
    sotw.state = 'done';
  } catch (err) {
    console.error('[staff review] Staff of the Week failed:', err);
    sotw.state = 'failed';
    sotw.error = err.message;
  }

  store.saveNow();
}

/* =========================================================
   REPORT
========================================================= */

function reportChannelId() {
  const candidates = [
    cfg.reportChannelId,
    extra.staff?.logChannelId,
    activityCheck.WARN_CHANNEL_ID,
    config.modLogChannelId,
  ];
  return candidates.find((id) => cfg.isSet(id)) || null;
}

function ts(ms) {
  return `<t:${Math.floor(ms / 1000)}:D>`;
}

const pluralize = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Plain text week range for the footer, e.g. "29 Nov - 6 Dec 2026".
function weekLabel(review) {
  const fmt = (ms, opts) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', ...opts }).format(new Date(ms));
  return `${fmt(review.weekStart, { day: 'numeric', month: 'short' })} - ${fmt(review.weekEnd, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

// Footer of every report message. Also how the bot knows a part was already posted.
const reportMarker = (review, i, n) => `Weekly Staff Report · ${weekLabel(review)} · Page ${i}/${n}`;

function decisionNote(decision) {
  if (!decision) return '';
  if (decision.state === 'applied') return ' ✅';
  if (decision.state === 'failed') return ` ❌ failed: ${decision.error}`;
  if (decision.state === 'skipped') return ` ⏭️ skipped: ${decision.error}`;
  return ' ⏳ pending';
}

const shorten = (text, max = 170) => (String(text).length > max ? `${String(text).slice(0, max - 1)}…` : String(text));

// One short stats line. The legend for the icons is in the report header.
function statLine(e) {
  const s = e.stats;
  const parts = [`💬 ${s.msgs}`, `📅 ${s.activeDays}`, `🎫 ${s.handled}/${s.closed}`];
  if (s.giveaways) parts.push(`🎁 ${s.giveaways}`);
  if (s.schematics) parts.push(`📦 ${s.schematics}`);
  if (s.duties) parts.push(`🛠️ ${s.duties}`);
  return parts.join(' · ');
}

// Only shown when there is something to say.
function extraLines(e) {
  const lines = [];

  const c = e.conduct;
  if (c.valid || c.strikes || c.warns) {
    const parts = [];
    if (c.valid) parts.push(pluralize(c.valid, 'valid strike'));
    if (c.strikes) parts.push(pluralize(c.strikes, 'new strike'));
    if (c.warns) parts.push(pluralize(c.warns, 'new warn'));
    lines.push(`🚨 ${parts.join(' · ')}`);
  }

  const cl = e.cleanup;
  if (cl && cl.state === 'done') lines.push(`🧹 Removed leftover ${(cl.labels || []).join(', ')} role`);
  if (cl && cl.state === 'failed') lines.push(`⚠️ Couldn't remove leftover ${(cl.labels || []).join(', ')} role: ${cl.error}`);

  const d = e.decision;
  if (d && (d.state === 'failed' || d.state === 'skipped')) lines.push(`❌ ${d.state}: ${d.error}`);

  return lines;
}

// A short comment under each person.
function commentFor(userId, e, review) {
  const d = e.decision;
  const promo = e.promo;

  if (d && d.type === 'promote') return `Promoted after ${promo?.strongRun || 'a run of'} strong weeks in a row. Well earned.`;
  if (d) return 'Moved down because of strikes.';

  const c = e.conduct || {};
  const conduct = c.valid || c.strikes || c.warns ? ' Has strikes or warns on record.' : '';

  if (e.strong) {
    let base;
    if (promo && promo.autoPromo) {
      const left = (promo.needed || 0) - promo.strongRun;
      if (left <= 0) base = 'Strong again, a promotion is definitely coming.';
      else if (left === 1) base = 'Another strong week, one more and a promotion is very likely.';
      else if (promo.strongRun >= 2) base = 'Another strong week, building towards a promotion.';
      else base = 'Strong week, a good start towards a promotion.';
    } else {
      base = 'Another strong week, great work.';
    }

    const winner = review.sotw && (review.sotw.winner === userId || (review.sotw.winners || []).includes(userId));
    return `${winner ? 'Staff of the Week! ' : ''}${base}${conduct}`;
  }

  if (e.ok) return `Steady week, a stronger one would count towards a promotion.${conduct}`;

  // Under the minimum. The comment says what happens next. The bot only recommends a
  // demotion here, management makes the call (nothing is demoted automatically for this).
  const quiet = !e.stats.msgs && !e.points;
  const streak = e.underStreak || 1;
  const next =
    streak >= 2
      ? `Under the minimum ${streak} weeks in a row, a demotion is recommended.`
      : 'Under the minimum again next week means a demotion.';

  return `${quiet ? 'No activity this week.' : 'Quiet week, needs more activity.'} ${next}${conduct}`;
}

function personBlock(userId, e, review) {
  const d = e.decision;
  let icon = e.strong ? '🌟' : e.ok ? '📊' : '⚠️';
  let rank = `**${e.rankLabel}**`;

  if (d) {
    icon = d.type === 'promote' ? '⬆️' : '⬇️';
    rank = `${e.rankLabel} → **${d.to ? labelOf(d.to) : 'removed'}**${d.state === 'applied' ? ' ✅' : d.state === 'pending' ? ' ⏳' : ''}`;
  }

  const needs = !e.ok && !e.strong && !d ? ` · ${Math.round((e.points || 0) * 10) / 10}/${cfg.protection.points} pts` : '';
  const head = `${icon} <@${userId}> · ${rank} · **${e.score}**${needs}`;

  return [head, statLine(e), ...extraLines(e), `> ${commentFor(userId, e, review)}`].join('\n');
}

const SECTIONS = [
  ['strong', '🌟 Strong week', GREEN],
  ['ok', '✅ On track', BLUE],
  ['improve', '⚠️ Needs improvement', 0xfee75c],
];

// People who were scored are grouped by how their week went. Rank changes show on their line.
function sectionOf(e) {
  if (e.strong) return 'strong';
  return e.ok || e.decision?.type === 'promote' ? 'ok' : 'improve';
}

function embedLength(embed) {
  const d = embed.data || {};
  return (
    (d.title || '').length +
    (d.description || '').length +
    (d.fields || []).reduce((n, f) => n + f.name.length + f.value.length, 0) +
    120
  );
}

function buildReport(review) {
  const all = Object.entries(review.entries);

  const scored = all.filter(([, e]) => !e.exempt && !e.loa && e.rec !== 'ON LOA' && e.rec !== 'MANUAL');
  const onLeave = all.filter(([, e]) => !e.exempt && (e.loa || e.rec === 'ON LOA'));
  const manual = all.filter(([, e]) => !e.exempt && e.rec === 'MANUAL');
  const exempt = all.filter(([, e]) => e.exempt);

  const groups = Object.fromEntries(SECTIONS.map(([key]) => [key, []]));
  for (const row of scored) groups[sectionOf(row[1])].push(row);
  for (const rows of Object.values(groups)) rows.sort(([, a], [, b]) => b.score - a.score);

  const promoted = scored.filter(([, e]) => e.decision?.type === 'promote');
  const demoted = scored.filter(([, e]) => e.decision && e.decision.type !== 'promote');
  const sotw = review.sotw;
  const minPoints = cfg.staffOfTheWeek.minPoints;

  /* ----- Staff of the Week ----- */
  const winnerId = sotw.winner || (sotw.winners || [])[0];
  let sotwText;
  if (winnerId) {
    const pts = sotw.points && sotw.points[winnerId];
    sotwText = `🏆 <@${winnerId}>${pts ? ` · **${pts} pts**` : ''}`;
    if (sotw.state === 'skipped') sotwText += `\n⚠️ Role not given: ${sotw.error}`;
    if (sotw.state === 'failed') sotwText += `\n❌ Role change failed: ${sotw.error}`;

    const others = (sotw.others || []).map((o) => `<@${o.userId}> ${o.points}`);
    if (others.length) sotwText += `\n-# Also ${minPoints}+: ${others.join(' · ')}`;
  } else {
    sotwText = `Nobody reached ${minPoints} points.`;
  }

  /* ----- header ----- */
  const summary = [
    `**${scored.length}** reviewed`,
    `**${promoted.length}** promoted`,
    `**${demoted.length}** demoted`,
    `**${groups.improve.length}** need improvement`,
  ].join(' · ');

  const header = new EmbedBuilder()
    .setColor(BLUE)
    .setTitle('📋 Weekly Staff Report')
    .setDescription(
      `🗓️ ${ts(review.weekStart)} → ${ts(review.weekEnd)}\n${summary}\n` +
        '-# 💬 messages · 📅 active days · 🎫 handled/closed · 🎁 giveaways · 📦 schems · 🛠️ duties'
    )
    .addFields({ name: '⭐ Staff of the Week', value: sotwText.slice(0, 1000) });

  const changes = [...promoted, ...demoted].map(([id, e]) => {
    const to = e.decision.to ? labelOf(e.decision.to) : 'removed';
    return `${e.decision.type === 'promote' ? '⬆️' : '⬇️'} <@${id}> · ${e.rankLabel} → **${to}**${decisionNote(e.decision)}`;
  });
  if (changes.length) header.addFields({ name: '🔄 Rank changes', value: changes.join('\n').slice(0, 1000) });

  if (review.degraded) {
    header.addFields({ name: '⚠️ Bot downtime', value: 'The bot was offline for a lot of this week, so promotions and Staff of the Week were skipped.' });
  }

  /* ----- scored people ----- */
  const embeds = [header];

  for (const [key, title, color] of SECTIONS) {
    const rows = groups[key];
    if (!rows.length) continue;

    let chunk = [];
    let size = 0;
    let page = 0;

    const flush = () => {
      if (!chunk.length) return;
      page += 1;
      embeds.push(
        new EmbedBuilder()
          .setColor(color)
          .setTitle(`${title} (${rows.length})${page > 1 ? ' - continued' : ''}`)
          .setDescription(chunk.join('\n\n'))
      );
      chunk = [];
      size = 0;
    };

    for (const [userId, e] of rows) {
      const block = personBlock(userId, e, review).slice(0, 700);
      if (size + block.length > 3400) flush();
      chunk.push(block);
      size += block.length + 2;
    }
    flush();
  }

  /* ----- not scored: names only ----- */
  const names = (rows, note) => rows.map(([id, e]) => `<@${id}>${note ? ` (${note(e)})` : ''}`).join(' · ');
  const notScored = [];
  if (onLeave.length) notScored.push(`🏖️ **On leave** · ${names(onLeave)}`);
  if (manual.length) notScored.push(`✋ **Check by hand** · ${names(manual, () => 'no rank role')}`);
  if (exempt.length) notScored.push(`🛡️ **Exempt** · ${names(exempt)}`);

  if (notScored.length) {
    embeds.push(new EmbedBuilder().setColor(GREY).setDescription(notScored.join('\n').slice(0, 3800)));
  }

  // Discord allows 6000 characters of embeds per message, so pack by size.
  const parts = [];
  let group = [];
  let groupSize = 0;

  for (const embed of embeds) {
    const length = embedLength(embed);
    if (group.length && (groupSize + length > 5200 || group.length >= 6)) {
      parts.push(group);
      group = [];
      groupSize = 0;
    }
    group.push(embed);
    groupSize += length;
  }
  if (group.length) parts.push(group);

  parts.forEach((part, i) => {
    part[part.length - 1].setFooter({ text: reportMarker(review, i + 1, parts.length) });
  });

  return parts;
}

async function alreadyPosted(channel, client, marker) {
  const recent = await channel.messages.fetch({ limit: 50 }).catch(() => null);
  if (!recent) return false;

  return recent.some(
    (m) => m.author?.id === client.user.id && m.embeds.some((e) => (e.footer?.text || '') === marker)
  );
}

async function sendReport(client, guild, review, { force = false } = {}) {
  const channelId = reportChannelId();
  const channel = channelId ? await client.channels.fetch(channelId).catch(() => null) : null;

  if (!channel || !channel.isTextBased()) {
    review.report.error = 'no report channel is configured or reachable';
    store.saveNow();
    return false;
  }

  const parts = buildReport(review);
  review.report.parts = parts.length;

  for (let i = 0; i < parts.length; i++) {
    if (!force && i < review.report.sent) continue;

    const marker = reportMarker(review, i + 1, parts.length);
    if (!force && (await alreadyPosted(channel, client, marker))) {
      review.report.sent = i + 1;
      store.saveNow();
      continue;
    }

    await channel.send({ embeds: parts[i], allowedMentions: { parse: [] } });
    if (!force) {
      review.report.sent = i + 1;
      store.saveNow();
    }
  }

  review.report.done = true;
  review.report.error = null;
  store.saveNow();
  return true;
}

/* =========================================================
   RUNNING A REVIEW (restart-safe: every stage is saved)
========================================================= */

async function findGuild(client) {
  if (!cfg.baseRoleId) return null;
  const guilds = [...client.guilds.cache.values()];
  return guilds.find((g) => g.roles.cache.has(cfg.baseRoleId)) || null;
}

async function resume(client, review) {
  const guild = await client.guilds.fetch(review.guildId).catch(() => null);
  if (!guild) throw new Error('staff guild unavailable');
  await guild.roles.fetch().catch(() => {});

  if (review.status === 'applying') {
    for (const [userId, entry] of Object.entries(review.entries)) {
      await applyDecision(guild, userId, entry, review.week);
      await applyCleanup(guild, userId, entry, review.week);
    }
    await applySotw(guild, review);
    review.status = 'reporting';
    store.saveNow();
  }

  if (review.status === 'reporting') {
    await sendReport(client, guild, review);
    review.status = 'complete';
    review.completedAt = Date.now();
    store.saveNow();
  }
}

async function runForWeek(client, weekStart) {
  const week = String(weekStart);
  const weekEnd = weekStartFor(weekStart + 8 * DAY);

  let review = store.getReview(week);
  if (review && (review.status === 'complete' || review.status === 'skipped' || review.status === 'abandoned')) return review;

  if (!review) {
    // Only a fully tracked week can be judged fairly.
    if (weekStart < store.trackingStart()) {
      review = { week, weekStart, weekEnd, status: 'skipped', reason: 'tracking had not started yet for this week' };
      store.setReview(week, review);
      store.saveNow();
      return review;
    }

    const guild = await findGuild(client);
    if (!guild) throw new Error('could not find the staff guild');
    await guild.roles.fetch().catch(() => {});

    const { roster } = await buildRoster(guild, week);
    review = plan({ week, weekStart, weekEnd, guildId: guild.id, roster });

    store.setReview(week, review);
    store.saveNow();
    console.log(`[staff review] planned week ${week}: ${Object.keys(review.entries).length} members`);
  }

  await resume(client, review);
  console.log(`[staff review] week ${week} complete`);
  return review;
}

// Called every minute. Finishes unfinished reviews first, then reviews the
// week that just ended if nobody has yet.
async function tick(client, now = Date.now(), { force = false } = {}) {
  if (!cfg.enabled || running) return false;
  running = true;

  try {
    const current = weekStartFor(now);
    const previous = weekStartFor(current - 1);

    for (const [week, review] of Object.entries(store.allReviews())) {
      if (['complete', 'skipped', 'abandoned'].includes(review.status)) continue;

      if (now - Number(review.weekEnd) > 14 * DAY) {
        review.status = 'abandoned';
        store.saveNow();
        continue;
      }
      if (!force && now - (lastAttempt.get(week) || 0) < 5 * 60 * 1000) continue;
      lastAttempt.set(week, now);
      await resume(client, review).catch((err) => console.error(`[staff review] resume ${week} failed:`, err));
    }

    if (!store.getReview(String(previous))) {
      const key = String(previous);
      if (force || now - (lastAttempt.get(key) || 0) >= 5 * 60 * 1000) {
        lastAttempt.set(key, now);
        await runForWeek(client, previous).catch((err) => console.error('[staff review] failed:', err));
      }
    }
  } finally {
    running = false;
  }
  return true;
}

// Used by /staff review preview: scores the week so far without saving or applying anything.
async function preview(guild, now = Date.now()) {
  const weekStart = weekStartFor(now);
  const week = String(weekStart);
  const { roster } = await buildRoster(guild, week);

  const snapshot = {
    history: structuredClone(store.load().history),
  };

  try {
    return plan({ week, weekStart, weekEnd: weekStartFor(weekStart + 8 * DAY), guildId: guild.id, roster, now });
  } finally {
    store.load().history = snapshot.history;
  }
}

// Setup problems management should know about (shown in /staff review status and at startup).
function diagnostics(guild) {
  const problems = [];

  if (!cfg.reportChannelId) {
    const fallback = reportChannelId();
    problems.push(
      fallback
        ? `Report channel is not set, using <#${fallback}> instead (staffManagement.reportChannelId).`
        : 'Report channel is not set and no fallback channel exists (staffManagement.reportChannelId).'
    );
  }
  if (!cfg.staffOfTheWeekRoleId) problems.push('Staff of the Week role is not set (staffManagement.staffOfTheWeekRoleId).');
  if (!cfg.baseRoleId) problems.push('Base Staff role is not set (staffManagement.baseRoleId).');
  if (!LADDER.length) problems.push('No valid rank roles in staffManagement.ladder.');

  if (guild) {
    const check = (id, name) => {
      const role = guild.roles.cache.get(id);
      if (!role) problems.push(`${name} role ${id} does not exist in this server.`);
      else if (!role.editable) problems.push(`I can't manage **${role.name}**: move my bot role above it.`);
    };

    for (const rank of LADDER) check(rank.roleId, rank.label);
    if (cfg.baseRoleId) check(cfg.baseRoleId, 'Staff');
    if (cfg.staffOfTheWeekRoleId) check(cfg.staffOfTheWeekRoleId, 'Staff of the Week');
  }

  return problems;
}

module.exports = {
  diagnostics,
  classify,
  plan,
  buildRoster,
  buildReport,
  applyDecision,
  applySotw,
  sendReport,
  runForWeek,
  tick,
  preview,
  reportChannelId,
  reviewId,
  labelOf,
};
