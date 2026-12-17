import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { FriendsList } from '@dutch-pub/shared';

export type FriendsState = FriendsList & {
    /** Whether the server has sent the list since the app opened (or the user changed). */
    loaded: boolean;
    /** The friends sheet is open (it can be opened from every tab: FriendsHost). */
    sheetOpen: boolean;
    /** A friend to invite as soon as the user's new table exists (Invite without a table of your own). */
    inviteAfterCreate: string | null;
    /** The Play tab should open its "Create table" form (once). */
    createRequested: boolean;
    /** A chat was opened from the friends sheet: closing the chat opens the sheet again. */
    returnToFriends: boolean;
    /** The table whose invitation the invitation sheet asks about (InvitedSheet), or null. */
    invitePrompt: number | null;
    /** An invitation link that was opened (`/join/<roomId>?c=<code>`), sent once the user is in (InviteLinks). */
    inviteLink: InviteLink | null;
};

export type InviteLink = { roomId: number; code: string };

const initialState: FriendsState = {
    friends: [],
    incoming: [],
    outgoing: [],
    blocked: [],
    loaded: false,
    sheetOpen: false,
    inviteAfterCreate: null,
    createRequested: false,
    returnToFriends: false,
    invitePrompt: null,
    inviteLink: null,
};

/** The signed-in user's friends and requests, as the server last sent them (GameSync), and the friends sheet. */
const friendsSlice = createSlice({
    name: 'friends',
    initialState,
    reducers: {
        setFriends(state, action: PayloadAction<FriendsList>) {
            return { ...state, ...action.payload, loaded: true };
        },
        /** A friend opened the app or left it. */
        setFriendOnline(state, action: PayloadAction<{ username: string; online: boolean }>) {
            const friend = state.friends.find(other => other.username === action.payload.username);
            if (friend) friend.online = action.payload.online;
        },
        /** A chat message from `username` that the user hasn't seen yet. */
        addUnread(state, action: PayloadAction<string>) {
            const friend = state.friends.find(other => other.username === action.payload);
            if (friend) friend.unread = (friend.unread ?? 0) + 1;
        },
        /** The chat with `username` was read. */
        clearUnread(state, action: PayloadAction<string>) {
            const friend = state.friends.find(other => other.username === action.payload);
            if (friend) friend.unread = 0;
        },
        /** Logged out, or someone else logged in. */
        clearFriends(state) {
            // An opened invitation link waits for the login, so it outlives the change of user.
            return { ...initialState, inviteLink: state.inviteLink };
        },
        openFriends(state) {
            state.sheetOpen = true;
        },
        closeFriends(state) {
            state.sheetOpen = false;
        },
        /** A chat opens from the sheet: the sheet closes, and comes back with the chat's back button. */
        chatFromFriends(state) {
            state.sheetOpen = false;
            state.returnToFriends = true;
        },
        /** The chat screen closed. */
        chatClosed(state) {
            if (state.returnToFriends) state.sheetOpen = true;
            state.returnToFriends = false;
        },
        /** Invite `username` once the user has created a table: the Play tab opens its form. */
        createTableFor(state, action: PayloadAction<string>) {
            state.inviteAfterCreate = action.payload;
            state.createRequested = true;
            state.sheetOpen = false;
        },
        /** The Play tab has opened the form. */
        createRequestHandled(state) {
            state.createRequested = false;
        },
        /** Invited, or the form was closed without a table. */
        clearInviteAfterCreate(state) {
            state.inviteAfterCreate = null;
        },
        /** Ask about the invitation to table `roomId` (it came in, or its notification was tapped). */
        promptInvite(state, action: PayloadAction<number>) {
            state.invitePrompt = action.payload;
        },
        /** Answered or put off: the invitation stays on the table's card until then. */
        invitePromptClosed(state) {
            state.invitePrompt = null;
        },
        /** An invitation link was opened. */
        openInviteLink(state, action: PayloadAction<InviteLink>) {
            state.inviteLink = action.payload;
        },
        /** The server took the link (or refused it). */
        inviteLinkHandled(state) {
            state.inviteLink = null;
        },
    },
});

export const {
    setFriends,
    setFriendOnline,
    addUnread,
    clearUnread,
    clearFriends,
    openFriends,
    closeFriends,
    chatFromFriends,
    chatClosed,
    createTableFor,
    createRequestHandled,
    clearInviteAfterCreate,
    promptInvite,
    invitePromptClosed,
    openInviteLink,
    inviteLinkHandled,
} = friendsSlice.actions;
export const friendsReducer = friendsSlice.reducer;
