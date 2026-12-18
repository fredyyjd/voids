const economy = require('./economy');
const { vbox } = require('./box');
const cfg = require('./voidscoveConfig');

const fmt = economy.fmt;
const stamp = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;

// Cash, bank and net worth. Used by /voidscove bal and v!bal (both are private).
function balancePayload(user) {
  const u = economy.peek(user.id);
  const v = u.vc;
  const worth = economy.worthOf(u);
  const rank = economy.rankOf(user.id).vb;
  const share = worth > 0 ? Math.round((v.bank / worth) * 10) : 0;
  const next = (v.lastWork || 0) + cfg.WORK.cooldownMs;

  return vbox([
    '## 💰  Your balance\n-# Only you can see this.',
    [
      `💵  **Cash**  ·  ${fmt(u.vb)}\n-# On you, so a thief can reach it.`,
      `🏦  **Bank**  ·  ${fmt(v.bank)}\n-# Safe behind your PIN.`,
      `💎  **Net worth**  ·  ${fmt(worth)}${rank ? `  ·  rank **#${rank}**` : ''}`,
      `-# 🔒 ${'▰'.repeat(share)}${'▱'.repeat(10 - share)}  ${worth > 0 ? Math.round((v.bank / worth) * 100) : 0}% in the bank`,
    ].join('\n'),
    `🛠️  **Next job shift**  ·  ${next > Date.now() ? stamp(next) : 'ready now. Run `v!cove job`'}`,
  ]);
}

module.exports = { balancePayload };
