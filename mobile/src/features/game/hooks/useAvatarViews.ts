import { useRef, type RefObject } from 'react';

import type { ViewRef } from '../cards/CardDrag';

type TableViews = {
    rootRef: RefObject<ViewRef | null>;
    avatarRef: RefObject<ViewRef | null>;
    seatRefs: RefObject<Map<string, ViewRef>>;
};

/**
 * Where the shows over the players' avatars go (emotions, the picker, a bot's "thinking" bubble):
 * every seat's avatar registers its view (`registerAvatar`, given to `AvatarAnchors`); `viewOf`
 * finds a player's view (falling back to their seat, or your avatar; null: the table itself).
 */
export function useAvatarViews(username: string | undefined, { rootRef, avatarRef, seatRefs }: TableViews) {
    const avatarViews = useRef(new Map<string, ViewRef>());
    const registerAvatar = (name: string, view: ViewRef | null) => {
        if (view) avatarViews.current.set(name, view);
        else avatarViews.current.delete(name);
    };
    // Looked up when a face or the picker is placed (not during render).
    const viewOf = (name: string | null) =>
        name === null
            ? rootRef.current
            : (avatarViews.current.get(name) ?? (name === username ? avatarRef.current : (seatRefs.current.get(name) ?? null)));
    return { registerAvatar, viewOf };
}
