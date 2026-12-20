const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { exec } = require('child_process');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { hasMaxPerms, isMod, isSupport, canModerate } = require('../utils/permissions');
const conStore = require('../utils/conStore');
const { parseDuration, addTempBan, scheduleUnban } = require('../utils/tempBanManager');
const { recordAction } = require('../utils/antiNuke');
const tempRoles = require('../utils/tempRoleManager');
const { addWarning, removeWarning } = require('../utils/warnManager');
const {
  setSticky,
  removeSticky,
  getSticky,
  updateLastMessageId,
  buildStickyPayload,
  STICKY_MAX,
} = require('../utils/stickyManager');
const { setAfk } = require('../utils/afkManager');
const staffStore = require('../utils/staffStore');
const autoMod = require('../utils/autoMod');
const { helpPayload } = require('../utils/help');
const { canUseGuides, guideText, GUIDES } = require('../utils/guides');
const { COLOR } = require('../utils/theme');

const { embedCard } = require('../utils/ui');
const PREFIX = 'v!';
const DEV_ID = '1480382650551111844'; // wreck user — only one who can run v!con
const TICK = '<:green_tick_head:1573510507854303323>';
const CROSS = '<:red_x_head:1573510477215174869>';
const LOADING = '<:blue_loading_head:1573510444889546942>';
const HIGH_STAFF_ROLE_ID = '1546692052031377568';

const GREEN = 0x57f287;
const RED = 0xed4245;
const YELLOW = 0xfee75c;
const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;
const MAX_TARGETS = 10;
const NO_REASON = 'No reason provided';

class UserError extends Error {}

const isHighStaff = (member) => hasMaxPerms(member) || Boolean(member?.roles?.cache?.has(HIGH_STAFF_ROLE_ID));
const isStaff = (member) => isMod(member) || isSupport(member) || isHighStaff(member);
const isEveryone = () => true;

function formatMs(ms) {
  const parts = [];
  const units = [
    ['day', 86400000],
    ['hour', 3600000],
    ['minute', 60000],
    ['second', 1000],
  ];
  let left = ms;
  for (const [name, size] of units) {
    const count = Math.floor(left / size);
    if (count) {
      parts.push(`${count} ${name}${count === 1 ? '' : 's'}`);
      left -= count * size;
    }
  }
  return parts.join(' ') || '0 seconds';
}

function takeTargets(args) {
  const ids = [];
  let index = 0;
  while (index < args.length) {
    const match = /^<@!?(\d{15,25})>$/.exec(args[index]) || /^(\d{15,25})$/.exec(args[index]);
    if (!match) break;
    if (!ids.includes(match[1])) ids.push(match[1]);
    index++;
  }
  return { ids, rest: args.slice(index) };
}

function failure(title, text) {
  return { embed: new EmbedBuilder().setColor(RED).setTitle(`${CROSS} ${title}`).setDescription(text) };
}

function usage(text) {
  return failure('Wrong layout', `Use it like this:\n\`${text}\``);
}

function guardTarget(guild, client, author, target) {
  if (target.id === author.id) throw new UserError("You can't do that to yourself.");
  if (target.id === client.user.id) throw new UserError("You can't do that to me.");
  if (target.id === guild.ownerId) throw new UserError("You can't do that to the owner.");
  const adminOnAdmin = hasMaxPerms(author) && hasMaxPerms(target);
  if (author.id !== guild.ownerId && !adminOnAdmin && !canModerate(author, target)) {
    throw new UserError('Their role is the same as or above yours.');
  }
}

async function logAction(guild, { title, moderator, channelId, ids, reason, reasonLabel = 'Reason', extra = [], color = RED }) {
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(color)
    .addFields(
      { name: 'Moderator', value: `<@${moderator.id}> (${moderator.user.tag})`, inline: true },
      { name: 'Channel', value: `<#${channelId}>`, inline: true },
      ...(ids.length ? [{ name: 'Targets', value: ids.map((id) => `<@${id}>`).join('\n').slice(0, 1000) }] : []),
      ...extra,
      { name: reasonLabel, value: String(reason || NO_REASON).slice(0, 1000) }
    )
    .setFooter({ text: 'Prefix command' })
    .setTimestamp();
  await autoMod.sendLog(guild, autoMod.settings(), embed);
}

async function runTargets(ctx, o) {
  const list = o.ids.slice(0, MAX_TARGETS);
  const lines = [];
  const done = [];

  for (const id of list) {
    const author = await ctx.guild.members.fetch({ user: ctx.member.id, force: true }).catch(() => null);
    if (!author || !o.allowed(author)) {
      lines.push(`${CROSS} Stopped. You no longer have permission.`);
      break;
    }

    try {
      const detail = await o.act(id, author);
      done.push(id);
      lines.push(`${TICK} <@${id}>${detail ? ` - ${detail}` : ''}`);
    } catch (err) {
      if (!(err instanceof UserError)) console.error(`[prefix] ${o.logTitle} error:`, err);
      lines.push(`${CROSS} <@${id}> - ${err instanceof UserError ? err.message : 'Something went wrong.'}`);
    }
  }

  if (o.ids.length > MAX_TARGETS) lines.push(`-# Only the first ${MAX_TARGETS} were handled.`);

  const all = done.length === list.length;
  const embed = new EmbedBuilder()
    .setColor(done.length ? (all ? GREEN : YELLOW) : RED)
    .setTitle(
      done.length
        ? `${TICK} ${o.doneTitle}${all ? '' : ` (${done.length}/${list.length})`}`
        : `${CROSS} ${o.failTitle}`
    )
    .setDescription(lines.join('\n').slice(0, 4000))
    .addFields({ name: o.reasonLabel || 'Reason', value: o.reason.slice(0, 1000) });

  if (done.length) {
    staffStore.recordDuty(ctx.member.id, 'mod', ctx.message.id);
    await logAction(ctx.guild, {
      title: o.logTitle,
      moderator: ctx.member,
      channelId: ctx.message.channelId,
      ids: done,
      reason: o.reason,
      reasonLabel: o.reasonLabel || 'Reason',
      extra: o.logExtra || [],
    }).catch((err) => console.error('[prefix] log failed:', err.message));
  }

  return { embed };
}

async function runTimeout(ctx) {
  const { ids, rest } = takeTargets(ctx.args);
  const ms = parseDuration(rest[0]);
  if (!ids.length || !ms) return usage('v!to @user 10s reason');
  if (ms > MAX_TIMEOUT_MS) return failure("Couldn't time out", 'Timeouts max out at **28 days**.');
  const reason = rest.slice(1).join(' ') || NO_REASON;

  return runTargets(ctx, {
    ids,
    reason,
    allowed: isStaff,
    doneTitle: 'Timed out successfully',
    failTitle: "Couldn't time out",
    logTitle: 'Timeout',
    logExtra: [{ name: 'Length', value: formatMs(ms), inline: true }],
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      if (!member) throw new UserError("They aren't in the server.");
      guardTarget(ctx.guild, ctx.client, author, member);
      if (hasMaxPerms(member)) throw new UserError("Discord doesn't allow timing out anyone with the Administrator permission.");
      if (!member.moderatable) throw new UserError('Their role is above mine.');
      await member.timeout(ms, `${reason} | by ${author.user.tag}`.slice(0, 450));
      return `for ${formatMs(ms)}`;
    },
  });
}

const MAX_TEMP_ROLE_MS = 365 * 24 * 60 * 60 * 1000;
const MIN_TEMP_ROLE_MS = 60 * 1000;

function squash(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = temp;
    }
  }
  return row[b.length];
}

function roleScore(name, query) {
  if (!name) return 0;
  if (name === query) return 100;
  if (name.startsWith(query)) return 80;
  if (name.includes(query)) return 60;
  if (name.length >= 3 && query.includes(name)) return 50;
  if (query.length >= 4 && editDistance(name, query) <= Math.max(1, Math.floor(query.length / 4))) return 40;
  return 0;
}

function findRole(guild, text) {
  const wanted = String(text || '').trim();
  if (!wanted) throw new UserError('Tell me which role.');

  const idMatch = /^<@&(\d{15,25})>$/.exec(wanted) || /^(\d{15,25})$/.exec(wanted);
  if (idMatch) {
    const byId = guild.roles.cache.get(idMatch[1]);
    if (!byId || byId.id === guild.id) throw new UserError("I couldn't find that role.");
    return byId;
  }

  const query = squash(wanted);
  if (!query) throw new UserError("I couldn't find that role.");

  const scored = [...guild.roles.cache.values()]
    .filter((role) => role.id !== guild.id && !role.managed)
    .map((role) => ({ role, score: roleScore(squash(role.name), query) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.role.position - a.role.position);

  if (!scored.length) throw new UserError(`I couldn't find a role like **${wanted.slice(0, 60)}**.`);

  const ties = scored.filter((entry) => entry.score === scored[0].score);
  if (ties.length > 1) {
    const names = ties.slice(0, 5).map((entry) => `**${entry.role.name}**`).join(', ');
    throw new UserError(`More than one role matches, be more specific: ${names}`);
  }

  return scored[0].role;
}

function roleGuard(guild, author, role) {
  if (role.managed) throw new UserError('That role is managed by an integration.');
  if (!role.editable) throw new UserError('That role is above mine.');
  if (author.id !== guild.ownerId && role.position >= author.roles.highest.position) {
    throw new UserError('That role is the same as or above your highest role.');
  }
}

function pickRole(ctx, text, title) {
  try {
    return { role: findRole(ctx.guild, text) };
  } catch (err) {
    if (err instanceof UserError) return { fail: failure(title, err.message) };
    throw err;
  }
}

async function runGiveRole(ctx) {
  const layout = 'v!give role @user role name';
  if (ctx.args[0]?.toLowerCase() !== 'role') return usage(layout);
  const { ids, rest } = takeTargets(ctx.args.slice(1));
  if (!ids.length || !rest.length) return usage(layout);

  const picked = pickRole(ctx, rest.join(' '), "Couldn't give the role");
  if (picked.fail) return picked.fail;
  const { role } = picked;

  return runTargets(ctx, {
    ids,
    reason: role.name,
    reasonLabel: 'Role',
    allowed: isHighStaff,
    doneTitle: 'Role given successfully',
    failTitle: "Couldn't give the role",
    logTitle: 'Role Given',
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      if (!member) throw new UserError("They aren't in the server.");
      roleGuard(ctx.guild, author, role);

      if (member.roles.cache.has(role.id)) {
        if (!tempRoles.has(ctx.guild.id, id, role.id)) throw new UserError('They already have that role.');
        tempRoles.remove(ctx.guild.id, id, role.id);
        return `${role} is now permanent`;
      }

      await member.roles.add(role, `Given by ${author.user.tag}`.slice(0, 450));
      tempRoles.remove(ctx.guild.id, id, role.id);
      return `gave ${role}`;
    },
  });
}

async function runTakeRole(ctx) {
  const layout = 'v!take role @user role name';
  if (ctx.args[0]?.toLowerCase() !== 'role') return usage(layout);
  const { ids, rest } = takeTargets(ctx.args.slice(1));
  if (!ids.length || !rest.length) return usage(layout);

  const picked = pickRole(ctx, rest.join(' '), "Couldn't take the role");
  if (picked.fail) return picked.fail;
  const { role } = picked;

  return runTargets(ctx, {
    ids,
    reason: role.name,
    reasonLabel: 'Role',
    allowed: isHighStaff,
    doneTitle: 'Role taken successfully',
    failTitle: "Couldn't take the role",
    logTitle: 'Role Taken',
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      if (!member) throw new UserError("They aren't in the server.");
      roleGuard(ctx.guild, author, role);
      if (!member.roles.cache.has(role.id)) throw new UserError("They don't have that role.");

      await member.roles.remove(role, `Taken by ${author.user.tag}`.slice(0, 450));
      tempRoles.remove(ctx.guild.id, id, role.id);
      return `took ${role}`;
    },
  });
}

async function runTempRole(ctx) {
  const layout = 'v!temp role @user role name 12d';
  if (ctx.args[0]?.toLowerCase() !== 'role') return usage(layout);
  const { ids, rest } = takeTargets(ctx.args.slice(1));
  if (!ids.length || rest.length < 2) return usage(layout);

  const ms = parseDuration(rest[rest.length - 1]);
  if (!ms) return usage(layout);
  if (ms < MIN_TEMP_ROLE_MS) return failure("Couldn't give the role", 'The shortest time is **1 minute**.');
  if (ms > MAX_TEMP_ROLE_MS) return failure("Couldn't give the role", 'The longest time is **365 days**.');

  const picked = pickRole(ctx, rest.slice(0, -1).join(' '), "Couldn't give the role");
  if (picked.fail) return picked.fail;
  const { role } = picked;

  return runTargets(ctx, {
    ids,
    reason: role.name,
    reasonLabel: 'Role',
    allowed: isHighStaff,
    doneTitle: 'Temporary role given successfully',
    failTitle: "Couldn't give the role",
    logTitle: 'Temporary Role Given',
    logExtra: [{ name: 'Length', value: formatMs(ms), inline: true }],
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      if (!member) throw new UserError("They aren't in the server.");
      roleGuard(ctx.guild, author, role);

      const has = member.roles.cache.has(role.id);
      if (has && !tempRoles.has(ctx.guild.id, id, role.id)) {
        throw new UserError('They already have that role for good. Use v!take role first.');
      }

      if (!has) await member.roles.add(role, `Temporary role by ${author.user.tag}`.slice(0, 450));
      tempRoles.add(ctx.client, ctx.guild.id, id, role.id, Date.now() + ms);
      return `${role} for ${formatMs(ms)}`;
    },
  });
}

async function runKick(ctx) {
  const { ids, rest } = takeTargets(ctx.args);
  if (!ids.length) return usage('v!kick @user reason');
  const reason = rest.join(' ') || NO_REASON;

  return runTargets(ctx, {
    ids,
    reason,
    allowed: isHighStaff,
    doneTitle: 'Kicked successfully',
    failTitle: "Couldn't kick",
    logTitle: 'Kick',
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      if (!member) throw new UserError("They aren't in the server.");
      guardTarget(ctx.guild, ctx.client, author, member);
      if (!member.kickable) throw new UserError('Their role is above mine.');
      await member.user
        .send(`You have been kicked from **${ctx.guild.name}**.\nReason: ${reason}`)
        .catch(() => {});
      await member.kick(`${reason} | by ${author.user.tag}`.slice(0, 450));
      recordAction(ctx.guild, author.id, 'kick').catch(() => {});
      return null;
    },
  });
}

function parseBanLength(rest) {
  const first = rest[0];
  if (!first) return { ms: null, reason: NO_REASON };
  if (/^(perm|permanent|permanently|forever|p)$/i.test(first)) {
    return { ms: null, reason: rest.slice(1).join(' ') || NO_REASON };
  }
  const ms = parseDuration(first);
  if (ms) return { ms, reason: rest.slice(1).join(' ') || NO_REASON };
  if (/^\d+[a-z]+$/i.test(first)) throw new UserError('Use a length like 30m, 12h, 7d, 2w or perm.');
  return { ms: null, reason: rest.join(' ') };
}

async function runBan(ctx) {
  const { ids, rest } = takeTargets(ctx.args);
  if (!ids.length) return usage('v!ban @user 7d reason');

  let parsed;
  try {
    parsed = parseBanLength(rest);
  } catch (err) {
    return failure("Couldn't ban", err.message);
  }
  const { ms, reason } = parsed;

  return runTargets(ctx, {
    ids,
    reason,
    allowed: hasMaxPerms,
    doneTitle: 'Banned successfully',
    failTitle: "Couldn't ban",
    logTitle: 'Ban',
    logExtra: [{ name: 'Length', value: ms ? formatMs(ms) : 'Permanent', inline: true }],
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      const user = member ? member.user : await ctx.client.users.fetch(id).catch(() => null);
      if (!user) throw new UserError("I couldn't find that user.");

      if (member) {
        guardTarget(ctx.guild, ctx.client, author, member);
        if (!member.bannable) throw new UserError('Their role is above mine.');
      } else if (id === author.id || id === ctx.guild.ownerId) {
        throw new UserError("You can't do that.");
      }

      await user
        .send(
          `You have been banned from **${ctx.guild.name}**${ms ? ` for ${formatMs(ms)}` : ''}.\nReason: ${reason}`
        )
        .catch(() => {});

      await ctx.guild.members.ban(id, { reason: `${reason} | by ${author.user.tag}`.slice(0, 450) });

      if (ms) {
        const unbanAt = Date.now() + ms;
        addTempBan(ctx.guild.id, id, unbanAt);
        scheduleUnban(ctx.client, ctx.guild.id, id, unbanAt);
      }

      recordAction(ctx.guild, author.id, 'ban').catch(() => {});
      return ms ? `for ${formatMs(ms)}` : 'permanent';
    },
  });
}

async function runWarn(ctx) {
  const { ids, rest } = takeTargets(ctx.args);
  const reason = rest.join(' ');
  if (!ids.length || !reason) return usage('v!warn @user reason');

  return runTargets(ctx, {
    ids,
    reason,
    allowed: isStaff,
    doneTitle: 'Warned successfully',
    failTitle: "Couldn't warn",
    logTitle: 'Warn',
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      if (!member) throw new UserError("They aren't in the server.");
      guardTarget(ctx.guild, ctx.client, author, member);
      const count = addWarning(id, reason, author.id);
      await member.user
        .send(`You have been warned in **${ctx.guild.name}**.\nReason: ${reason}`)
        .catch(() => {});
      return `Warnings: **${count}**`;
    },
  });
}

async function runUnwarn(ctx) {
  const { ids, rest } = takeTargets(ctx.args);
  if (!ids.length) return usage('v!unwarn @user reason');
  const reason = rest.join(' ') || NO_REASON;

  return runTargets(ctx, {
    ids,
    reason,
    allowed: isStaff,
    doneTitle: 'Warning removed successfully',
    failTitle: "Couldn't remove the warning",
    logTitle: 'Unwarn',
    async act(id, author) {
      const member = await ctx.guild.members.fetch(id).catch(() => null);
      if (member) guardTarget(ctx.guild, ctx.client, author, member);
      const left = removeWarning(id);
      if (left === null) throw new UserError('They have no warnings.');
      if (member) {
        await member.user
          .send(`A warning was removed in **${ctx.guild.name}**.\nReason: ${reason}`)
          .catch(() => {});
      }
      return `Warnings left: **${left}**`;
    },
  });
}

async function runPurge(ctx) {
  const amount = Number(ctx.args[0]);
  if (!Number.isInteger(amount) || amount < 1 || amount > 100) return usage('v!purge 50 (1 to 100)');

  const channel = ctx.message.channel;
  const fetched = await channel.messages.fetch({ limit: amount, before: ctx.message.id }).catch(() => null);
  if (!fetched) return failure("Couldn't purge", "I couldn't read the messages here.");

  const deleted = await channel.bulkDelete([...fetched.values()], true).catch(() => null);
  if (!deleted) return failure("Couldn't purge", 'I need the Manage Messages permission here.');

  staffStore.recordDuty(ctx.member.id, 'mod', ctx.message.id);
  await logAction(ctx.guild, {
    title: 'Purge',
    moderator: ctx.member,
    channelId: channel.id,
    ids: [],
    reason: `Deleted ${deleted.size} message${deleted.size === 1 ? '' : 's'}`,
    color: YELLOW,
  }).catch((err) => console.error('[prefix] log failed:', err.message));

  return {
    cleanup: true,
    embed: new EmbedBuilder()
      .setColor(GREEN)
      .setTitle(`${TICK} Purged successfully`)
      .setDescription(`Deleted **${deleted.size}** message${deleted.size === 1 ? '' : 's'}.`),
  };
}

async function runAfk(ctx) {
  const reason = ctx.args.join(' ').slice(0, 100) || 'no reason given';
  await setAfk(ctx.member, reason);
  return {
    embed: new EmbedBuilder()
      .setColor(GREEN)
      .setTitle(`${TICK} You are now afk`)
      .setDescription(`<@${ctx.member.id}> is now afk\nReason: ${reason}`),
  };
}

async function runStick(ctx) {
  const text = ctx.content.replace(/\\n/g, '\n').trim();
  if (!text) return usage('v!stick text (use \\n for a new line)');
  if (text.length > STICKY_MAX) return failure("Couldn't stick", `That is too long. Max ${STICKY_MAX} characters.`);

  const channel = ctx.message.channel;
  const previous = getSticky(channel.id);
  if (previous?.lastMessageId) await channel.messages.delete(previous.lastMessageId).catch(() => {});

  setSticky(channel.id, text);
  const sent = await channel.send(buildStickyPayload(text)).catch(() => null);
  if (!sent) {
    removeSticky(channel.id);
    return failure("Couldn't stick", "I can't send messages in this channel.");
  }
  updateLastMessageId(channel.id, sent.id);

  staffStore.recordDuty(ctx.member.id, 'mod', ctx.message.id);
  await logAction(ctx.guild, {
    title: 'Sticky set',
    moderator: ctx.member,
    channelId: channel.id,
    ids: [],
    reason: text.slice(0, 500),
    color: YELLOW,
  }).catch((err) => console.error('[prefix] log failed:', err.message));

  return {
    embed: new EmbedBuilder().setColor(GREEN).setTitle(`${TICK} Sticky set successfully`).setDescription(`<#${channel.id}>`),
  };
}

async function runUnstick(ctx) {
  const channel = ctx.message.channel;
  const sticky = removeSticky(channel.id);
  if (!sticky) return failure('No sticky', 'There is no sticky in this channel.');
  if (sticky.lastMessageId) await channel.messages.delete(sticky.lastMessageId).catch(() => {});

  staffStore.recordDuty(ctx.member.id, 'mod', ctx.message.id);
  await logAction(ctx.guild, {
    title: 'Sticky removed',
    moderator: ctx.member,
    channelId: channel.id,
    ids: [],
    reason: 'Sticky removed',
    color: YELLOW,
  }).catch((err) => console.error('[prefix] log failed:', err.message));

  return {
    embed: new EmbedBuilder().setColor(GREEN).setTitle(`${TICK} Sticky removed successfully`).setDescription(`<#${channel.id}>`),
  };
}

// ─── v!con — dev-only control panel ──────────────────────────────────────────

const isDev = (member) => member.id === DEV_ID;

function fmtUptime(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const d = Math.floor(h / 24);
  if (d) return `${d}d ${h % 24}h`;
  if (h) return `${h}h ${m % 60}m`;
  if (m) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function rateWs(ms) {
  if (ms < 100) return { label: '🟢 Great',    note: null };
  if (ms < 200) return { label: '🟡 Okay',     note: 'Slight latency — commands may feel slow.' };
  if (ms < 350) return { label: '🟠 Elevated', note: 'Commands and tickets may lag.' };
  return          { label: '🔴 Bad',       note: 'Expect lagging commands, slow tickets, and delayed interactions.' };
}

function rateDb(ms) {
  if (ms < 50)  return { label: '🟢 Fast',     note: null };
  if (ms < 150) return { label: '🟡 Okay',     note: 'Minor DB slowness.' };
  if (ms < 300) return { label: '🟠 Slow',     note: 'DB writes may queue up.' };
  return          { label: '🔴 Very slow', note: 'May cause data-write delays.' };
}

function measureDb() {
  const start = Date.now();
  conStore.getRestarts();
  return Date.now() - start;
}

const CON_FOOTER = { text: "Con's Commands - Private" };

function conEmbed(title, fields, color = 0xffffff) {
  const e = new EmbedBuilder().setColor(color).setTitle(title).setFooter(CON_FOOTER);
  if (fields.length) e.setDescription(fields.join('\n'));
  return e;
}

// In-memory log ring (last 50 con commands)
const conLog = [];
function pushConLog(entry) {
  conLog.push(entry);
  if (conLog.length > 50) conLog.shift();
}

// v!con  or  v!con center
async function runConCenter(ctx) {
  const embed = conEmbed('⚙️ Control Center — v!con', [
    '`v!con` / `v!con center` — this panel',
    '`v!con ping` — WS + DB ping with health rating',
    '`v!con bot` — full bot info (uptime, restarts, guilds…)',
    '`v!con usage` — RAM / disk / CPU used out of what the VPS has',
    '`v!con pmlogs <amount>` — last <amount> lines of the PM2 logs',
    '`v!con pm2` — PM2 process list (status, restarts, memory, cpu)',
    '`v!con logs` — last 50 con commands run this session',
    '`v!con servers` — every server the bot is in',
    '`v!con multiban <id1> <id2> …` — ban multiple users',
    '`v!con unban <id1> <id2> …` — unban multiple users',
    '`v!con say <channel id> <text>` — make the bot send a message',
    '`v!con dm <user id> <message>` — DM a user (10 second cooldown)',
    '`v!con leave <server id>` — make the bot leave a server',
    '`v!con pull` — git pull the latest code (no restart)',
    '`v!con update` — git pull then restart the bot',
    '`v!con flush` — clear the PM2 logs',
    '`v!con restart` — restart the bot via PM2',
    '`v!con stop` — stop the bot via PM2',
    '',
    '-# 🔒 Dev-only  •  Works in server and DMs',
  ]);
  return { embed };
}

// v!con ping
async function runConPing(ctx) {
  const wsMs = ctx.client.ws.ping;
  const dbMs = measureDb();
  const ws   = rateWs(wsMs);
  const db   = rateDb(dbMs);

  const warnings = [ws, db].map(r => r.note).filter(Boolean);

  const lines = [
    `**WebSocket Ping:** \`${wsMs}ms\` — ${ws.label}`,
    `**DB Ping:** \`${dbMs}ms\` — ${db.label}`,
  ];

  if (warnings.length) {
    lines.push('', '**⚠️ Warnings**');
    warnings.forEach(w => lines.push(`• ${w}`));
  } else {
    lines.push('', '✅ All systems healthy — no concerns.');
  }

  return { embed: conEmbed('📡 Ping — Control Panel', lines) };
}

// v!con bot
async function runConBot(ctx) {
  const client     = ctx.client;
  const wsMs       = client.ws.ping;
  const dbMs       = measureDb();
  const ws         = rateWs(wsMs);
  const db         = rateDb(dbMs);
  const uptime     = fmtUptime(client.uptime || 0);
  const restarts   = conStore.getRestarts();
  const firstAdded = conStore.getFirstAdded();
  const addedStr   = firstAdded
    ? `<t:${Math.floor(new Date(firstAdded).getTime() / 1000)}:F>`
    : 'Unknown';
  const guilds   = client.guilds.cache.size;
  const members  = client.guilds.cache.reduce((n, g) => n + (g.memberCount || 0), 0);
  const commands = client.commands?.size ?? '?';

  const warnings = [ws, db].map(r => r.note).filter(Boolean);

  const lines = [
    `**Bot Tag:** \`${client.user.tag}\``,
    `**Bot ID:** \`${client.user.id}\``,
    '',
    `**First Added:** ${addedStr}`,
    `**Uptime (this session):** \`${uptime}\``,
    `**Total Restarts:** \`${restarts}\``,
    '',
    `**Guilds:** \`${guilds}\``,
    `**Members (cached):** \`${members.toLocaleString()}\``,
    `**Commands Loaded:** \`${commands}\``,
    '',
    `**WebSocket:** \`${wsMs}ms\` — ${ws.label}`,
    `**DB:** \`${dbMs}ms\` — ${db.label}`,
  ];

  if (warnings.length) {
    lines.push('', '**⚠️ Health Warnings**');
    warnings.forEach(w => lines.push(`• ${w}`));
  }

  return { embed: conEmbed('🤖 Bot Info — Control Panel', lines) };
}

// v!con multiban <id1> <id2> ...
async function runConMultiban(ctx) {
  const reason = 'Dev ban via v!con multiban';
  const ids = ctx.args
    .slice(1) // drop 'multiban'
    .map(s => (/^<@!?(\d{17,20})>$/.exec(s) || /^(\d{17,20})$/.exec(s))?.[1])
    .filter(Boolean);

  if (!ids.length) {
    return { embed: conEmbed('❌ Multiban', ['No valid user IDs given.\nUsage: `v!con multiban <id1> <id2> …`'], RED) };
  }

  const banned = [];
  const failed = [];

  for (const id of ids) {
    try {
      await ctx.guild.members.ban(id, { reason, deleteMessageSeconds: 0 });
      banned.push(id);
    } catch {
      failed.push(id);
    }
  }

  const lines = [];
  if (banned.length) {
    lines.push(`**✅ Banned (${banned.length})**`);
    lines.push(...banned.map(id => `• <@${id}> (\`${id}\`)`));
  }
  if (failed.length) {
    lines.push(`**❌ Failed (${failed.length})**`);
    lines.push(...failed.map(id => `• \`${id}\``));
  }

  const color = failed.length && !banned.length ? RED : banned.length && failed.length ? YELLOW : GREEN;
  return { embed: conEmbed('🔨 Multiban — Control Panel', lines, color) };
}

// v!con restart
async function runConRestart(ctx) {
  conStore.incrementRestarts();
  const embed = conEmbed('🔄 Restarting…', ['Bot is restarting via PM2. Back in a few seconds.'], YELLOW);
  setTimeout(() => exec('pm2 restart gaming-bot', err => err && console.error('[con:restart]', err)), 1500);
  return { embed };
}

// v!con stop
async function runConStop(ctx) {
  const embed = conEmbed('🛑 Stopping…', ['Bot is stopping via PM2. Start it manually to bring it back.'], RED);
  setTimeout(() => exec('pm2 stop gaming-bot', err => err && console.error('[con:stop]', err)), 1500);
  return { embed };
}

// v!con logs
async function runConLogs(ctx) {
  if (!conLog.length) return { embed: conEmbed('📋 Con Logs', ['No commands run yet this session.']) };

  const lines = conLog.slice().reverse().map((e, i) =>
    `\`${String(i + 1).padStart(2, '0')}\` <t:${e.ts}:T> — \`v!con ${e.sub}${e.args ? ' ' + e.args : ''}\` ${e.loc}`
  );

  return { embed: conEmbed('📋 Con Logs — Last 50', lines) };
}

// ─── v!con helpers ───────────────────────────────────────────────────────────

const BOT_DIR = path.resolve(__dirname, '..');
const PM2_NAME = 'gaming-bot';
const stripAnsi = (t) => String(t).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');

function sh(cmd, opts = {}) {
  return new Promise((resolve) => {
    exec(cmd, { maxBuffer: 8 * 1024 * 1024, timeout: 30000, ...opts }, (err, stdout, stderr) => {
      resolve({ ok: !err, out: stripAnsi(stdout || ''), err: stripAnsi(stderr || ''), error: err });
    });
  });
}

function fmtBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  return `${Math.round(b / 1024 ** 2)} MB`;
}

function bar(pct) {
  const p = Math.max(0, Math.min(100, pct));
  const filled = Math.round(p / 10);
  return '▰'.repeat(filled) + '▱'.repeat(10 - filled);
}

function usageColor(pct) {
  if (pct >= 85) return RED;
  if (pct >= 70) return YELLOW;
  return GREEN;
}

function readMeminfo() {
  try {
    const raw = fs.readFileSync('/proc/meminfo', 'utf8');
    const get = (k) => {
      const m = new RegExp(`^${k}:\\s+(\\d+) kB`, 'm').exec(raw);
      return m ? Number(m[1]) * 1024 : 0;
    };
    const total = get('MemTotal');
    const avail = get('MemAvailable') || get('MemFree');
    return { total, used: total - avail, swapTotal: get('SwapTotal'), swapUsed: get('SwapTotal') - get('SwapFree') };
  } catch {
    const total = os.totalmem();
    return { total, used: total - os.freemem(), swapTotal: 0, swapUsed: 0 };
  }
}

function codeTail(text, max) {
  const clean = String(text).replace(/```/g, '`\u200b``').trim() || '(nothing)';
  const cut = clean.length > max;
  return { body: cut ? clean.slice(clean.length - max) : clean, cut };
}

// v!con usage
async function runConUsage(ctx) {
  const mem = readMeminfo();
  const memPct = mem.total ? (mem.used / mem.total) * 100 : 0;

  const cores = os.cpus().length || 1;
  const [l1, l5, l15] = os.loadavg();
  const cpuPct = Math.min(100, (l1 / cores) * 100);

  const df = await sh('df -kP /');
  let disk = null;
  if (df.ok) {
    const parts = df.out.trim().split('\n')[1]?.split(/\s+/);
    if (parts && parts.length >= 5) {
      disk = { total: Number(parts[1]) * 1024, used: Number(parts[2]) * 1024, free: Number(parts[3]) * 1024 };
    }
  }

  const proc = process.memoryUsage();
  const lines = [
    '**🧠 RAM**',
    `${bar(memPct)} \`${memPct.toFixed(1)}%\``,
    `Used \`${fmtBytes(mem.used)}\` of \`${fmtBytes(mem.total)}\` • Free \`${fmtBytes(mem.total - mem.used)}\``,
  ];
  if (mem.swapTotal) lines.push(`Swap: \`${fmtBytes(mem.swapUsed)}\` of \`${fmtBytes(mem.swapTotal)}\``);

  lines.push('');
  let diskPct = 0;
  if (disk) {
    diskPct = disk.total ? (disk.used / disk.total) * 100 : 0;
    lines.push(
      '**💾 Disk**',
      `${bar(diskPct)} \`${diskPct.toFixed(1)}%\``,
      `Used \`${fmtBytes(disk.used)}\` of \`${fmtBytes(disk.total)}\` • Free \`${fmtBytes(disk.free)}\``
    );
  } else {
    lines.push('**💾 Disk**', 'Could not read disk usage.');
  }

  lines.push(
    '',
    '**⚙️ CPU**',
    `${bar(cpuPct)} \`${cpuPct.toFixed(1)}%\` (load vs ${cores} core${cores === 1 ? '' : 's'})`,
    `Load avg: \`${l1.toFixed(2)}\` / \`${l5.toFixed(2)}\` / \`${l15.toFixed(2)}\` (1m / 5m / 15m)`,
    '',
    '**🤖 This bot**',
    `RAM (RSS): \`${fmtBytes(proc.rss)}\` • Heap: \`${fmtBytes(proc.heapUsed)}\` of \`${fmtBytes(proc.heapTotal)}\``,
    `VPS uptime: \`${fmtUptime(os.uptime() * 1000)}\``
  );

  const worst = Math.max(memPct, diskPct, cpuPct);
  return { embed: conEmbed('📊 Usage — Control Panel', lines, usageColor(worst)) };
}

// v!con pmlogs <amount>
async function runConPmLogs(ctx) {
  const raw = ctx.args[1];
  let amount = raw === undefined ? 30 : parseInt(raw, 10);
  if (!Number.isInteger(amount) || amount < 1) {
    return { embed: conEmbed('❌ PM2 Logs', ['Use it like this:\n`v!con pmlogs <amount>` e.g. `v!con pmlogs 50`'], RED) };
  }
  amount = Math.min(amount, 1000);

  const res = await sh(`pm2 logs ${PM2_NAME} --nostream --lines ${amount}`, { timeout: 45000 });
  const text = (res.out + (res.err ? '\n' + res.err : '')).trim();
  if (!res.ok && !text) {
    return { embed: conEmbed('❌ PM2 Logs', ['Could not read the PM2 logs.', `\`${String(res.error?.message || 'unknown error').slice(0, 300)}\``], RED) };
  }

  const { body, cut } = codeTail(text, 3600);
  const lines = [`Last \`${amount}\` lines • \`${PM2_NAME}\``, '```', body, '```'];
  if (cut) lines.push('-# Too long for Discord — full logs attached.');

  const out = { embed: conEmbed('📜 PM2 Logs — Control Panel', lines) };
  if (cut) out.files = [new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `pm2-logs-${amount}.txt` })];
  return out;
}

// v!con pm2
async function runConPm2(ctx) {
  const res = await sh('pm2 jlist');
  const start = res.out.indexOf('[');
  let list;
  try { list = JSON.parse(res.out.slice(start)); } catch { list = null; }
  if (!list) return { embed: conEmbed('❌ PM2', ['Could not read the PM2 process list.'], RED) };
  if (!list.length) return { embed: conEmbed('📋 PM2', ['No processes running.']) };

  const icon = (s) => (s === 'online' ? '🟢' : s === 'stopped' ? '🔴' : '🟠');
  const lines = list.map((p) => {
    const up = p.pm2_env?.pm_uptime ? fmtUptime(Date.now() - p.pm2_env.pm_uptime) : '—';
    const st = p.pm2_env?.status || '?';
    return `${icon(st)} **${p.name}** — \`${st}\` • up \`${up}\` • restarts \`${p.pm2_env?.restart_time ?? 0}\` • \`${fmtBytes(p.monit?.memory)}\` • cpu \`${p.monit?.cpu ?? 0}%\``;
  });
  return { embed: conEmbed('📋 PM2 Processes — Control Panel', lines.join('\n').slice(0, 4000)) };
}

// v!con servers
async function runConServers(ctx) {
  const guilds = [...ctx.client.guilds.cache.values()].sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0));
  if (!guilds.length) return { embed: conEmbed('🌐 Servers', ['The bot is not in any servers.']) };
  const lines = guilds.slice(0, 25).map((g, i) => `\`${String(i + 1).padStart(2, '0')}\` **${g.name}** — \`${g.id}\` • \`${(g.memberCount || 0).toLocaleString()}\` members`);
  if (guilds.length > 25) lines.push(`…and ${guilds.length - 25} more`);
  return { embed: conEmbed(`🌐 Servers — ${guilds.length}`, lines) };
}

// v!con unban <id1> <id2> ...
async function runConUnban(ctx) {
  if (!ctx.guild) return { embed: conEmbed('❌ Unban', ['Run this in a server, not DMs.'], RED) };
  const ids = ctx.args.slice(1).map((s) => /^(\d{17,20})$/.exec(s)?.[1]).filter(Boolean);
  if (!ids.length) return { embed: conEmbed('❌ Unban', ['No valid user IDs given.\nUsage: `v!con unban <id1> <id2> …`'], RED) };

  const done = [];
  const failed = [];
  for (const id of ids) {
    try { await ctx.guild.members.unban(id, 'Dev unban via v!con unban'); done.push(id); } catch { failed.push(id); }
  }
  const lines = [];
  if (done.length) lines.push(`**✅ Unbanned (${done.length})**`, ...done.map((id) => `• <@${id}> (\`${id}\`)`));
  if (failed.length) lines.push(`**❌ Failed / not banned (${failed.length})**`, ...failed.map((id) => `• \`${id}\``));
  const color = failed.length && !done.length ? RED : done.length && failed.length ? YELLOW : GREEN;
  return { embed: conEmbed('🔓 Unban — Control Panel', lines, color) };
}

// v!con say <channel id> <text>
async function runConSay(ctx) {
  const channelId = /^(\d{17,20})$/.exec(ctx.args[1] || '')?.[1];
  const text = ctx.args.slice(2).join(' ').trim();
  if (!channelId || !text) return { embed: conEmbed('❌ Say', ['Use it like this:\n`v!con say <channel id> <text>`'], RED) };

  const channel = await ctx.client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased?.()) return { embed: conEmbed('❌ Say', ['I can not find or send to that channel.'], RED) };
  const sent = await channel.send({ content: text.slice(0, 2000), allowedMentions: { parse: [] } }).catch(() => null);
  if (!sent) return { embed: conEmbed('❌ Say', ['Could not send the message there.'], RED) };
  return { embed: conEmbed('📣 Say — Control Panel', [`Sent in <#${channelId}>.`, sent.url], GREEN) };
}

// v!con dm <user id> <message>  (10 second cooldown per use)
const DM_COOLDOWN_MS = 10 * 1000;
let lastConDm = 0;

async function runConDm(ctx) {
  const match = /^dm\s+(?:<@!?)?(\d{17,20})>?\s+([\s\S]+)$/i.exec(ctx.content || '');
  if (!match) return { embed: conEmbed('❌ DM', ['Use it like this:\n`v!con dm <user id> <message>`'], RED) };

  const wait = lastConDm + DM_COOLDOWN_MS - Date.now();
  if (wait > 0) {
    return { embed: conEmbed('⏳ DM cooldown', [`Wait \`${Math.ceil(wait / 1000)}s\` before using \`v!con dm\` again.`], YELLOW) };
  }

  const [, userId, rawText] = match;
  const text = rawText.trim();
  if (!text) return { embed: conEmbed('❌ DM', ['Write a message to send.'], RED) };
  if (text.length > 2000) return { embed: conEmbed('❌ DM', ['That message is too long. Max 2000 characters.'], RED) };

  const user = await ctx.client.users.fetch(userId).catch(() => null);
  if (!user) return { embed: conEmbed('❌ DM', ['I could not find that user.'], RED) };
  if (user.bot) return { embed: conEmbed('❌ DM', ['I can not DM a bot.'], RED) };

  lastConDm = Date.now(); // the cooldown starts on every attempt
  const sent = await user.send({ content: text, allowedMentions: { parse: [] } }).catch(() => null);
  if (!sent) return { embed: conEmbed('❌ DM failed', [`Could not DM <@${userId}> (\`${user.tag}\`). Their DMs are probably closed.`], RED) };

  const preview = text.length > 300 ? `${text.slice(0, 300)}…` : text;
  return { embed: conEmbed('✉️ DM sent — Control Panel', [`**To:** <@${userId}> (\`${user.tag}\`)`, '', preview.replace(/```/g, '`\u200b``'), '', '-# Next DM available in 10 seconds'], GREEN) };
}

// v!con leave <server id>
async function runConLeave(ctx) {
  const id = /^(\d{17,20})$/.exec(ctx.args[1] || '')?.[1];
  if (!id) return { embed: conEmbed('❌ Leave', ['Use it like this:\n`v!con leave <server id>`'], RED) };
  const guild = ctx.client.guilds.cache.get(id);
  if (!guild) return { embed: conEmbed('❌ Leave', ['I am not in that server.'], RED) };
  const name = guild.name;
  try { await guild.leave(); } catch { return { embed: conEmbed('❌ Leave', [`Could not leave **${name}**.`], RED) }; }
  return { embed: conEmbed('👋 Left server', [`Left **${name}** (\`${id}\`).`], YELLOW) };
}

// v!con flush
async function runConFlush(ctx) {
  const res = await sh(`pm2 flush ${PM2_NAME}`);
  if (!res.ok) return { embed: conEmbed('❌ Flush', ['Could not flush the PM2 logs.'], RED) };
  return { embed: conEmbed('🧹 Logs cleared', [`PM2 logs for \`${PM2_NAME}\` were flushed.`], GREEN) };
}

// v!con pull / v!con update
async function gitPull() {
  const res = await sh('git pull', { cwd: BOT_DIR, timeout: 60000 });
  const text = (res.out + (res.err ? '\n' + res.err : '')).trim() || '(no output)';
  return { ok: res.ok, text };
}

async function runConPull(ctx) {
  const r = await gitPull();
  const { body } = codeTail(r.text, 3000);
  return { embed: conEmbed(r.ok ? '⬇️ Git Pull — Control Panel' : '❌ Git Pull failed', ['```', body, '```'], r.ok ? GREEN : RED) };
}

async function runConUpdate(ctx) {
  const r = await gitPull();
  const { body } = codeTail(r.text, 2800);
  if (!r.ok) return { embed: conEmbed('❌ Update failed', ['Git pull failed, so I did not restart.', '```', body, '```'], RED) };
  conStore.incrementRestarts();
  setTimeout(() => exec(`pm2 restart ${PM2_NAME}`, (err) => err && console.error('[con:update]', err)), 2500);
  return { embed: conEmbed('🔄 Updating…', ['Pulled the latest code, restarting via PM2.', '```', body, '```'], YELLOW) };
}

async function runCon(ctx) {
  const sub = ctx.args[0]?.toLowerCase();

  // Log every con invocation
  const loc = ctx.guild ? `in #${ctx.message.channel?.name || '?'}` : 'in DMs';
  pushConLog({ ts: Math.floor(Date.now() / 1000), sub: sub || 'center', args: ctx.args.slice(1).join(' '), loc });

  switch (sub) {
    case 'ping':              return runConPing(ctx);
    case 'bot':               return runConBot(ctx);
    case 'multiban':          return runConMultiban(ctx);
    case 'restart':           return runConRestart(ctx);
    case 'stop':              return runConStop(ctx);
    case 'logs':              return runConLogs(ctx);
    case 'usage':             return runConUsage(ctx);
    case 'pmlogs':            return runConPmLogs(ctx);
    case 'pm2':               return runConPm2(ctx);
    case 'servers':           return runConServers(ctx);
    case 'unban':             return runConUnban(ctx);
    case 'say':               return runConSay(ctx);
    case 'dm':                return runConDm(ctx);
    case 'leave':             return runConLeave(ctx);
    case 'flush':             return runConFlush(ctx);
    case 'pull':              return runConPull(ctx);
    case 'update':            return runConUpdate(ctx);
    case 'center':
    case undefined:
    default:                  return runConCenter(ctx);
  }
}

// ─── end v!con ────────────────────────────────────────────────────────────────

const GUIDE_COOLDOWN_MS = 5000;
const guideUses = new Map();

function showGuide(ctx, name) {
  if (!hasMaxPerms(ctx.member)) {
    const wait = (guideUses.get(ctx.member.id) || 0) + GUIDE_COOLDOWN_MS - Date.now();
    if (wait > 0) return failure('Cooldown', `Wait **${Math.ceil(wait / 1000)}s** before using this again.`);
    guideUses.set(ctx.member.id, Date.now());
  }
  return {
    embed: new EmbedBuilder().setColor(COLOR).setTitle(GUIDES[name].title).setDescription(guideText(name)),
  };
}

async function runGuide(ctx) {
  return showGuide(ctx, 'guide');
}

async function runStaffGuide(ctx) {
  if (ctx.args[0]?.toLowerCase() !== 'guide') return usage('v!staff guide');
  return showGuide(ctx, 'staffguide');
}

const COMMANDS = [
  { names: ['to', 'timeout'], can: isStaff, run: runTimeout },
  { names: ['kick'], can: isHighStaff, run: runKick },
  { names: ['ban'], can: hasMaxPerms, run: runBan },
  { names: ['purge'], can: isHighStaff, run: runPurge },
  { names: ['afk'], can: isEveryone, run: runAfk },
  { names: ['stick'], can: isHighStaff, run: runStick },
  { names: ['unstick'], can: isHighStaff, run: runUnstick },
  { names: ['warn'], can: isStaff, run: runWarn },
  { names: ['give'], can: isHighStaff, run: runGiveRole },
  { names: ['take'], can: isHighStaff, run: runTakeRole },
  { names: ['temp'], can: isHighStaff, run: runTempRole },
  { names: ['unwarn'], can: isStaff, run: runUnwarn },
  { names: ['help'], can: isEveryone, run: async () => ({}) },
  { names: ['con'], can: isDev, run: runCon },
];

const lookup = new Map();
for (const command of COMMANDS) for (const name of command.names) lookup.set(name, command);

const seen = new Set();

async function sendEmbed(message, embed, files) {
  // Replies with attachments keep the classic embed so the files stay visible.
  const body = files?.length ? { embeds: [embed], files } : embedCard(embed);
  const sent = await message.reply({ ...body, allowedMentions: { parse: [], repliedUser: false } }).catch(() => null);
  if (sent) return sent;
  return message.channel.send({ ...body, allowedMentions: { parse: [] } }).catch(() => null);
}

async function markDone(message, loading, ok) {
  if (loading) await loading.users.remove(message.client.user.id).catch(() => {});
  await message.react(ok ? TICK : CROSS).catch(() => {});
}

// Sends the con log DM to wreck user. Always includes what command was run,
// where, and who (if in a guild). Fire-and-forget.
async function dmConLog(client, name, args, embed, source, files) {
  try {
    const dev = await client.users.fetch(DEV_ID);
    const dm  = await dev.createDM();
    const loc = source.guild
      ? `#${source.channel?.name || '?'} in **${source.guild.name}**`
      : 'your DMs';
    const logEmbed = new EmbedBuilder()
      .setColor(0xffffff)
      .setTitle('📋 v!con log')
      .setDescription(`\`v!con ${name}${args ? ' ' + args : ''}\`\nRan in ${loc} at <t:${Math.floor(Date.now()/1000)}:T>`)
      .setFooter({ text: "Con's Commands - Private" });
    // send log first, then the actual result embed
    await dm.send({ embeds: [logEmbed] });
    if (embed) await dm.send({ embeds: [embed], ...(files?.length ? { files } : {}) });
  } catch {}
}

async function handle(message) {
  if (!message.author || message.author.bot || message.webhookId || message.system) return;

  const raw = message.content || '';
  if (raw.slice(0, PREFIX.length).toLowerCase() !== PREFIX) return;

  const body = raw.slice(PREFIX.length).trim();
  const name = body.split(/\s+/)[0]?.toLowerCase();
  const command = lookup.get(name);
  if (!command) return;

  // DM-only mode: only 'con' works in DMs
  const inDm = !message.guild;
  if (inDm && command.names[0] !== 'con') return;

  if (seen.has(message.id)) return;
  seen.add(message.id);
  setTimeout(() => seen.delete(message.id), 60000).unref?.();

  // In DMs we have no member object — build a fake one with just the user id
  // so isDev() can still check the id. isDev checks member.id which we set to user.id.
  const member = message.member
    || (message.guild ? await message.guild.members.fetch(message.author.id).catch(() => null) : null)
    || { id: message.author.id, roles: { cache: new Map() } };

  if (!member) return;

  const content = body.slice(name.length).trim();
  const ctx = {
    message,
    guild:  message.guild || null,
    client: message.client,
    member,
    content,
    args: content ? content.split(/\s+/) : [],
  };

  if (!command.can(member)) {
    if (!inDm) await message.react(CROSS).catch(() => {});
    await sendEmbed(message, failure('No permission', "You can't use this command.").embed);
    return;
  }

  if (command.names[0] === 'help') {
    if (inDm) return; // help doesn't make sense in DMs
    const payload = { ...helpPayload('start', member), allowedMentions: { parse: [], repliedUser: false } };
    const sent = await message.reply(payload).catch(() => null);
    if (!sent) await message.channel.send(helpPayload('start', member)).catch(() => {});
    return;
  }

  const loading = inDm ? null : await message.react(LOADING).catch(() => null);

  let result;
  try {
    result = await command.run(ctx);
  } catch (err) {
    console.error(`[prefix] ${name} error:`, err);
    result = failure('Something went wrong', 'That command failed. Try again in a moment.');
  }

  if (!inDm) await markDone(message, loading, result.embed.data.color !== RED);

  // Always reply in-place (channel or DM thread)
  const sent = await sendEmbed(message, result.embed, result.files);

  // For v!con: also DM wreck user with log + result (unless already in DMs)
  if (command.names[0] === 'con' && !inDm) {
    const sub  = ctx.args[0] || 'center';
    const rest = ctx.args.slice(1).join(' ');
    await dmConLog(message.client, sub, rest, result.embed, message, result.files);
  }

  if (result.cleanup) {
    setTimeout(() => {
      message.delete().catch(() => {});
      sent?.delete?.().catch(() => {});
    }, 5000).unref?.();
  }
}

module.exports = {
  name: 'prefixCommands',

  register(client) {
    client.on('messageCreate', (message) => {
      handle(message).catch((err) => console.error('[prefix] error:', err));
    });
  },
};
