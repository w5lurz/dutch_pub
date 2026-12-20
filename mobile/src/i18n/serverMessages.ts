import i18n from 'i18next';

import type { en } from './locales/en';

// The server (and the shared validators) answer in English. The app shows those messages in its
// own language when it knows them; an unknown one (a newer server) is shown as it came.
// Keep in sync with the backend's messages (`backend/src`, `packages/shared/src/validation.ts`).

type ServerKey = keyof (typeof en)['server'];
/** `t` without the key typing, for keys built at runtime (checked by the maps' types). */
const loose = i18n as unknown as { t: (key: string, options?: Record<string, string>) => string };

const EXACT: Record<string, ServerKey> = {
    'A room has 2 to 8 seats.': 'roomSeats',
    'More players sit at this table already.': 'roomTooSmall',
    // Older servers.
    'A room has 2, 3 or 4 seats.': 'roomSeats',
    'A room is public or private.': 'roomVisibility',
    'At least 2 players are needed to start.': 'twoPlayersNeeded',
    'Cards can only be swapped before the game starts.': 'swapBeforeStart',
    'Guests cannot choose an avatar. Log in to choose one.': 'guestAvatar',
    'Guests cannot create rooms. Log in to create one.': 'guestCreateRoom',
    'Guests cannot join private rooms.': 'guestPrivateRoom',
    'A room name cannot be a web address.': 'roomNameLink',
    'A username cannot be a web address.': 'usernameLink',
    'Links are not allowed in the chat.': 'noLinks',
    'Please confirm that you are at least 16 years old.': 'ageNotConfirmed',
    'Guests cannot chat. Log in to write messages.': 'guestChat',
    'Guests cannot have friends. Log in to add some.': 'guestFriends',
    'Guests have no account to delete.': 'guestDelete',
    'Invalid Password!': 'invalidPassword',
    'Invalid request.': 'invalidRequest',
    'It is not your turn.': 'notYourTurn',
    'No user with this username found.': 'noSuchUser',
    'Only cards of the same value can be laid together.': 'sameValue',
    'Only the room owner can do that.': 'ownerOnly',
    'Password reset is not set up on this server yet.': 'resetNotSetUp',
    'Please choose a username.': 'chooseUsername',
    'Please choose an avatar.': 'chooseAvatar',
    'Please update the app to keep playing.': 'updateApp',
    'Please give a valid email address.': 'invalidEmail',
    'Please give your username and password.': 'usernameAndPassword',
    'Registration Failed! Email is already in use!': 'emailInUse',
    'Registration Failed! Username is already in use!': 'usernameInUse',
    'Request too large.': 'requestTooLarge',
    'Settings cannot be changed after the game has started.': 'settingsLocked',
    'Slow down a little.': 'slowDown',
    'Something went wrong. Please try again later.': 'somethingWrongLater',
    'Something went wrong. Please try again.': 'somethingWrong',
    'Swap your cards first, then tap Ready.': 'swapFirst',
    'That card does not exist.': 'noSuchCard',
    'The game has not started.': 'gameNotStarted',
    'There is no request from them.': 'noRequest',
    'They are in this room already.': 'theyInRoom',
    'The game has started already.': 'gameStarted',
    'The game in this room has started already.': 'roomGameStarted',
    'The game is running; stop it instead.': 'gameRunningStop',
    'The owner cannot leave the room; delete it instead.': 'ownerCannotLeave',
    'The password is too long.': 'passwordTooLong',
    'The server is full right now. Please try again in a few minutes.': 'serverFull',
    'The two passwords are not the same.': 'passwordsDiffer',
    'This game does not exist.': 'noSuchGame',
    'This room does not exist.': 'noSuchRoom',
    'This account was suspended for breaking the chat rules.': 'suspended',
    'This room is by invitation only.': 'inviteOnly',
    'This room is full.': 'roomFull',
    'This invitation link is no longer valid.': 'linkInvalid',
    'This table has invited enough players.': 'linkEnoughInvited',
    'Invitation links are not available on this server.': 'linksUnavailable',
    'This room has enough bots.': 'enoughBots',
    'This username is already taken!': 'usernameTaken',
    'Too many attempts. Please wait a few minutes and try again.': 'tooManyAttempts',
    'Too many reports. Please try again later.': 'tooManyReports',
    'Unauthorized!': 'unauthorized',
    'Unknown avatar.': 'unknownAvatar',
    // Looks (backend/src/looks.js, controllers/looks.controller.js).
    'Guests cannot choose looks. Log in to collect them.': 'guestLooks',
    'This look is locked.': 'lookLocked',
    'Unknown look.': 'unknownLook',
    'Please choose a look.': 'chooseLook',
    'Use letters, numbers, spaces, "_", "." or "-", starting and ending with a letter or number.': 'usernameCharacters',
    'Wait a moment before the next message.': 'chatWait',
    'Wait a moment, the pile is being picked up.': 'pileBeingPickedUp',
    'First choose whom the Ace calls.': 'aceCallFirst',
    'Wrong password.': 'wrongPassword',
    'Wrong username, email or password.': 'wrongLogin',
    'You are friends already.': 'friendsAlready',
    'You are in a room already.': 'inRoomAlready',
    'You are in a running game. You can delete your account once it is over.': 'deleteInGame',
    'You are not a player in this game.': 'notAPlayer',
    'You are not in this room.': 'notInRoom',
    'You are ready already.': 'readyAlready',
    'You can only act as yourself.': 'actAsYourself',
    'You can only invite your friends.': 'friendsOnly',
    'You can only write to your friends.': 'writeFriendsOnly',
    'You cannot add this player.': 'cannotAdd',
    'You cannot add yourself.': 'addYourself',
    'You have asked them already.': 'askedAlready',
    // Comes in the phone's language when the server knows it (backend/src/friends.js), else in English.
    'You have sent many friend requests. Please try again later.': 'tooManyFriendRequests',
    'You have invited enough players.': 'enoughInvited',
    'You invited them just now.': 'invitedJustNow',
    'You cannot lay that card.': 'cannotLay',
    'Face-up cards can only join your whole hand.': 'faceUpWithHand',
    'Take one or more face-up cards of one value.': 'faceUpPickInvalid',
    'No face-up card goes with the pile now.': 'faceUpPickNone',
    'You cannot leave a running game.': 'cannotLeaveGame',
    'You have to play your other cards first.': 'otherCardsFirst',
    'You need to log in or join as a guest first.': 'logInFirst',
    'Your session has expired. Please log in again.': 'sessionExpired',
};

// "Continue with Google" (backend/src/googleAuth.js, controllers/google.controller.js): their own
// section of the translations (`google.server`).
type GoogleServerKey = keyof (typeof en)['google']['server'];
const GOOGLE: Record<string, GoogleServerKey> = {
    'Signing in with Google is not available on this server.': 'unavailable',
    'Google sign-in failed. Please try again.': 'failed',
    'The email address of this Google account is not verified.': 'emailUnverified',
    'This account signs in with Google.': 'googleAccount',
    'An account already uses this email address. Log in with its password once to connect Google to it.': 'linkRequired',
    'No account uses this Google account yet. Choose a username to create one.': 'noAccount',
    'This Google account has another email address than this account.': 'otherEmail',
    'This account is connected to another Google account.': 'otherGoogleAccount',
    'This Google account is connected to another account.': 'googleAccountTaken',
    'Confirm with the Google account you sign in with.': 'notYourGoogleAccount',
    'Guests cannot connect a Google account.': 'guestGoogle',
};

const PATTERNS: [RegExp, ServerKey, (match: RegExpMatchArray) => Record<string, string>][] = [
    [/^A message has 1 to (\d+) characters\.$/, 'chatLength', m => ({ max: m[1] })],
    [/^You can have at most (\d+) friends\.$/, 'tooManyFriends', m => ({ max: m[1] })],
    [/^A username has (\d+) to (\d+) characters\.$/, 'usernameLength', m => ({ min: m[1], max: m[2] })],
    [/^The password needs at least (\d+) characters\.$/, 'passwordLength', m => ({ min: m[1] })],
    [/^Please give the room a name \(at most (\d+) characters\)\.$/, 'roomName', m => ({ max: m[1] })],
    [/^If an account uses this email, a link to set a new password is on its way\. It works for (\d+) minutes\.$/, 'resetSent', m => ({ minutes: m[1] })],
    [/^Registration Failed! (.+)$/, 'registrationFailed', m => ({ reason: serverMessage(m[1]) })],
    // The date comes as an ISO time: shown as a local date and time.
    [
        /^This account is suspended until (\S+) for breaking the chat rules\.$/,
        'suspendedUntil',
        m => ({ date: new Date(m[1]).toLocaleString(i18n.language, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) }),
    ],
    [/^Leave the room "(.+)" first, then delete your account\.$/, 'leaveRoomFirst', m => ({ room: m[1] })],
];

/** `message` (English, from the server or a shared validator) in the app's language, when known. */
export function serverMessage(message: string): string;
export function serverMessage(message: string | null | undefined): string | null;
export function serverMessage(message: string | null | undefined): string | null {
    if (!message) return message ?? null;
    const key = EXACT[message];
    if (key) return loose.t(`server.${key}`);
    const googleKey = GOOGLE[message];
    if (googleKey) return loose.t(`google.server.${googleKey}`);
    for (const [pattern, patternKey, params] of PATTERNS) {
        const match = message.match(pattern);
        if (match) return loose.t(`server.${patternKey}`, params(match));
    }
    return message;
}
