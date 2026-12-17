import { useEffect, useState } from 'react';
import type { TRooms } from '@dutch-pub/shared';

/** Give up on the refresh spinner if no `rooms-listed` arrives (e.g. a lost reply). */
const REFRESH_TIMEOUT_MS = 2000;

/**
 * Pull to refresh on the rooms list: asks the server again (`refresh`) and spins until a new
 * rooms list arrives, or for `REFRESH_TIMEOUT_MS` at most. Does nothing while not connected.
 */
export function useRoomsRefresh(rooms: TRooms, connected: boolean, refresh: () => void) {
    // The rooms list a refresh started from: the spinner stops as soon as a new list arrives.
    const [refreshedFrom, setRefreshedFrom] = useState<TRooms | null>(null);
    const refreshing = refreshedFrom !== null && refreshedFrom === rooms;

    useEffect(() => {
        if (!refreshing) return;
        const timer = setTimeout(() => setRefreshedFrom(null), REFRESH_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, [refreshing]);

    const onRefresh = () => {
        if (!connected) return;
        setRefreshedFrom(rooms);
        refresh();
    };

    return { refreshing, onRefresh };
}
