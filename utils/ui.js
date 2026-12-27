const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SectionBuilder,
  ThumbnailBuilder,
  MessageFlags,
  ComponentType,
} = require('discord.js');
const { COLOR } = require('./theme');

// Every title gets the same gap after its emoji: "## 🎉  Title".
const TITLE_GAP = /^(#{1,3} (?:<a?:\w+:\d+>|\p{Extended_Pictographic}\uFE0F?)) +(?=\S)/gmu;
const tidy = (content) => String(content).replace(TITLE_GAP, '$1  ');

const text = (content) => new TextDisplayBuilder().setContent(tidy(content).slice(0, 3800));
const gap = (divider = false) => new SeparatorBuilder().setDivider(divider).setSpacing(SeparatorSpacingSize.Small);
const join = (part) => (Array.isArray(part) ? part.filter((l) => l !== null && l !== undefined).join('\n') : part);

function card({ color, header, thumb, blocks = [], rows = [], footer, top, ephemeral = false } = {}) {
  const container = new ContainerBuilder().setAccentColor(color == null ? COLOR : color);

  const head = join(header);
  if (head) {
    if (thumb) {
      container.addSectionComponents(
        new SectionBuilder().addTextDisplayComponents(text(head)).setThumbnailAccessory(new ThumbnailBuilder().setURL(thumb))
      );
    } else {
      container.addTextDisplayComponents(text(head));
    }
  }

  blocks
    .map(join)
    .filter(Boolean)
    .forEach((block, index) => {
      // Thin line under the title, a small gap between everything else.
      container.addSeparatorComponents(gap(index === 0 && Boolean(head)));
      container.addTextDisplayComponents(text(block));
    });

  if (footer) {
    container.addSeparatorComponents(gap(false));
    container.addTextDisplayComponents(text(`-# ${footer}`));
  }

  if (rows.length) {
    container.addSeparatorComponents(gap(false));
    container.addActionRowComponents(...rows);
  }

  return {
    flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
    components: top ? [text(top), container] : [container],
  };
}

// Turn an existing EmbedBuilder (or plain embed object) into the same card look.
// rows: button/select rows shown inside the card. top: text above the card (pings).
// Splits on blank lines but never inside a ``` code block.
function splitParagraphs(textValue) {
  const out = [];
  let current = [];
  let fenced = false;

  const push = () => {
    const joined = current.join('\n').trim();
    if (joined) out.push(joined);
    current = [];
  };

  for (const line of textValue.split('\n')) {
    if (line.trim().startsWith('```')) fenced = !fenced;
    if (!fenced && line.trim() === '' && !line.startsWith('```')) {
      push();
    } else {
      current.push(line);
    }
  }
  push();
  return out;
}

function embedCard(embed, { rows = [], top, ephemeral = false, color, files } = {}) {
  const e = embed && typeof embed.toJSON === 'function' ? embed.toJSON() : embed || {};
  const header = [];
  if (e.author?.name) header.push(`-# ${e.author.name}`);
  if (e.title) header.push(`## ${e.title}`);

  // Paragraphs become their own spaced blocks, which is what makes the card feel less cramped.
  const blocks = e.description ? splitParagraphs(String(e.description)) : [];

  if (!header.length && blocks.length && /^#{1,3} /.test(blocks[0])) header.push(blocks.shift());

  // Short side-by-side fields fold into one tidy block, long ones keep their own block.
  const fields = e.fields || [];
  let inline = [];
  const flush = () => {
    if (inline.length) blocks.push(inline.join('\n'));
    inline = [];
  };
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i];
    if (field.inline && String(field.value).length <= 120 && !String(field.value).includes('\n')) {
      inline.push(`**${field.name}**  ·  ${field.value}`);
    } else {
      flush();
      blocks.push(`**${field.name}**\n${field.value}`);
    }
  }
  flush();

  // Discord allows 40 components in a message, so very long embeds merge their tail.
  while (blocks.length > 12) {
    const last = blocks.pop();
    blocks[blocks.length - 1] += `\n\n${last}`;
  }

  const payload = card({
    color: color == null ? e.color : color,
    header: header.length ? header : blocks.shift() || ' ',
    thumb: e.thumbnail?.url,
    blocks,
    rows,
    footer: [e.footer?.text, e.timestamp ? `<t:${Math.floor(new Date(e.timestamp).getTime() / 1000)}:R>` : null].filter(Boolean).join('  ·  ') || undefined,
    top,
    ephemeral,
  });

  if (e.image?.url) {
    const { MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js');
    const container = payload.components[payload.components.length - 1];
    const gallery = new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(e.image.url));
    container.components.splice(1, 0, gallery);
  }

  if (files) payload.files = files;
  return payload;
}

// A message that was posted as a plain embed can't be edited into a card, so edits
// of old messages keep their old look and everything new gets the card.
function isCardMessage(message) {
  if (!message || !message.flags || typeof message.flags.has !== 'function') return true;
  return message.flags.has(MessageFlags.IsComponentsV2);
}

function embedPayloadFor(message, embed, { rows = [], ...options } = {}) {
  if (isCardMessage(message)) return embedCard(embed, { rows, ...options });
  const legacy = { embeds: [embed], components: rows };
  if (options.top) legacy.content = options.top;
  if (options.ephemeral) legacy.flags = MessageFlags.Ephemeral;
  return legacy;
}

// Remove the buttons and menus from a card (used when a menu times out).
function withoutRows(message) {
  const old = message?.components?.[0];
  if (!old || old.type !== ComponentType.Container) return { components: [] };

  const json = old.toJSON();
  json.components = json.components.filter((c) => c.type !== ComponentType.ActionRow);
  while (json.components.length && json.components[json.components.length - 1].type === ComponentType.Separator) {
    json.components.pop();
  }
  return { flags: MessageFlags.IsComponentsV2, components: [new ContainerBuilder(json)] };
}

// A short plain notice that works whether the message is a card or an old embed.
function noticeFor(message, content) {
  if (!isCardMessage(message)) return { content, embeds: [], components: [] };
  const { box } = require('./box');
  return box(content);
}

module.exports = { tidy, noticeFor, withoutRows, card, text, gap, embedCard, embedPayloadFor, isCardMessage };
