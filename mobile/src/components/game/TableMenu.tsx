import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import i18n from '@/i18n';

import { MenuIcon } from '@/components/icons';
import { BottomSheet, Button } from '@/components/ui';

import { useTableTheme } from './tableTheme';

type TableMenuProps = {
    /** Called once the owner confirmed: ends the game for everyone. */
    onStop: () => void;
};

/** Literal colours (by the table's day / night, not the phone's theme), like the chat button. */
const COLORS = {
    day: { background: '#ffffff', line: '#374151' }, // gray-700
    night: { background: '#1f2937', line: '#d1d5db' }, // gray-800, gray-300
};

/**
 * The room owner's table menu: a "⋯" button in the top-left corner, away from the cards and the
 * chat button (a destructive action doesn't belong in the thumb's way). It holds "Stop game",
 * which asks first, as stopping ends the game for every player: nobody wins, nothing counts on
 * the leaderboard and the room is closed.
 */
export function TableMenu({ onStop }: TableMenuProps) {
    const { background, line } = COLORS[useTableTheme().mode];
    const [open, setOpen] = useState<'menu' | 'confirm' | null>(null);
    const close = () => setOpen(null);
    const stop = () => {
        close();
        onStop();
    };
    return (
        <>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={i18n.t('game.menu.open')}
                onPress={() => setOpen('menu')}
                hitSlop={8}
                testID="table-menu"
                style={{ backgroundColor: background, borderColor: line }}
                className="h-10 w-10 items-center justify-center rounded-full border-2 shadow-md"
            >
                <MenuIcon size={24} color={line} strokeWidth={2.5} />
            </Pressable>
            <BottomSheet visible={open === 'menu'} title={i18n.t('game.menu.open')} onClose={close}>
                <View className="gap-1">
                    <Button label={i18n.t('game.stop.button')} variant="red" onPress={() => setOpen('confirm')} testID="stop-game" />
                    <Text className="text-sm text-gray-600">{i18n.t('game.stop.hint')}</Text>
                </View>
            </BottomSheet>
            <BottomSheet visible={open === 'confirm'} title={i18n.t('game.stop.title')} onClose={close} closeLabel={i18n.t('game.stop.keepPlaying')}>
                <Text className="text-base text-gray-700">{i18n.t('game.stop.text')}</Text>
                <View className="gap-2">
                    <Button label={i18n.t('game.stop.button')} variant="red" onPress={stop} testID="confirm-stop-game" />
                    <Button label={i18n.t('game.stop.keepPlaying')} variant="gray" onPress={close} />
                </View>
            </BottomSheet>
        </>
    );
}

export default TableMenu;
