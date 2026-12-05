const { MessageFlags } = require('discord.js');
const {
  PermissionsBitField,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');

const config = require('../config.json');
const extraConfig = require('../extraConfig');
const { buildTranscript } = require('./transcript');
const {
  buildApplicationEmbed,
  buildDecisionRow,
  updateApplicationRefs,
} = require('./applicationManager');
const { incrementStat } = require('./staffTracker');
const staffPoints = require('./staffPoints');
const serviceReview = require('./serviceReview');
const staffStore = require('./staffStore');
const ticketSources = require('./ticketSources');
const { COLOR } = require('./theme');
const { box, priv, swapRow } = require('./box');

// Custom button emojis
const CLAIM_EMOJI = '<:Emojis_32x32_295:1545313653719433246>';
const CLOSE_EMOJI = '<:Emojis_32x32_95:1545306402715598879>';
const CLOSE_REASON_EMOJI = '<:Emojis_32x32_97:1545306211858260039>';

// "Giveaway Claim" -> "giveaway-claim"
function slugify(text, fallback = 'ticket') {
  return (
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || fallback
  );
}


/* =========================================================
   TICKET METADATA
========================================================= */

function parseTopic(topic) {
  if (!topic) return null;

  // Custom tickets are not normal category tickets.
  // Format: custom_ticket|USER_ID|DEV_ROLE_ID
  if (topic.startsWith('custom_ticket|')) {
    const [, userId, customRoleId] = topic.split('|');

    if (!userId || !customRoleId) return null;

    return {
      userId,
      categoryId: `custom_${customRoleId}`,
      customRoleId,
      isCustom: true,
    };
  }

  if (!topic.startsWith('ticket|')) return null;

  const [, userId, categoryId] = topic.split('|');

  if (!userId || !categoryId) return null;

  return {
    userId,
    categoryId,
    isCustom: false,
  };
}


function countOpenTicketsForUser(guild, userId) {
  return guild.channels.cache.filter((channel) => {
    const meta = parseTopic(channel.topic);

    return meta && meta.userId === userId;
  }).size;
}

// Max open tickets per user, counted across every ticket type
// (normal, service, application and custom).
const MAX_OPEN_TICKETS = config.maxOpenTicketsPerUser || 2;

// Returns a reply string if the user is at the limit, otherwise null.
function getTicketLimitMessage(guild, userId) {
  const open = countOpenTicketsForUser(guild, userId);
  if (open < MAX_OPEN_TICKETS) return null;

  return `you already have ${open} open tickets. close one before opening another.`;
}


/* =========================================================
   TICKET BUTTONS
========================================================= */

function buildTicketControlRow(claimed = false, claimerId = null) {
  // When claimed, the claim button turns into an Unclaim button.
  // The claimer's ID is stored in the customId so we know who claimed it.
  const claimButton = claimed
    ? new ButtonBuilder()
        .setCustomId(`ticket_unclaim:${claimerId || '0'}`)
        .setLabel('Unclaim')
        .setEmoji(CLAIM_EMOJI)
        .setStyle(ButtonStyle.Secondary)
    : new ButtonBuilder()
        .setCustomId('ticket_claim')
        .setLabel('Claim')
        .setEmoji(CLAIM_EMOJI)
        .setStyle(ButtonStyle.Secondary);

  return new ActionRowBuilder().addComponents(
    claimButton,

    new ButtonBuilder()
      .setCustomId('ticket_close')
      .setLabel('Close')
      .setEmoji(CLOSE_EMOJI)
      .setStyle(ButtonStyle.Danger),

    new ButtonBuilder()
      .setCustomId('ticket_close_reason')
      .setLabel('Close with Reason')
      .setEmoji(CLOSE_REASON_EMOJI)
      .setStyle(ButtonStyle.Secondary)
  );
}


/* =========================================================
   ROLE HELPERS
========================================================= */

function getTicketRoleIds() {
  return (config.ticketRoleIds || []).filter(
    (id) =>
      id &&
      typeof id === 'string' &&
      !id.startsWith('PUT_')
  );
}


function getApplicationTicketRoleIds() {
  return (config.applicationTicketRoleIds || []).filter(
    (id) =>
      id &&
      typeof id === 'string' &&
      !id.startsWith('PUT_')
  );
}


function getServiceTicketRoleIds() {
  const ids = (config.serviceTicketRoleIds || []).filter(
    (id) =>
      id &&
      typeof id === 'string' &&
      !id.startsWith('PUT_')
  );

  return ids.length
    ? ids
    : getTicketRoleIds();
}


/* =========================================================
   CATEGORY HELPERS
========================================================= */

function isApplicationTicket(categoryId) {
  return (config.applications || []).some(
    (application) =>
      application.id === categoryId
  );
}


function isServiceTicket(categoryId) {
  return (config.serviceCategories || []).some(
    (category) =>
      category.id === categoryId
  );
}


function findCategory(categoryId) {
  return (
    (config.categories || []).find(
      (category) =>
        category.id === categoryId
    )

    ||

    (config.serviceCategories || []).find(
      (category) =>
        category.id === categoryId
    )

    ||

    (config.hiddenCategories || []).find(
      (category) =>
        category.id === categoryId
    )
  );
}


function getRoleIdsForTicket(categoryId) {
  const category = findCategory(categoryId);

  const categoryRoleIds = (
    category?.roleIds || []
  ).filter(
    (id) =>
      id &&
      typeof id === 'string' &&
      !id.startsWith('PUT_')
  );

  /*
    Service categories can have their own roles.
    Example:
    building_service -> builder role
    digging_service -> digging role
    regears_service -> regear role
  */

  if (categoryRoleIds.length) {
    return categoryRoleIds;
  }


  if (isApplicationTicket(categoryId)) {
    return getApplicationTicketRoleIds();
  }


  if (isServiceTicket(categoryId)) {
    return getServiceTicketRoleIds();
  }


  return getTicketRoleIds();
}


// Staff roles for a parsed ticket topic (custom, application, service or normal).
function getStaffRoleIds(meta) {
  if (meta.isCustom && meta.customRoleId) {
    return [meta.customRoleId];
  }

  if (meta.categoryId.startsWith('application_')) {
    return getApplicationTicketRoleIds();
  }

  return getRoleIdsForTicket(meta.categoryId);
}


/* =========================================================
   CREATE NORMAL / SERVICE TICKET
========================================================= */

async function createTicket(
  interaction,
  categoryId,
  answers = [],
  staffRoleOverride = null,
  guildOverride = null,
  options = {}
) {
  // guildOverride lets this be called from a DM interaction
  // (e.g. the "Open Ticket" button on a denied application),
  // where interaction.guild is always null.
  const guild = guildOverride || interaction.guild;
  const { user } = interaction;

  if (!guild) {
    return interaction.reply({
      content: 'Tickets can only be created inside the server.',
      flags: MessageFlags.Ephemeral,
    });
  }


  const category = findCategory(categoryId);

  if (!category) {
    return interaction.reply({
      content: 'Unknown ticket category.',
      flags: MessageFlags.Ephemeral,
    });
  }


  const limitMessage = getTicketLimitMessage(guild, user.id);

  if (limitMessage) {
    return interaction.reply({
      content: limitMessage,
      flags: MessageFlags.Ephemeral,
    });
  }


  await interaction.deferReply({
    flags: MessageFlags.Ephemeral,
  });


  const permissionOverwrites = [
    {
      id: guild.roles.everyone.id,

      deny: [
        PermissionsBitField.Flags.ViewChannel,
      ],
    },

    {
      id: user.id,

      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
        PermissionsBitField.Flags.AttachFiles,
        PermissionsBitField.Flags.EmbedLinks,
      ],
    },
  ];


  /*
    Give the bot explicit access.

    Use client.user.id instead of guild.members.me.id
    because guild.members.me can occasionally be null/not
    cached when the bot is starting.
  */

  if (interaction.client.user) {
    permissionOverwrites.push({
      id: interaction.client.user.id,

      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.AttachFiles,
        PermissionsBitField.Flags.EmbedLinks,
      ],
    });
  }


  const configuredStaffRoleIds =
    getRoleIdsForTicket(categoryId);

  // Custom ticket panels can supply one specific role.
  // Normal ticket panels do not pass this value, so their
  // existing configured roles remain completely unchanged.
  const staffRoleIds =
    staffRoleOverride
      ? [staffRoleOverride]
      : configuredStaffRoleIds;


  for (const roleId of staffRoleIds) {
    permissionOverwrites.push({
      id: roleId,

      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.AttachFiles,
        PermissionsBitField.Flags.EmbedLinks,
      ],
    });
  }


  const safeName =
    user.username
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 20)
    ||
    'user';


  const channelOptions = {
    name: `${slugify(category.label)}-${safeName}`.slice(0, 100),

    type: ChannelType.GuildText,

    topic:
      `ticket|${user.id}|${categoryId}`,

    permissionOverwrites,
  };


  /*
    SERVICE TICKETS

    building_service
    digging_service
    regears_service

    all go into:
    config.serviceTicketCategoryId
  */

  const requestedParentId =
    (config.ticketCategoryParents &&
      config.ticketCategoryParents[categoryId]) ||
    (isServiceTicket(categoryId)
      ? config.serviceTicketCategoryId
      : config.ticketCategoryId);

  // Do not blindly pass a stale/non-category channel ID as parent.
  // If it is invalid, Discord can reject channel creation completely.
  if (requestedParentId && typeof requestedParentId === 'string' && !requestedParentId.startsWith('PUT_')) {
    const parent = await guild.channels.fetch(requestedParentId).catch(() => null);
    if (parent && parent.type === ChannelType.GuildCategory) {
      channelOptions.parent = requestedParentId;
    } else {
      console.warn(`[TICKET] Configured parent ${requestedParentId} is not a valid category; creating at server root.`);
    }
  }


  try {
    const channel =
      await guild.channels.create(
        channelOptions
      );


    // Some categories (spawner buy / sell) give extra roles access to the ticket
    // but only ping the roles listed in pingRoleIds. Everything else pings the staff roles.
    const pingRoleIds = category.pingRoleIds?.length ? category.pingRoleIds : staffRoleIds;
    const mentions = pingRoleIds.map((roleId) => `<@&${roleId}>`).join(' ');

    // Pings go in a plain message so role mentions display properly.
    await channel.send({ content: `${user} ${mentions}`.trim() });

    const welcomeParts = [
      `## ${category.label.toLowerCase()}\nhi ${user}, thanks for reaching out.\ngive us as much detail as you can and a staff member will be with you shortly.`,
    ];

    const answerLines = answers.map(
      (answer) =>
        `**${String(answer.question).slice(0, 256)}**\n${String(answer.answer || 'No answer').slice(0, 500)}`
    );

    if (answerLines.length) welcomeParts.push(answerLines.join('\n\n'));

    if (categoryId === 'giveaway_claim') {
      const gc = options && options.giveawayClaim;

      if (gc) {
        const link = `https://discord.com/channels/${gc.guildId}/${gc.channelId}/${gc.messageId}`;
        welcomeParts.push(
          `**✅  Claimed with the Claim Prize button**\nThe bot confirmed ${user} won **${gc.prize}**. [View giveaway](${link})`
        );
      } else {
        welcomeParts.push(
          '**⚠️  Check if they won**\nThis was opened from the ticket panel not claim prize button make sure they won'
        );
      }
    }

    if (isServiceTicket(categoryId)) {
      welcomeParts.push(`-# ${config.servicePanel?.footer || 'Voids Services'}`);
    }

    await channel.send({
      ...box(welcomeParts, { rows: [buildTicketControlRow()] }),
      allowedMentions: { parse: [] },
    });

    // Service tickets: payment instructions in normal text right after the embed.
    if (isServiceTicket(categoryId) && config.servicePayText) {
      await channel.send({ content: String(config.servicePayText).slice(0, 2000) }).catch(() => {});
    }

    if (categoryId === 'giveaway_claim' && options && options.giveawayClaim) {
      const gc = options.giveawayClaim;
      ticketSources.recordSource(channel.id, {
        source: 'claim_button',
        userId: user.id,
        hostId: gc.hostId || null,
        giveawayMessageId: gc.messageId,
      });
      await ticketSources.sendPaymentMessage(channel, user.id, gc.hostId);
    }


    await interaction.editReply(box(`✅ Your ticket is ready: ${channel}`));


    return channel;
  }


  catch (err) {
    console.error(
      'Failed to create ticket:',
      err
    );


    await interaction
      .editReply({
        content:
          'Something went wrong creating your ticket. ' +
          'Please contact staff.',
      })
      .catch(() => {});


    return null;
  }
}


/* =========================================================
   OPEN A TICKET CHANNEL WITH AN APPLICANT

   Applications are posted ONLY to the review channel when
   submitted (see submitApplication below). This function is
   only called on-demand, when a staff member presses the
   "Open Ticket" button on that review post — it creates the
   actual per-applicant channel so staff can talk to them
   directly.
========================================================= */

async function createApplicationTicketChannel(
  guild,
  member,
  appId,
  appConfig,
  answers
) {
  try {
    if (!guild) {
      throw new Error(
        'Missing guild when creating application ticket.'
      );
    }


    if (!member) {
      throw new Error(
        'Missing member when creating application ticket.'
      );
    }


    if (!member.user) {
      throw new Error(
        'Missing member user when creating application ticket.'
      );
    }


    if (!appConfig) {
      throw new Error(
        'Missing application configuration.'
      );
    }


    const user =
      member.user;


    /*
      Applications are staff-only tickets.

      The applicant can see the channel so they can
      see that their application exists.

      Application staff roles can access it too.
    */

    const permissionOverwrites = [
      {
        id:
          guild.roles.everyone.id,

        deny: [
          PermissionsBitField.Flags.ViewChannel,
        ],
      },

      {
        id:
          user.id,

        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
          PermissionsBitField.Flags.AttachFiles,
          PermissionsBitField.Flags.EmbedLinks,
        ],
      },
    ];


    /*
      Explicit bot permissions.

      This fixes the problem where the channel could
      be created but the bot failed when trying to
      send the application embed.
    */

    const botId =
      guild.members.me?.id ||
      guild.client.user?.id;


    if (!botId) {
      throw new Error(
        'Could not determine bot user ID.'
      );
    }


    permissionOverwrites.push({
      id: botId,

      allow: [
        PermissionsBitField.Flags.ViewChannel,
        PermissionsBitField.Flags.SendMessages,
        PermissionsBitField.Flags.ReadMessageHistory,
        PermissionsBitField.Flags.ManageChannels,
        PermissionsBitField.Flags.ManageMessages,
        PermissionsBitField.Flags.AttachFiles,
        PermissionsBitField.Flags.EmbedLinks,
      ],
    });


    const applicationRoleIds =
      getApplicationTicketRoleIds();


    /*
      Add configured application staff roles.
    */

    for (
      const roleId
      of applicationRoleIds
    ) {
      permissionOverwrites.push({
        id: roleId,

        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
          PermissionsBitField.Flags.ManageMessages,
          PermissionsBitField.Flags.AttachFiles,
          PermissionsBitField.Flags.EmbedLinks,
        ],
      });
    }


    /*
      Also allow the general support/admin roles.

      This prevents your application channel from
      being inaccessible if applicationTicketRoleIds
      was changed or the application staff role does
      not have the required channel access.
    */

    const extraRoleIds = [
      ...(config.supportRoleIds || []),
      ...(config.adminRoleIds || []),
    ].filter(
      (roleId) =>
        roleId &&
        typeof roleId === 'string' &&
        !roleId.startsWith('PUT_') &&
        !applicationRoleIds.includes(roleId)
    );


    for (
      const roleId
      of extraRoleIds
    ) {
      permissionOverwrites.push({
        id: roleId,

        allow: [
          PermissionsBitField.Flags.ViewChannel,
          PermissionsBitField.Flags.SendMessages,
          PermissionsBitField.Flags.ReadMessageHistory,
          PermissionsBitField.Flags.ManageMessages,
        ],
      });
    }


    const safeName =
      user.username
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 20)
      ||
      'user';


    const channelOptions = {
      name:
        `${slugify(appConfig.label, 'application')}-${safeName}`.slice(0, 100),

      type:
        ChannelType.GuildText,

      topic:
        `ticket|${user.id}|application_${appId}`,

      permissionOverwrites,
    };


    /*
      APPLICATION CATEGORY PRIORITY

      1. reviewChannelId if it is actually a category
      2. applicationTicketCategoryId
      3. ticketCategoryId

      Your config currently has:
      applicationTicketCategoryId:
      1533068861174452255

      so the application will go there.
    */

    // Only use a parent ID if it actually points to a Discord category.
    // A deleted channel, text channel ID, or stale config ID causes
    // guild.channels.create() to fail and was the reason the DM flow could
    // end with "I couldn't open a ticket". If the configured application
    // parent is invalid, fall back to the normal ticket category when valid;
    // otherwise create the application at the server root instead of failing.
    const candidateParentIds = [
      config.applicationTicketCategoryId,
      config.ticketCategoryId,
    ].filter((id, index, arr) =>
      id &&
      typeof id === 'string' &&
      !id.startsWith('PUT_') &&
      arr.indexOf(id) === index
    );

    for (const candidateId of candidateParentIds) {
      const candidate = await guild.channels.fetch(candidateId).catch(() => null);
      if (candidate && candidate.type === ChannelType.GuildCategory) {
        channelOptions.parent = candidateId;
        break;
      }
    }


    console.log(
      '[APPLICATION] Creating application ticket:',
      {
        userId: user.id,
        appId,
        parentId:
          channelOptions.parent ||
          'none',
        roles:
          applicationRoleIds,
      }
    );


    const channel =
      await guild.channels.create(
        channelOptions
      );


    /*
      Keep this simple — a normal-looking ticket, not a
      second copy of the full application review UI (that
      already lives on the review post). Just enough context
      for staff to know who they're talking to, plus the
      normal Claim / Close / Close with Reason controls.
    */

    const mentions = applicationRoleIds.map((roleId) => `<@&${roleId}>`).join(' ');

    await channel.send({ content: `${user} ${mentions}`.trim() });

    await channel.send({
      ...box(
        `## application ticket\nhi ${user}, a staff member opened this ticket to talk about your **${appConfig.label}** application.`,
        { rows: [buildTicketControlRow()] }
      ),
      allowedMentions: { parse: [] },
    });


    console.log(
      `[APPLICATION] Successfully created application ticket ${channel.id}`
    );


    // Only the channel ID is stored — no message ID, since this
    // channel no longer carries a decision-row copy that would
    // need to be kept in sync with the review post.
    updateApplicationRefs(
      user.id,
      appId,
      {
        ticketChannelId: channel.id,
        guildId: guild.id,
      }
    );


    return channel;
  }


  catch (err) {
    console.error(
      '[APPLICATION] Failed to create application ticket channel:',
      err
    );

    return null;
  }
}


/* =========================================================
   SUBMIT APPLICATION — post to the review channel only

   No per-applicant channel is created here. This just posts
   the application embed (with join/account stats baked in via
   buildApplicationEmbed) to config.applicationLogChannelId with
   the 5-button decision row. A ticket channel with the applicant
   is only created later, on demand, via createApplicationTicketChannel
   above, when staff press "Open Ticket".
========================================================= */

async function submitApplication(
  guild,
  member,
  appId,
  appConfig,
  answers
) {
  try {
    if (!guild) {
      throw new Error('Missing guild when submitting application.');
    }

    if (!member || !member.user) {
      throw new Error('Missing member when submitting application.');
    }

    if (!appConfig) {
      throw new Error('Missing application configuration.');
    }

    if (
      !config.applicationLogChannelId ||
      String(config.applicationLogChannelId).startsWith('PUT_')
    ) {
      throw new Error('applicationLogChannelId is not configured.');
    }

    const reviewChannel = await guild.channels
      .fetch(config.applicationLogChannelId)
      .catch(() => null);

    if (!reviewChannel || !reviewChannel.isTextBased?.()) {
      throw new Error('Could not find the applications review channel.');
    }

    const embed = buildApplicationEmbed(member, appConfig, answers);
    const decisionRow = buildDecisionRow(member.user.id, appId);

    const applicationRoleIds = getApplicationTicketRoleIds();
    const mentions = applicationRoleIds
      .map((roleId) => `<@&${roleId}>`)
      .join(' ');

    const message = await reviewChannel.send({
      content: mentions || undefined,
      embeds: [embed],
      components: [decisionRow],
    });

    updateApplicationRefs(member.user.id, appId, {
      guildId: guild.id,
      logChannelId: reviewChannel.id,
      logMessageId: message.id,
      // Kept so "Open Ticket" can build the ticket channel
      // later without the applicant having to re-answer.
      answers,
    });

    console.log(
      `[APPLICATION] Posted ${appId} application from ${member.user.id} to the review channel.`
    );

    return message;
  } catch (err) {
    console.error('[APPLICATION] Failed to submit application:', err);
    return null;
  }
}


/* =========================================================
   CLAIM TICKET
========================================================= */

async function claimTicket(
  interaction
) {
  const meta = parseTopic(interaction.channel.topic);

  if (!meta) {
    return interaction.reply({
      content: 'This does not look like a ticket channel.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const member = interaction.member;

  const roleIds = getStaffRoleIds(meta);

  const isTicketStaff = roleIds.some((roleId) =>
    member.roles.cache.has(roleId)
  );

  if (
    !isTicketStaff &&
    !member.permissions.has(PermissionsBitField.Flags.ManageChannels)
  ) {
    return interaction.reply({
      content: 'Only ticket staff can claim tickets.',
      flags: MessageFlags.Ephemeral,
    });
  }

  // Prevent claiming an already claimed ticket.
  const hasUnclaimButton = (list) =>
    (list || []).some(
      (component) =>
        component.customId?.startsWith('ticket_unclaim') ||
        hasUnclaimButton(component.components)
    );

  const alreadyClaimed = hasUnclaimButton(interaction.message.components);

  if (alreadyClaimed) {
    return interaction.reply({
      content: 'This ticket has already been claimed.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply();

  /*
   * Hide the ticket from the other staff roles.
   * The ticket owner and the staff member who claimed it
   * keep access. Discord administrators can still see it
   * because Administrator bypasses channel permission denies.
   */
  for (const roleId of roleIds) {
    const role = await interaction.guild.roles.fetch(roleId).catch(() => null);

    if (!role) {
      console.warn(`[TICKET] Could not fetch staff role ${roleId} while claiming.`);
      continue;
    }

    await interaction.channel.permissionOverwrites.edit(role, {
      ViewChannel: false,
      SendMessages: false,
      ReadMessageHistory: false,
    }).catch((err) => {
      console.error(`[TICKET] Failed to hide ticket from role ${roleId}:`, err);
    });
  }

  // Explicitly restore access for the ticket owner and claimer.
  await interaction.channel.permissionOverwrites.edit(meta.userId, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    AttachFiles: true,
    EmbedLinks: true,
  }).catch(() => {});

  await interaction.channel.permissionOverwrites.edit(interaction.user.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
    AttachFiles: true,
    EmbedLinks: true,
    ManageMessages: true,
  }).catch(() => {});

  await interaction.editReply(
    box(`claimed by ${interaction.user}. other staff can't see this ticket until it's unclaimed.`)
  );

  const claimedEdit = swapRow(interaction.message, buildTicketControlRow(true, interaction.user.id));
  if (claimedEdit) await interaction.message.edit(claimedEdit).catch(() => {});

  staffPoints.record(interaction.member, 'claim', { channelId: interaction.channelId });
  staffStore.recordTicket(interaction.user.id, 'claim', { channelId: interaction.channelId, ownerId: meta.userId });

  incrementStat(
    interaction.guild,
    interaction.user.id,
    'ticketsHandled'
  ).catch((err) => {
    console.error('Failed to update staff tracker for ticket claim:', err);
  });
}


/* =========================================================
   UNCLAIM TICKET
========================================================= */

async function unclaimTicket(
  interaction
) {
  const meta = parseTopic(interaction.channel.topic);

  if (!meta) {
    return interaction.reply({
      content: 'This does not look like a ticket channel.',
      flags: MessageFlags.Ephemeral,
    });
  }

  // customId looks like: ticket_unclaim:CLAIMER_ID
  const claimerId = interaction.customId.split(':')[1];

  const canManage = interaction.member.permissions.has(
    PermissionsBitField.Flags.ManageChannels
  );

  if (interaction.user.id !== claimerId && !canManage) {
    return interaction.reply({
      content: 'Only the staff member who claimed this ticket can unclaim it.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const roleIds = getStaffRoleIds(meta);

  await interaction.deferReply();

  // Give the staff roles their access back.
  for (const roleId of roleIds) {
    const role = await interaction.guild.roles.fetch(roleId).catch(() => null);

    if (!role) {
      console.warn(`[TICKET] Could not fetch staff role ${roleId} while unclaiming.`);
      continue;
    }

    await interaction.channel.permissionOverwrites.edit(role, {
      ViewChannel: true,
      SendMessages: true,
      ReadMessageHistory: true,
      ManageMessages: true,
      AttachFiles: true,
      EmbedLinks: true,
    }).catch((err) => {
      console.error(`[TICKET] Failed to restore ticket access for role ${roleId}:`, err);
    });
  }

  // Remove the claimer's personal overwrite (their role covers them again).
  if (claimerId && claimerId !== meta.userId) {
    const claimerMember = await interaction.guild.members
      .fetch(claimerId)
      .catch(() => null);

    const hasStaffRole =
      claimerMember &&
      roleIds.some((roleId) => claimerMember.roles.cache.has(roleId));

    if (hasStaffRole) {
      await interaction.channel.permissionOverwrites
        .delete(claimerId)
        .catch(() => {});
    }
  }

  await interaction.editReply(box(`${interaction.user} unclaimed this ticket. staff can see it again.`));

  const unclaimedEdit = swapRow(interaction.message, buildTicketControlRow(false));
  if (unclaimedEdit) await interaction.message.edit(unclaimedEdit).catch(() => {});
}


/* =========================================================
   CLOSE TICKET

   - The ticket owner closing their own ticket: it just closes.
   - /close mode:Force: staff close it right away, no question.
   - Anyone else (staff): the bot asks the owner "has it been solved /
     helped?" with Close and Deny buttons.
   - Deny: the staff member can ask again after 20 seconds.
   - If it closes, the staff member who ASKED gets the points, not the
     owner who pressed Close.
========================================================= */

const CLOSE_YES_EMOJI = '<:Emojis_32x32_21:1545312105354362940>';
const CLOSE_NO_EMOJI = '<:Emojis_32x32_13:1545307137662517248>';
const ASK_AGAIN_MS = ((extraConfig.ticketClose || {}).askAgainSeconds || 20) * 1000;
const REQUEST_EXPIRES_MS = 10 * 60 * 1000; // an unanswered request can be re-sent after this

const pendingClose = new Map(); // channelId -> { requesterId, reason, at }
const deniedClose = new Map(); // channelId -> when the owner said no

const ephemeral = (interaction, content) =>
  interaction.reply({ content, flags: MessageFlags.Ephemeral });

async function closeTicket(interaction, reason, { force = false } = {}) {
  const meta = parseTopic(interaction.channel.topic);

  if (!meta) {
    return ephemeral(interaction, 'This does not look like a ticket channel.');
  }

  const member = interaction.member;

  const roleIds = getStaffRoleIds(meta);

  const isTicketStaff = roleIds.some((roleId) =>
    member.roles.cache.has(roleId)
  );

  const isOwner = member.id === meta.userId;

  if (
    !isTicketStaff &&
    !isOwner &&
    !member.permissions.has(PermissionsBitField.Flags.ManageChannels)
  ) {
    return ephemeral(interaction, 'You do not have permission to close this ticket.');
  }

  // The owner closing their own ticket: nothing to ask, just close it.
  if (isOwner) {
    return performClose(interaction, reason, member, member.id, null);
  }

  // Force close (/close mode:Force): staff close it right now, no question asked.
  if (force) {
    return performClose(interaction, reason, member, member.id, null, true);
  }

  // Staff: ask the owner first. If the owner left the server there is nobody to ask.
  const owner = await interaction.guild.members.fetch(meta.userId).catch(() => null);

  if (!owner) {
    return performClose(interaction, reason, member, member.id, null);
  }

  const channelId = interaction.channelId;
  const now = Date.now();

  const wait = ASK_AGAIN_MS - (now - (deniedClose.get(channelId) || 0));
  if (wait > 0) {
    return ephemeral(
      interaction,
      `${owner} said no. You can ask again in ${Math.ceil(wait / 1000)}s.`
    );
  }

  const pending = pendingClose.get(channelId);
  if (pending && now - pending.at < REQUEST_EXPIRES_MS) {
    return ephemeral(interaction, `Already waiting for ${owner} to answer.`);
  }

  pendingClose.set(channelId, {
    requesterId: member.id,
    reason: reason || null,
    at: now,
  });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`closereq_yes:${member.id}`)
      .setLabel('Close')
      .setEmoji(CLOSE_YES_EMOJI)
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId(`closereq_no:${member.id}`)
      .setLabel('Deny')
      .setEmoji(CLOSE_NO_EMOJI)
      .setStyle(ButtonStyle.Danger)
  );

  const payload = {
    ...box(
      [
        `${owner}, ${interaction.user} has requested to close this ticket.` +
          (reason ? `\n**reason:** ${reason}` : ''),
        '**Has the issue/ticket been solved/helped?**',
      ],
      { rows: [row] }
    ),
    allowedMentions: { parse: [] },
  };

  await interaction.channel
    .send({ content: `${owner}`, allowedMentions: { users: [owner.id] } })
    .catch(() => {});

  if (interaction.deferred || interaction.replied) {
    await interaction.channel.send(payload);
    await interaction.editReply(box('Close request sent.')).catch(() => {});
  } else {
    await interaction.reply(payload);
  }
}

// The owner pressed Close or Deny on a close request.
async function answerCloseRequest(interaction) {
  const [action, requesterId] = interaction.customId.split(':');
  const meta = parseTopic(interaction.channel.topic);

  if (!meta) {
    return ephemeral(interaction, 'This does not look like a ticket channel.');
  }

  if (interaction.user.id !== meta.userId) {
    return ephemeral(interaction, `Only <@${meta.userId}> can answer this.`);
  }

  const channelId = interaction.channelId;
  const pending = pendingClose.get(channelId);
  pendingClose.delete(channelId);

  if (action === 'closereq_no') {
    deniedClose.set(channelId, Date.now());

    return interaction.update(
      box(
        `<@${requesterId}>, ${interaction.user} said no, so this ticket stays open.\n` +
          `-# You can ask again in ${Math.round(ASK_AGAIN_MS / 1000)}s.`
      )
    );
  }

  // Close: the person who ASKED is the closer (they get the points).
  const requester = await interaction.guild.members.fetch(requesterId).catch(() => null);

  return performClose(
    interaction,
    pending ? pending.reason : null,
    requester,
    requesterId,
    interaction.user
  );
}

async function performClose(interaction, reason, closerMember, closerId, approvedBy, forced = false) {
  const meta = parseTopic(interaction.channel.topic);

  const closingBox = box(
    `closed by <@${closerId}>` +
      (approvedBy ? ` (approved by ${approvedBy})` : '') +
      (forced ? ' (force closed)' : '') +
      '.' +
      (reason ? `\n**reason:** ${reason}` : '') +
      '\n\nsaving transcript, this channel will be deleted shortly.'
  );

  if (interaction.deferred || interaction.replied) {
    await interaction.editReply(closingBox);
  } else if (interaction.isMessageComponent() && interaction.customId.startsWith('closereq_')) {
    await interaction.update(closingBox);
  } else {
    await interaction.reply(closingBox);
  }

  pendingClose.delete(interaction.channelId);
  deniedClose.delete(interaction.channelId);

  staffPoints.record(closerMember, 'close', { channelId: interaction.channelId });
  staffStore.recordTicket(closerId, 'close', {
    channelId: interaction.channelId,
    ownerId: meta?.userId,
    openedAt: interaction.channel?.createdTimestamp,
  });

  incrementStat(
    interaction.guild,
    closerId,
    'ticketsClosed'
  ).catch((err) => {
    console.error('Failed to update staff tracker for ticket close:', err);
  });

  if (meta.categoryId === 'partner') {
    incrementStat(interaction.guild, closerId, 'partnersCompleted').catch(() => {});
  } else if (meta.categoryId === 'giveaway_sponsor') {
    incrementStat(interaction.guild, closerId, 'giveawaysSponsored').catch(() => {});
  }

  try {
    const attachment = await buildTranscript(interaction.channel);
    const logChannelId = config.transcriptLogChannelId;

    if (logChannelId && !logChannelId.startsWith('PUT_')) {
      const logChannel = await interaction.guild.channels
        .fetch(logChannelId)
        .catch(() => null);

      if (logChannel && logChannel.isTextBased()) {
        const lines = [
          '## ticket closed',
          `**channel:** #${interaction.channel.name}\n` +
            `**opened by:** <@${meta.userId}>\n` +
            `**closed by:** <@${closerId}>\n` +
            `**category:** ${meta.categoryId}` +
            (reason ? `\n**reason:** ${reason.slice(0, 500)}` : ''),
          `-# <t:${Math.floor(Date.now() / 1000)}:f>`,
        ];

        await logChannel.send({
          ...box(lines, { file: attachment.name }),
          files: [attachment],
          allowedMentions: { parse: [] },
        });
      }
    }

    const opener = await interaction.guild.members
      .fetch(meta.userId)
      .catch(() => null);

    if (opener) {
      const dmAttachment = await buildTranscript(interaction.channel);
      await opener.send({
        ...box('Here is a transcript of your closed ticket.', { file: dmAttachment.name }),
        files: [dmAttachment],
        allowedMentions: { parse: [] },
      }).catch(() => {});

      // Service tickets: ask if the job was done, then trigger review flow
      if (isServiceTicket(meta.categoryId)) {
        await serviceReview.sendReviewRequest(
          interaction.client,
          opener.user,
          interaction.channel.name
        ).catch(() => {});
      }
    }
  } catch (err) {
    console.error('Failed to build/send transcript:', err);
  }

  setTimeout(() => {
    interaction.channel.delete().catch(() => {});
  }, (config.closeCountdownSeconds || 5) * 1000);
}


/* =========================================================
   EXPORTS
========================================================= */

module.exports = {
  createTicket,
  createApplicationTicketChannel,
  submitApplication,
  claimTicket,
  unclaimTicket,
  closeTicket,
  answerCloseRequest,
  parseTopic,
  getStaffRoleIds,
  getTicketLimitMessage,
  buildTicketControlRow,
  findCategory,
  isServiceTicket,
};
