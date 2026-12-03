import { Platform, Share } from 'react-native';

/**
 * Shares `message` (which contains `url`) with the system share sheet (Messenger, WhatsApp...).
 * In a browser without a share sheet the link is copied instead. Returns what happened;
 * closing the sheet without sharing counts as 'shared' (nothing to tell).
 */
export async function shareLink(message: string, url: string): Promise<'shared' | 'copied' | 'failed'> {
    try {
        if (Platform.OS === 'web') {
            const nav = globalThis.navigator as (Navigator & { share?: (data: { text: string }) => Promise<void> }) | undefined;
            if (nav?.share) {
                await nav.share({ text: message }).catch(() => undefined);
                return 'shared';
            }
            if (nav?.clipboard) {
                await nav.clipboard.writeText(url);
                return 'copied';
            }
            return 'failed';
        }
        await Share.share({ message });
        return 'shared';
    } catch {
        return 'failed';
    }
}
