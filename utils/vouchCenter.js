const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  UserSelectMenuBuilder,
  MessageFlags,
} = require('discord.js');
const { hasMaxPerms } = require('./permissions');
const { fail, NO_PERMS } = require('./reply');
const { COLOR } = require('./theme');
const tracker = require('./vouchTracker');
const scamUtil = require('./scamVouch');

const NO_PING = { parse: [] };
const RED = 0xED4245;
const YELLOW = 0xFEE75C;
const MEDALS = ['🥇', '🥈', '🥉'];

const ACTIONS = {
  lookup: { label: 'Look up', pick: 'Pick the user to look up', style: ButtonStyle.Primary },
  rvouch: { label: 'Remove vouches', pick: 'Pick who to remove all vouches from', style: ButtonStyle.Secondary },
  rscam: { label: 'Remove scam', pick: 'Pick who to remove one scam record from', style: ButtonStyle.Danger },
};

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 'es'}`;

function homeEmbed() {
  return new EmbedBuilder()
    .setColor(COLOR)
    .setTitle('Vouch Center')
    .setDescription('Manage vouches and scam records from here.\nPick an action below.')
    .addFields(
      { name: 'Total vouches', value: `${tracker.totalVouches()}`, inline: true },
      {
        name: 'How it works',
        value:
          '**Look up** vouches and scam records for a user\n' +
          '**Remove vouches** clears every vouch a user has\n' +
          '**Remove scam** removes one scam record, the scam roles only come off when it was their last',
      }
    );
}

function homeRows() {
  const btn = (id, def) => new ButtonBuilder().setCustomId(`vc:${id}`).setLabel(def.label).setStyle(def.style);
  return [
    new ActionRowBuilder().addComponents(btn('lookup', ACTIONS.lookup), btn('rvouch', ACTIONS.rvouch), btn('rscam', ACTIONS.rscam)),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('vc:total').setLabel('Server total').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('vc:lb').setLabel('Leaderboard').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('vc:scan').setLabel('Re-scan').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('vc:refresh').setLabel('Refresh').setStyle(ButtonStyle.Secondary)
    ),
  ];
}

function backRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('vc:home').setLabel('Back to Vouch Center').setStyle(ButtonStyle.Secondary)
  );
}

function pickRows() {
  return [
    new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder().setCustomId('vc:pick').setPlaceholder('Choose a user').setMinValues(1).setMaxValues(1)
    ),
    backRow(),
  ];
}

function confirmRows() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('vc:confirm-rvouch').setLabel('Yes, remove them').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('vc:home').setLabel('Cancel').setStyle(ButtonStyle.Secondary)
    ),
  ];
}

function infoEmbed(user) {
  const vouches = tracker.vouchesFor(user.id);
  const scams = scamUtil.scamRecordsFor(user.id);

  const embed = new EmbedBuilder()
    .setColor(COLOR)
    .setTitle(`Vouch Center - ${user.username}`)
    .setThumbnail(user.displayAvatarURL())
    .addFields(
      { name: 'Vouches received', value: `**${vouches.length}**`, inline: true },
      { name: 'Scam reports accepted', value: `**${scams.length}**`, inline: true }
    );

  if (scams.length) {
    const lines = scams.slice(-5).reverse().map((r, i) =>
      `**${i + 1}.** reported by <@${r.reporterId}> - <t:${Math.floor(r.ts / 1000)}:R>\n> ${(r.proof || 'no proof stored').slice(0, 150)}`
    );
    embed.addFields({ name: 'Scam records (latest 5)', value: lines.join('\n\n') });
  }

  return embed;
}

function leaderboardEmbed() {
  const top = tracker.leaderboard().slice(0, 10);
  const embed = new EmbedBuilder().setColor(COLOR).setTitle('Vouch Leaderboard');

  if (!top.length) return embed.setDescription('No vouches yet.');

  return embed
    .setDescription(
      top.map((row, i) => `${MEDALS[i] || `**${i + 1}.**`} <@${row.userId}> - **${plural(row.count, 'vouch')}**`).join('\n')
    )
    .setFooter({ text: `${tracker.totalVouches()} vouches in total` });
}

async function open(interaction) {
  if (!hasMaxPerms(interaction.member)) return fail(interaction, NO_PERMS);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const state = { action: null, target: null };

  const message = await interaction.editReply({
    embeds: [homeEmbed()],
    components: homeRows(),
    allowedMentions: NO_PING,
  });

  const home = (i) => i.update({ embeds: [homeEmbed()], components: homeRows(), allowedMentions: NO_PING });

  const collector = message.createMessageComponentCollector({
    filter: (i) => i.user.id === interaction.user.id && i.customId.startsWith('vc:'),
    time: 15 * 60 * 1000,
  });

  collector.on('collect', async (i) => {
    try {
      const id = i.customId.slice(3);

      if (id === 'home' || id === 'refresh') {
        state.action = null;
        state.target = null;
        return await home(i);
      }

      if (ACTIONS[id]) {
        state.action = id;
        return await i.update({
          embeds: [new EmbedBuilder().setColor(COLOR).setTitle(ACTIONS[id].label).setDescription(ACTIONS[id].pick)],
          components: pickRows(),
        });
      }

      if (id === 'total') {
        return await i.update({
          embeds: [
            new EmbedBuilder()
              .setColor(COLOR)
              .setTitle('Server Vouch Total')
              .setDescription(`**${tracker.totalVouches()}** vouches recorded across the server.`),
          ],
          components: [backRow()],
        });
      }

      if (id === 'lb') {
        return await i.update({ embeds: [leaderboardEmbed()], components: [backRow()], allowedMentions: NO_PING });
      }

      if (id === 'scan') {
        await i.deferUpdate();
        const result = await tracker.scanAll(i.client, { full: true });
        const text = !result
          ? 'A scan is already running, try again in a bit.'
          : `Scanned both channels. **${result.added}** new vouches added` +
            (result.skipped ? `, ${result.skipped} ignored (self vouches / too fast).` : '.');
        return await i.editReply({
          embeds: [new EmbedBuilder().setColor(COLOR).setTitle('Re-scan').setDescription(text)],
          components: [backRow()],
        });
      }

      if (id === 'confirm-rvouch') {
        const target = state.target;
        if (!target) return await home(i);
        const removed = tracker.removeVouchesFor(target.id);
        return await i.update({
          embeds: [new EmbedBuilder().setColor(RED).setDescription(`Removed **${plural(removed, 'vouch')}** from ${target}.`)],
          components: [backRow()],
          allowedMentions: NO_PING,
        });
      }

      if (id === 'pick') {
        const target = i.users.first();
        if (!target || !state.action) return await home(i);
        state.target = target;

        if (state.action === 'lookup') {
          return await i.update({ embeds: [infoEmbed(target)], components: [backRow()], allowedMentions: NO_PING });
        }

        if (state.action === 'rvouch') {
          return await i.update({
            embeds: [
              new EmbedBuilder()
                .setColor(YELLOW)
                .setTitle('Remove all vouches?')
                .setDescription(`This removes every vouch ${target} has.`),
            ],
            components: confirmRows(),
            allowedMentions: NO_PING,
          });
        }

        // rscam: one record, roles only come off with the last one
        await i.deferUpdate();
        const res = await scamUtil.removeOneScam(i.guild, target.id);

        let text;
        if (!res.hadRecord && !res.rolesRemoved) {
          text = `${target} has no scam records and no scam roles.`;
        } else if (res.remaining > 0) {
          text = `Removed **1** scam record from ${target}. They still have **${res.remaining}** left, so they **keep** the scam roles.`;
        } else {
          text =
            `Removed their last scam record from ${target}.` +
            (res.rolesRemoved ? ' Scammer + Not Trusted roles taken off.' : ' They had no scam roles on them.');
        }

        return await i.editReply({
          embeds: [new EmbedBuilder().setColor(RED).setDescription(text)],
          components: [backRow()],
          allowedMentions: NO_PING,
        });
      }
    } catch (err) {
      console.error('[vouch center] failed:', err);
      if (!i.deferred && !i.replied) i.reply({ content: 'That did not work, try again.', flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  });

  collector.on('end', () => {
    interaction.editReply({ components: [] }).catch(() => {});
  });
}

module.exports = { open };
