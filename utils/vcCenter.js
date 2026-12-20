const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
  MessageFlags,
} = require('discord.js');
const economy = require('./economy');
const cfg = require('./voidscoveConfig');
const settings = require('./vcSettings');
const { vbox: box, priv } = require('./box');
const vbLog = require('./vbLog');
const vcTheme = require('./vcTheme');
const { hasMaxPerms } = require('./permissions');
const { profilePayload } = require('./profile');
const { homePayload, membersPayload, themePayload, pricesPayload, logsPayload, discountsPayload } = require('./shopCenter');
const { shopPayload } = require('./shopCart');
const { protState, PROT, cooldownMs } = require('./voidscove');
const vcPin = require('./vcPin');

const fmt = economy.fmt;
const round1 = (n) => Math.round(n * 10) / 10;
const stamp = (ms, style = 'R') => `<t:${Math.floor(ms / 1000)}:${style}>`;
const row = (...components) => new ActionRowBuilder().addComponents(...components);
const btn = (id, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setEmoji(emoji).setStyle(style);

function centerPayload() {
  const now = vcTheme.current();

  return box(
    [
      `## ${now.icon}  VoidsCove Center\n-# Everything for the shop, profiles, the bank, themes, prices and logs in one place. Only people with max perms can see this.`,
      [
        '🛠️  **Control Panel**  ·  give items, sales, specials, custom items and announcements.',
        `🎨  **Theme**  ·  now ${now.emoji} **${now.name}**. Holidays or any colour.`,
        '💲  **Prices**  ·  change what every item costs.',
        '🏷️  **Sales**  ·  Christmas, Halloween and other discounts in two clicks.',
        '👥  **Members**  ·  take or give VB, remove badges and items, take boxes and entries.',
        `🧾  **Logs**  ·  everything VB related is recorded in <#${settings.logChannelId()}>.`,
      ].join('\n'),
      [
        '🏦  **VoidsCove section**  ·  protection, hack kits and cooldowns.',
        '🪪  **Profiles and banks**  ·  look anyone up.',
        `🚫  **Cut VB**  ·  take ${cfg.CUT_PERCENT}% of someone's VB for suspected abuse.`,
        `🔑  **PIN panels**  ·  post the Forgot PIN and New Update messages in <#${cfg.PIN_CHANNEL_ID}>.`,
      ].join('\n'),
    ],
    {
      rows: [
        row(btn('vcv_c_shopcenter', 'Control Panel', '🛠️', ButtonStyle.Primary), btn('vcv_c_theme', 'Theme', '🎨', ButtonStyle.Primary), btn('vcv_c_prices', 'Prices', '💲', ButtonStyle.Primary), btn('vcv_c_sales', 'Sales', '🏷️', ButtonStyle.Primary), btn('vcv_c_logs', 'Logs', '🧾', ButtonStyle.Primary)),
        row(btn('vcv_c_members', 'Members', '👥', ButtonStyle.Primary), btn('vcv_c_shop', 'Open Shop', '🛒', ButtonStyle.Success), btn('vcv_c_section', 'VoidsCove Section', '🏦'), btn('vcv_c_profile', 'View Profile', '🪪'), btn('vcv_c_bank', 'View Bank', '💰')),
        row(btn('vcv_c_cut', `Cut VB ${cfg.CUT_PERCENT}%`, '🚫', ButtonStyle.Danger), btn('vcv_c_panels', 'Post PIN Panels', '🔑')),
      ],
    }
  );
}

const pickPayload = (mode, title, hint) =>
  box([`## ${title}`, `-# ${hint}`], {
    rows: [row(new UserSelectMenuBuilder().setCustomId(`vcv_cu:${mode}`).setPlaceholder('Pick a person').setMinValues(1).setMaxValues(1))],
  });

function bankView(user) {
  const u = economy.peek(user.id);
  const v = u.vc;
  const prot = (type) => {
    const s = protState(user.id, type);
    return s === 'active' ? `on until ${stamp(v[PROT[type].field], 'D')}` : s === 'pending' ? 'waiting on renewal' : 'off';
  };
  const wait = cooldownMs(user.id);

  return box([
    `## 💰  ${user.displayName || user.username}'s VoidsCove bank`,
    [
      `💵  **Cash**  ·  ${fmt(u.vb)}`,
      `🏦  **Bank**  ·  ${fmt(v.bank)}`,
      `🔐  **PIN**  ·  ${v.pin ? `||${v.pin}||` : 'not set yet'}${v.lockUntil > Date.now() ? `  ·  locked until ${stamp(v.lockUntil)}` : ''}`,
      `🔔  **Alerts**  ·  ${v.muted ? 'muted' : 'on'}`,
    ].join('\n'),
    [
      `🛡️  **Bank Protection**  ·  ${prot('bank')}`,
      `💵  **Cash Protection**  ·  ${prot('cash')}`,
      `🧰  **Hack kits**  ·  ${v.kits}`,
      `⏱️  **Steal cooldown**  ·  ${wait ? `${Math.round(wait / 86400000)} day(s)` : 'none'}${v.lastSteal ? `  ·  last try ${stamp(v.lastSteal)}` : ''}`,
      v.immuneUntil > Date.now() ? `🧱  **Cannot be targeted** until ${stamp(v.immuneUntil)}` : null,
    ]
      .filter(Boolean)
      .join('\n'),
  ]);
}

async function handle(interaction) {
  const id = interaction.customId;

  if (!hasMaxPerms(interaction.member)) {
    return interaction.reply(priv(box('❌ You can\'t use this.')));
  }

  if (interaction.isButton()) {
    if (id === 'vcv_c_shopcenter') return interaction.reply(priv(homePayload()));
    if (id === 'vcv_c_members') return interaction.reply(priv(membersPayload(interaction.user.id)));
    if (id === 'vcv_c_theme') return interaction.reply(priv(themePayload()));
    if (id === 'vcv_c_prices') return interaction.reply(priv(pricesPayload()));
    if (id === 'vcv_c_sales') return interaction.reply(priv(discountsPayload(false)));
    if (id === 'vcv_c_logs') return interaction.reply(priv(logsPayload()));
    if (id === 'vcv_c_shop') return interaction.reply(priv(shopPayload(interaction.user.id)));
    if (id === 'vcv_c_section') return interaction.reply(priv(shopPayload(interaction.user.id, 'voidscove')));
    if (id === 'vcv_c_profile') return interaction.reply(priv(pickPayload('profile', '🪪  View a profile', 'Pick who to look up.')));
    if (id === 'vcv_c_bank') return interaction.reply(priv(pickPayload('bank', '💰  View a bank', 'Pick who to look up.')));
    if (id === 'vcv_c_panels') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await vcPin.postPanels(interaction.client);
      return interaction.editReply({ content: `${result.ok ? '✅' : '❌'} ${result.msg}` });
    }
    if (id === 'vcv_c_cut') return interaction.reply(priv(pickPayload('cut', `🚫  Cut VB ${cfg.CUT_PERCENT}%`, 'Pick the person. You will be asked to confirm before anything is taken.')));

    if (id.startsWith('vcv_cutok:')) {
      const targetId = id.slice(10);
      const u = economy.user(targetId);
      const cashCut = round1((u.vb * cfg.CUT_PERCENT) / 100);
      const bankCut = round1((u.vc.bank * cfg.CUT_PERCENT) / 100);

      u.vb = round1(u.vb - cashCut);
      u.vc.bank = round1(u.vc.bank - bankCut);
      economy.touch();

      vbLog.staff(interaction.user, 'VB cut', [`🚫  <@${targetId}>`, `💵  Cash −${fmt(cashCut)}`, `🏦  Bank −${fmt(bankCut)}`]);

      interaction.client.users
        .fetch(targetId)
        .then((user) => user.send(box(['## 🚫  Your VB was cut', `A staff member took ${cfg.CUT_PERCENT}% of your VB for suspected abuse.`])))
        .catch(() => {});

      return interaction.update(
        box([`## ✅  Done`, `Took ${fmt(cashCut)} from <@${targetId}>'s cash and ${fmt(bankCut)} from their bank.\n-# Now: ${fmt(u.vb)} cash, ${fmt(u.vc.bank)} bank.`])
      );
    }

    if (id === 'vcv_cutno') return interaction.update(box('Cancelled. Nothing was taken.'));
  }

  if (interaction.isUserSelectMenu() && id.startsWith('vcv_cu:')) {
    const mode = id.slice(7);
    const user = interaction.users.first();
    if (!user) return null;

    if (user.bot) return interaction.update(box('Bots have no profile or bank.'));

    if (mode === 'profile') {
      const member = interaction.guild ? await interaction.guild.members.fetch(user.id).catch(() => null) : null;
      return interaction.reply({ ...profilePayload(user, member, interaction.user.id), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
    }

    if (mode === 'bank') return interaction.reply(priv(bankView(interaction.members?.first?.() || user)));

    if (mode === 'cut') {
      const u = economy.peek(user.id);
      return interaction.update(
        box(
          [
            `## 🚫  Cut ${cfg.CUT_PERCENT}% of <@${user.id}>'s VB?`,
            `This takes ${cfg.CUT_PERCENT}% of their cash (${fmt(u.vb)}) and their bank (${fmt(u.vc.bank)}). They get a DM about it.`,
          ],
          { rows: [row(btn(`vcv_cutok:${user.id}`, 'Yes, cut it', '🚫', ButtonStyle.Danger), btn('vcv_cutno', 'Cancel', '✖️'))] }
        )
      );
    }
  }

  return null;
}

module.exports = { centerPayload, handle };
