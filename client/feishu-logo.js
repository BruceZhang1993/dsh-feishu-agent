/**
 * The Feishu mark, embedded as a data URI.
 *
 * The artwork is the official Feishu/Lark logo supplied by the user for this
 * plugin. It is pre-keyed to transparency at 64 px and inlined here so the
 * Client bundle carries no extra asset request: the Harness serves one script
 * per plugin, and a separate image file would be a second fetch for a 16 px
 * glyph.
 *
 * Regenerate with the same pipeline if the artwork changes: key out neutral
 * pixels (the mark is entirely saturated colour, so white card, shadow and
 * negative space all carry none), crop to the mark, pad square, resample to
 * 64 px, then base64 this file.
 *
 * @module dsh-feishu-agent/client/feishu-logo
 */

/** `data:image/png;base64,…` for the Feishu mark. */
export const FEISHU_LOGO_DATA_URI =
  'data:image/png;base64,' +
  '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';

export default FEISHU_LOGO_DATA_URI;
