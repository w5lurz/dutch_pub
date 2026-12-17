/** The emotions a player can show at the table (tap your own avatar or name). */
export const EMOTES = ['hello', 'angry', 'relieved', 'thumbsUp'] as const;

export type Emote = (typeof EMOTES)[number];

/** A player showed an emotion (broadcast to the room's players, not stored). */
export type EmoteSent = { username: string; emote: Emote };

export const isEmote = (value: unknown): value is Emote => typeof value === 'string' && (EMOTES as readonly string[]).includes(value);

/**
 * A sticker in a chat: one of the emotions, drawn as the sender's own avatar making that face
 * (not animated). Sent as a plain message whose whole text is this token, so the server stores
 * and filters it like any message (no links in it).
 */
export const stickerText = (emote: Emote) => `[sticker:${emote}]`;

const STICKER = /^\[sticker:([A-Za-z]+)\]$/;

/** The sticker a message is (its whole text is a sticker token), or null for a normal message. */
export function stickerOf(text: string): Emote | null {
    const match = STICKER.exec(text.trim());
    return match && isEmote(match[1]) ? match[1] : null;
}

/** An emoji standing in for each sticker where only text fits (a notification). */
export const STICKER_EMOJI: Record<Emote, string> = { hello: '👋', angry: '😠', relieved: '😌', thumbsUp: '👍' };

/** A message as plain text (a notification): a sticker becomes its emoji. */
export const chatPreview = (text: string) => {
    const sticker = stickerOf(text);
    return sticker ? STICKER_EMOJI[sticker] : text;
};
