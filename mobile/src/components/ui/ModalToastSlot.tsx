import { createContext, useContext, type ReactNode } from 'react';

/**
 * What a sheet draws on top of its own content: the app's toast. A Modal covers the toast at the
 * root of the app, so every sheet has to draw it again inside. The app setup provides it, so
 * `ui/` doesn't need the store; with no provider (component tests) sheets show no toast.
 * An element rather than a component: a component read from a hook counts as one created during
 * render for the React Compiler.
 */
const ModalToastSlotContext = createContext<ReactNode>(null);

/** Provides `toast` to every BottomSheet below. Mount once, inside the store's Provider. */
export function ModalToastSlotProvider({ toast, children }: { toast: ReactNode; children: ReactNode }) {
    return <ModalToastSlotContext.Provider value={toast}>{children}</ModalToastSlotContext.Provider>;
}

/** The toast to draw inside a Modal, or null outside a provider. */
export function useModalToastSlot(): ReactNode {
    return useContext(ModalToastSlotContext);
}
