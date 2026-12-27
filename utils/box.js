const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  FileBuilder,
  MessageFlags,
  ComponentType,
} = require('discord.js');
const { COLOR } = require('./theme');
const vcTheme = require('./vcTheme');
const { tidy } = require('./ui');

// One blue embed-style box with a blue side line.
// parts: a string or array of strings, one text block each.
// rows:  button rows shown at the bottom of the box.
// file:  name of an attached file to show inside the box.
function box(parts, { rows = [], file = null, color = null } = {}) {
  const container = new ContainerBuilder().setAccentColor(color == null ? COLOR : color);
  const list = (Array.isArray(parts) ? parts : [parts]).filter(Boolean);

  // Small separators: a thin line under the title, a little gap between the other blocks.
  const spaced = list.length <= 12;

  list.forEach((part, index) => {
    if (spaced && index > 0) {
      container.addSeparatorComponents(
        new SeparatorBuilder().setDivider(index === 1).setSpacing(SeparatorSpacingSize.Small)
      );
    }
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(tidy(part).slice(0, 3800))
    );
  });

  if (file) {
    container.addFileComponents(new FileBuilder().setURL(`attachment://${file}`));
  }

  if (rows.length) {
    container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small));
    container.addActionRowComponents(...rows);
  }

  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

const vbox = (parts, options = {}) => box(parts, { ...options, color: vcTheme.color() });

// Same box, only the person who ran it sees it.
const priv = (payload) => ({ ...payload, flags: payload.flags | MessageFlags.Ephemeral });

// Swap the button row inside an existing ticket box (used by claim / unclaim).
function swapRow(message, newRow) {
  const old = message.components?.[0];
  if (!old) return null;

  // Tickets opened before this update still use the old layout.
  if (old.type !== ComponentType.Container) return { components: [newRow] };

  const container = new ContainerBuilder(old.toJSON());
  if (container.data.accent_color == null) container.setAccentColor(COLOR);
  container.components[container.components.length - 1] = newRow;
  return { flags: MessageFlags.IsComponentsV2, components: [container] };
}

module.exports = { box, vbox, priv, swapRow };
