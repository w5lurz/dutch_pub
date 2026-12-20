import { describe, expect, it } from 'vitest';

import { AGE_NOT_CONFIRMED, containsLink, emailError, isSearchable, passwordError, usernameError } from './validation';

describe('usernameError', () => {
    it('accepts ordinary names, accents and inner spaces', () => {
        for (const name of ['Tamás', 'Julcsi', 'jo', 'Kis Pista', 'e2e_guest_1', 'a.b-c', '  Lacika  ']) {
            expect(usernameError(name)).toBeNull();
        }
    });

    it('refuses empty, too short or long, odd characters and edges', () => {
        for (const name of ['', '   ', 'a', 'x'.repeat(21), 'a,b', '[deleted]', '_x', 'x_', 'a  b', '<b>', 'a\nb', 42, null]) {
            expect(usernameError(name)).not.toBeNull();
        }
    });

    it('refuses names of built-in object properties', () => {
        for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
            expect(usernameError(name)).not.toBeNull();
        }
    });
});

describe('emailError and passwordError', () => {
    it('emails', () => {
        expect(emailError('a@b.hu')).toBeNull();
        expect(emailError('nope')).not.toBeNull();
        expect(emailError(`${'a'.repeat(250)}@b.hu`)).not.toBeNull();
    });

    it('passwords: 8 characters to 72 bytes', () => {
        expect(passwordError('12345678')).toBeNull();
        expect(passwordError('1234567')).not.toBeNull();
        expect(passwordError('é'.repeat(37))).not.toBeNull();
        expect(passwordError(undefined)).not.toBeNull();
    });
});

describe('isSearchable', () => {
    it('needs 3 characters, spaces around them not counted', () => {
        for (const text of ['jul', ' jul ', 'a b', '王小明', '😀😀😀']) expect(isSearchable(text)).toBe(true);
        // Two emoji are four UTF-16 units, but two characters.
        for (const text of ['', '   ', 'ju', ' ju ', '王明', '😀😀']) expect(isSearchable(text)).toBe(false);
    });
});

describe('containsLink', () => {
    it('finds links, web and email addresses', () => {
        for (const text of ['https://x.hu', 'http://a.b', 'www.valami', 'WWW.X', 'bit.ly/abc', 'discord.gg/xyz', 'irj: anna@gmail.com', 't.me/joe', 'vmi.hu', 'Nézd: example.com!']) {
            expect(containsLink(text)).toBe(true);
        }
    });

    it('leaves ordinary messages alone', () => {
        for (const text of ['Szia! Ráérsz?', 'Jó, de nem', '3.5 pont', 'ok.Mehet', 'Csinálok egy asztalt 🍻', 'e.g. this', 'Hello...world', 'Ott leszek 8-kor.']) {
            expect(containsLink(text)).toBe(false);
        }
    });

    it('usernames cannot be web addresses', () => {
        expect(usernameError('evil.com')).toBe('A username cannot be a web address.');
        expect(usernameError('Anna.K')).toBeNull();
    });

    it('the age answer names the age', () => {
        expect(AGE_NOT_CONFIRMED).toBe('Please confirm that you are at least 16 years old.');
    });
});
