import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { DirectMessage, DirectMessagePage } from '@dutch-pub/shared';

/** The chat with one friend: its messages so far (oldest first), whether older ones exist. */
export type Thread = { messages: DirectMessage[]; more: boolean; loaded: boolean };

export type DmState = {
    /** By the friend's name. */
    threads: Record<string, Thread>;
    /** Whose chat screen is open (its new messages are read at once), or null. */
    open: string | null;
};

const initialState: DmState = { threads: {}, open: null };
const empty: Thread = { messages: [], more: false, loaded: false };

/** `messages` with `added` merged in, without doubles, oldest first. */
const merge = (messages: DirectMessage[], added: DirectMessage[]) => {
    const byId = new Map([...messages, ...added].map(message => [message.id, message]));
    return [...byId.values()].sort((a, b) => a.id - b.id);
};

/** Chats between friends, as far as this app has seen them (GameSync fills it from the server). */
const dmSlice = createSlice({
    name: 'dm',
    initialState,
    reducers: {
        /** A new message, sent or received; `me` decides whose chat it belongs to. */
        addMessage(state, action: PayloadAction<{ message: DirectMessage; me: string }>) {
            const { message, me } = action.payload;
            const other = message.from === me ? message.to : message.from;
            const thread = state.threads[other] ?? empty;
            state.threads[other] = { ...thread, messages: merge(thread.messages, [message]) };
        },
        /** A page from `dm-history`: the latest one replaces the start, an older one goes before. */
        addPage(state, action: PayloadAction<DirectMessagePage>) {
            const { with: other, messages, more, before } = action.payload;
            const thread = state.threads[other] ?? empty;
            state.threads[other] = {
                messages: merge(thread.messages, messages),
                // Only the oldest page says whether there is more before it.
                more: before === null && thread.loaded ? thread.more && more : more,
                loaded: true,
            };
        },
        setOpenChat(state, action: PayloadAction<string | null>) {
            state.open = action.payload;
        },
        /** Logged out, or someone else logged in. */
        clearChats() {
            return initialState;
        },
    },
});

export const { addMessage, addPage, setOpenChat, clearChats } = dmSlice.actions;
export const dmReducer = dmSlice.reducer;
