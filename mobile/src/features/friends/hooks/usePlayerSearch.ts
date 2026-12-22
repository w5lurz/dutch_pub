import { useEffect, useRef, useState } from 'react';
import { isSearchable, type FriendRequest } from '@dutch-pub/shared';

import { useSocket } from '@/providers/SocketProvider';

/** Typing must pause this long before a search goes out (not a request per character). */
export const SEARCH_DEBOUNCE_MS = 500;

type Found = { query: string; players: FriendRequest[]; limited?: boolean };

/**
 * Suggestions for the Add friend field while `active` (the field is in use): players whose name
 * contains `query` (the server's `search-players`, at most 5), asked `SEARCH_DEBOUNCE_MS` after
 * the last character. Under `SEARCH_MIN_CHARS` nothing is asked and nobody suggested. Answers to
 * older searches are ignored. `settled`: the players are the answer to the current text (not the
 * previous one's, still shown while waiting, nor a search the server refused as one too many).
 */
export function usePlayerSearch(query: string, active: boolean) {
    const { socket, connected } = useSocket();
    const [found, setFound] = useState<Found | null>(null);
    const wanted = query.trim();
    const searchable = isSearchable(wanted);
    // The text searched last: only its answer is shown.
    const asked = useRef<string | null>(null);
    // Too short now: the old suggestions go for good, so typing on doesn't bring them back (reset
    // while rendering, not in an effect).
    if (!searchable && found !== null) setFound(null);

    useEffect(() => {
        const onFound = (result: Found) => {
            if (result.query === asked.current) setFound(result);
        };
        socket.on('players-found', onFound);
        return () => {
            socket.off('players-found', onFound);
        };
    }, [socket]);

    useEffect(() => {
        if (!searchable) {
            // An answer still on its way is too late.
            asked.current = null;
            return;
        }
        if (!active || !connected) return;
        const timer = setTimeout(() => {
            asked.current = wanted;
            socket.emit('search-players', wanted);
        }, SEARCH_DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [socket, connected, active, wanted, searchable]);

    return { players: found?.players ?? [], settled: found !== null && found.query === wanted && !found.limited };
}
