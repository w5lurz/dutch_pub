import type { ServerToClientEvents } from '@dutch-pub/shared';

type Listener = (...args: unknown[]) => void;

/**
 * A stand-in for useSocket().socket. Every method is a jest.fn to assert on; listeners added with
 * on / once are kept, so a test can play the server's side with serverEmit.
 *
 * A jest.mock factory may only use outside variables whose names start with "mock", hence:
 *     const mockSocket = createMockSocket();
 *     jest.mock('@/providers/SocketProvider', () => ({ useSocket: () => ({ socket: mockSocket, connected: true }) }));
 */
export function createMockSocket() {
    const listeners = new Map<string, Set<Listener>>();
    const add = (event: string, listener: Listener) => {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(listener);
    };
    const socket = {
        connected: true,
        emit: jest.fn(),
        on: jest.fn(add),
        once: jest.fn((event: string, listener: Listener) => {
            const onceListener: Listener = (...args) => {
                listeners.get(event)?.delete(onceListener);
                listener(...args);
            };
            add(event, onceListener);
        }),
        off: jest.fn((event: string, listener: Listener) => {
            listeners.get(event)?.delete(listener);
        }),
        connect: jest.fn(),
        disconnect: jest.fn(),
        close: jest.fn(),
        /** The server sends `event`: calls its listeners (wrap in act() when it updates the UI). */
        serverEmit<Event extends keyof ServerToClientEvents>(event: Event, ...args: Parameters<ServerToClientEvents[Event]>) {
            // A copy: a listener may remove itself (once) while they run.
            [...(listeners.get(event) ?? [])].forEach(listener => listener(...args));
        },
        /** Whether anything listens to `event` (the app subscribes in effects, after the first render). */
        listens: (event: keyof ServerToClientEvents) => (listeners.get(event)?.size ?? 0) > 0,
        /** A clean socket for the next test: no listeners, no recorded calls. */
        reset() {
            listeners.clear();
            [socket.emit, socket.on, socket.once, socket.off, socket.connect, socket.disconnect, socket.close].forEach(fn => fn.mockClear());
        },
    };
    return socket;
}

export type MockSocket = ReturnType<typeof createMockSocket>;
