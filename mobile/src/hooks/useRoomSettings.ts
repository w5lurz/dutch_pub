import { useMemo } from 'react';
import { normalizeRoomSettings, type RoomSettings } from '@dutch-pub/shared';

import { useAppSelector } from '@/store';
import { deriveRooms } from './useRooms';

/**
 * A room's settings as sent by the server, valid and complete (`normalizeRoomSettings`). A room from an
 * older server has no `pickUp`: that server picks up automatically, so 'auto' (not the default 'manual').
 */
export function roomSettingsOf(settings: unknown): RoomSettings {
    const normalized = normalizeRoomSettings(settings);
    const fromOlderServer = typeof settings === 'object' && settings !== null && !('pickUp' in settings);
    return fromOlderServer ? { ...normalized, pickUp: 'auto' } : normalized;
}

/**
 * The settings of room `roomId`, or of the user's current room when `roomId` is left out.
 * Returns `DEFAULT_ROOM_SETTINGS` while the room is unknown (or from a server without
 * settings), so callers never have to check.
 */
export function useRoomSettings(roomId?: number | null): RoomSettings {
    const room = useAppSelector(state => {
        if (roomId != null) return state.rooms[roomId];
        const { currentRoom } = deriveRooms(state.rooms, state.user);
        return currentRoom ?? undefined;
    });
    const settings = room?.settings;
    return useMemo(() => roomSettingsOf(settings), [settings]);
}

export default useRoomSettings;
