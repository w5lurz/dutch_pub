import { useEffect, useRef, useState } from 'react';
import type { FriendRequest } from '@dutch-pub/shared';

import { useSocket } from '@/providers/SocketProvider';

/** Typing must pause this long before a search goes out (not a request per character). */
export const SEARCH_DEBOUNCE_MS = 500;

type Found = { query: string; players: FriendRequest[] };

/**
 * Suggestions for the Add friend field while `active` (the field is in use): players whose name
 * contains `query`, or the first ones alphabetically when it is empty (the server's
 * `search-players`, at most 5). An empty field asks at once; typing waits `SEARCH_DEBOUNCE_MS`
 * after the last character. Answers to older searches are ignored. `settled`: the players are
 * the answer to the current text (not the previous one's, still shown while waiting).
 */
export function usePlayerSearch(query: string, active: boolean) {
    const { socket, connected } = useSocket();
    const [found, setFound] = useState<Found | null>(null);
    const wanted = query.trim();
    // The text searched last: only its answer is shown.
    const asked = useRef<string | null>(null);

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
        if (!active || !connected) return;
        const timer = setTimeout(
            () => {
                asked.current = wanted;
                socket.emit('search-players', wanted);
            },
            wanted ? SEARCH_DEBOUNCE_MS : 0,
        );
        return () => clearTimeout(timer);
    }, [socket, connected, active, wanted]);

    return { players: found?.players ?? [], settled: found !== null && found.query === wanted };
}

export default usePlayerSearch;
