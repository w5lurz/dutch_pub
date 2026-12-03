import { describe, expect, it } from 'vitest';

import { EMOTES, chatPreview, stickerOf, stickerText } from './emotes';

describe('chat stickers', () => {
    it('a sticker token round-trips for every emotion', () => {
        for (const emote of EMOTES) expect(stickerOf(stickerText(emote))).toBe(emote);
    });

    it('only a whole-message token of a known emotion is a sticker', () => {
        expect(stickerOf('[sticker:dance]')).toBeNull();
        expect(stickerOf('hi [sticker:hello]')).toBeNull();
        expect(stickerOf('hello')).toBeNull();
        expect(stickerOf(' [sticker:angry] ')).toBe('angry');
    });

    it('shows a sticker as its emoji in a notification, other messages as they are', () => {
        expect(chatPreview('[sticker:thumbsUp]')).toBe('👍');
        expect(chatPreview('Szia!')).toBe('Szia!');
    });
});
