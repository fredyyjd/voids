const economy = require('./economy');
const vcTheme = require('./vcTheme');
const { card } = require('./ui');

function balanceCard(user, member, self = false, { ephemeral = true } = {}) {
  const u = economy.peek(user.id);
  const rank = economy.rankOf(user.id);
  const name = member?.displayName || user.username;

  const blocks = self
    ? [
        [`# ${economy.fmt(economy.worthOf(u))}`, '-# Total worth'],
        [`💵  **Cash**  ·  ${economy.fmt(u.vb)}`, `🏦  **Bank**  ·  ${economy.fmt(u.vc?.bank || 0)}`],
      ]
    : [[`# ${economy.fmt(u.vb)}`, '-# Cash on hand']];

  return card({
    color: vcTheme.color(),
    thumb: user.displayAvatarURL({ size: 128 }),
    header: [`## 💰  ${self ? 'Your wallet' : `${name}'s wallet`}`],
    blocks,
    footer: self && rank.vb ? `Richest in the server: #${rank.vb}` : null,
    ephemeral,
  });
}

module.exports = { balanceCard };
