const { logModAction } = require('./modLog');

const UNITS = { s: 1, m: 60, h: 3600 };
const MAX_SECONDS = 6 * 3600; // Discord's limit

// "10", "10s", "5m", "1h" or "off" -> seconds. null if it makes no sense.
function parseSlowmode(input) {
  const value = String(input || '').trim().toLowerCase();
  if (value === 'off') return 0;
  const match = /^(\d{1,5})([smh]?)$/.exec(value);
  if (!match) return null;
  const seconds = Number(match[1]) * UNITS[match[2] || 's'];
  return seconds <= MAX_SECONDS ? seconds : null;
}

function label(seconds) {
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds % 60 === 0) return `${seconds / 60}m`;
  return `${seconds}s`;
}

// Used by /slowmode and v!slowmode.
async function setSlowmode({ guild, channel, user, input }) {
  const seconds = parseSlowmode(input);
  if (seconds === null) return { ok: false, text: 'Use a time like `10s`, `5m`, `1h` (max 6h) or `off`.' };

  try {
    await channel.setRateLimitPerUser(seconds);
  } catch {
    return { ok: false, text: "I couldn't change slowmode here. Check my permissions." };
  }

  await Promise.resolve(
    logModAction(guild, { action: 'Slowmode', moderator: user, target: user, reason: `#${channel.name}: ${seconds ? label(seconds) : 'off'}` })
  ).catch(() => {});

  return { ok: true, text: seconds ? `Slowmode set to **${label(seconds)}**.` : 'Slowmode is off.' };
}

module.exports = { setSlowmode, parseSlowmode };
