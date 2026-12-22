import { useRef, type RefObject } from 'react';

import type { ViewRef } from '../cards/CardDrag';

/** The table's views the shows are placed by (`useAvatarViews`). */
export type TableViews = {
    /** The table's root view. */
    rootRef: RefObject<ViewRef | null>;
    /** Your avatar and name. */
    avatarRef: RefObject<ViewRef | null>;
    /** Every opponent's seat, by name. */
    seatRefs: RefObject<Map<string, ViewRef>>;
    /** Every seat's avatar, by name (registered through `AvatarAnchors`). */
    avatarViews: RefObject<Map<string, ViewRef>>;
    /** The win banner. */
    bannerRef: RefObject<ViewRef | null>;
};

/**
 * Where the shows over the players go (emotions, the picker, a bot's "thinking" bubble, the
 * winner's shot glass): the table, your board, the seats and the win banner register their views
 * in the returned refs, every seat's avatar through `registerAvatar` (given to `AvatarAnchors`).
 * `viewOf` finds a player's view (their avatar, falling back to their seat or your avatar; null:
 * the table itself).
 */
export function useAvatarViews(username: string | undefined) {
    const rootRef = useRef<ViewRef | null>(null);
    const avatarRef = useRef<ViewRef | null>(null);
    const seatRefs = useRef(new Map<string, ViewRef>());
    const avatarViews = useRef(new Map<string, ViewRef>());
    const bannerRef = useRef<ViewRef | null>(null);
    const registerAvatar = (name: string, view: ViewRef | null) => {
        if (view) avatarViews.current.set(name, view);
        else avatarViews.current.delete(name);
    };
    // Looked up when a face or the picker is placed (not during render).
    const viewOf = (name: string | null) =>
        name === null
            ? rootRef.current
            : (avatarViews.current.get(name) ?? (name === username ? avatarRef.current : (seatRefs.current.get(name) ?? null)));
    const views: TableViews = { rootRef, avatarRef, seatRefs, avatarViews, bannerRef };
    return { views, registerAvatar, viewOf };
}
