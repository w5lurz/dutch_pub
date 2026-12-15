import { useCallback } from 'react';
import type { ReportReason } from '@dutch-pub/shared';

import { useSocket } from '@/providers/SocketProvider';

/**
 * Reporting a player of the table's chat: `reportPlayer(player, reason, note?)` (the server keeps
 * their latest messages with the report, and answers `report-received`).
 */
export function useReportPlayer() {
    const { socket } = useSocket();
    return useCallback(
        (player: string, reason: ReportReason, note?: string) => socket.emit('report-player', { username: player, context: 'game', reason, ...(note && { note }) }),
        [socket],
    );
}
