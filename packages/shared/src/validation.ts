// Rules for names, emails and passwords: checked by the server (signup, joining as a guest) and
// usable by the app's forms, so both say the same thing.

export const USERNAME_MIN = 2;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
/** bcrypt only looks at the first 72 bytes of a password. */
export const PASSWORD_MAX_BYTES = 72;
export const EMAIL_MAX = 254;
/**
 * Accounts are for people this old or older (they can chat with other players). 16 is the age
 * from which Hungary (and several other EU countries) lets young people agree to online services
 * themselves (GDPR article 8); the Play Store asks apps with chat between users not to target
 * children. Guests play without an account and can't chat.
 */
export const MIN_AGE = 16;
/** The signup answer when the age wasn't confirmed. */
export const AGE_NOT_CONFIRMED = `Please confirm that you are at least ${MIN_AGE} years old.`;

// Letters (any language), digits, and single spaces, "_", "." or "-" between them; starts and
// ends with a letter or digit. No commas (played games store names comma-separated) and no
// brackets ("[deleted]" stands for deleted accounts).
const USERNAME_PATTERN = /^[\p{L}\p{N}](?:[\p{L}\p{N}_.-]| (?! ))*$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The answer to a chat message with a link (or a web or email address) in it. */
export const NO_LINKS = 'Links are not allowed in the chat.';

// Web addresses: "http(s)://", "www.", or a name ending in a common domain ("bit.ly",
// "discord.gg", "x@gmail.com"). Links are how chat spam and scams spread; the chat rules forbid them.
const LINK_PATTERN = new RegExp(
    String.raw`(?:https?:\/\/|\bwww\.)|[\p{L}\p{N}-]\.(?:com|net|org|info|biz|io|co|me|app|dev|gg|ly|xyz|site|online|top|shop|store|link|click|live|tv|cc|to|eu|hu|de|at|ch|fr|uk|ua|ru|cn|nl|pl|ro|sk|cz|it|es)(?![\p{L}\p{N}])`,
    'iu',
);

/** Whether `text` contains a link or a web / email address. */
export function containsLink(text: string): boolean {
    return LINK_PATTERN.test(text);
}

/** Why `name` (already trimmed by the caller, or not) can't be a username, or null if it can. */
export function usernameError(name: unknown): string | null {
    if (typeof name !== 'string' || !name.trim()) return 'Please choose a username.';
    const trimmed = name.trim();
    if (trimmed.length < USERNAME_MIN || trimmed.length > USERNAME_MAX) {
        return `A username has ${USERNAME_MIN} to ${USERNAME_MAX} characters.`;
    }
    // Names like "constructor" or "toString" would look like built-in properties of the
    // server's lookup objects.
    if (!USERNAME_PATTERN.test(trimmed) || /[_.-]$/.test(trimmed) || trimmed in Object.prototype) {
        return 'Use letters, numbers, spaces, "_", "." or "-", starting and ending with a letter or number.';
    }
    if (containsLink(trimmed)) return 'A username cannot be a web address.';
    return null;
}

/** Characters the Add friend field needs before players are suggested (the server finds nobody for fewer). */
export const SEARCH_MIN_CHARS = 3;

/** Whether `query` is long enough to search players: whole characters (an emoji is one), spaces around it not counted. */
export function isSearchable(query: string): boolean {
    return Array.from(query.trim()).length >= SEARCH_MIN_CHARS;
}

/** Why `email` can't be used, or null. */
export function emailError(email: unknown): string | null {
    if (typeof email !== 'string' || email.length > EMAIL_MAX || !EMAIL_PATTERN.test(email.trim())) {
        return 'Please give a valid email address.';
    }
    return null;
}

/** Why `password` can't be used for a new account, or null. */
export function passwordError(password: unknown): string | null {
    if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
        return `The password needs at least ${PASSWORD_MIN} characters.`;
    }
    if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) return 'The password is too long.';
    return null;
}
