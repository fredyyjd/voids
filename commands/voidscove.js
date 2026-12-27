const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { profilePayload } = require('../utils/profile');
const { hasMaxPerms } = require('../utils/permissions');
const { fail, NO_PERMS } = require('../utils/reply');
const { priv } = require('../utils/box');
const voidscove = require('../utils/voidscove');
const { centerPayload } = require('../utils/vcCenter');
const { balancePayload } = require('../utils/vcBalance');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('voidscove')
    .setDescription('Your profile, bank and VB')
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('profile')
        .setDescription('See a profile')
        .addUserOption((o) => o.setName('user').setDescription('Default you'))
    )
    .addSubcommand((sub) => sub.setName('bank').setDescription('Open your bank'))
    .addSubcommand((sub) => sub.setName('bal').setDescription('Check your balance'))
    .addSubcommand((sub) =>
      sub
        .setName('pay')
        .setDescription('Pay someone VB')
        .addUserOption((o) => o.setName('user').setDescription('Who to pay').setRequired(true))
        .addNumberOption((o) => o.setName('amount').setDescription('How much VB').setMinValue(1).setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('steal')
        .setDescription('Try to steal VB')
        .addUserOption((o) => o.setName('user').setDescription('Who to steal from').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('type')
            .setDescription('What to go after')
            .setRequired(true)
            .addChoices({ name: 'Cash', value: 'cash' }, { name: 'Bank (needs a Bank Hack Kit)', value: 'bank' })
        )
    )
    .addSubcommand((sub) => sub.setName('center').setDescription('Control panel')),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'bal') return interaction.reply(priv(balancePayload(interaction.user)));
    if (sub === 'bank') return voidscove.openBank(interaction);
    if (sub === 'pay') return voidscove.startPay(interaction);
    if (sub === 'steal') return voidscove.steal(interaction);

    if (sub === 'center') {
      if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);
      return interaction.reply(priv(centerPayload()));
    }

    const target = interaction.options.getUser('user') || interaction.user;

    if (target.bot) {
      return interaction.reply({ content: 'Bots do not have a profile.', flags: MessageFlags.Ephemeral });
    }

    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    return interaction.reply(profilePayload(target, member, interaction.user.id));
  },
};
