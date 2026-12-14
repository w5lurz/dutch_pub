import type { ReactNode } from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { DEFAULT_ROOM_SETTINGS, generatedAvatarId, type BotSpeed, type TRoom, type TRooms } from '@dutch-pub/shared';

import { BotSpeedIcon } from '@/components/icons';
import { ChoiceRow, SettingRow } from '@/components/ui';
import { CreateRoomModal } from '../CreateRoomModal';
import { RoomCard } from '../RoomCard';
import { RoomSettingsSheet } from '../RoomSettingsSheet';
import { roomSettingsOf, useRoomSettings } from '@/hooks/useRoomSettings';
import type { RoomPermissions } from '@/hooks/useRooms';
import roomsReducer, { setRooms } from '@/store/roomsSlice';
import userReducer, { setUser } from '@/store/userSlice';

jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const powersSwitch = () => screen.getByRole('switch', { name: 'Show card powers' });
const backOption = (name: 'Red' | 'Blue') => screen.getByRole('radio', { name });

describe('SettingRow', () => {
    it('toggles when the row is pressed', async () => {
        const onValueChange = jest.fn();
        await render(<SettingRow label="Sound" description="Plays sounds" value={false} onValueChange={onValueChange} />);
        expect(screen.getByText('Plays sounds')).toBeTruthy();
        await fireEvent.press(screen.getByRole('switch', { name: 'Sound' }));
        expect(onValueChange).toHaveBeenCalledWith(true);
    });

    it('is read-only when disabled', async () => {
        const onValueChange = jest.fn();
        await render(<SettingRow label="Sound" value onValueChange={onValueChange} disabled />);
        const row = screen.getByRole('switch', { name: 'Sound' });
        expect(row).toBeDisabled();
        expect(row).toBeChecked();
        await fireEvent.press(row);
        expect(onValueChange).not.toHaveBeenCalled();
    });
});

describe('ChoiceRow', () => {
    const options = [
        { value: 'red', label: 'Red', swatch: '#f00' },
        { value: 'blue', label: 'Blue' },
    ] as const;

    it('is a radio group that changes on press', async () => {
        const onChange = jest.fn();
        await render(<ChoiceRow label="Colour" description="Pick one" options={options} value="red" onChange={onChange} />);
        expect(screen.getByText('Pick one')).toBeTruthy();
        expect(screen.getByLabelText('Colour').props.accessibilityRole).toBe('radiogroup');
        expect(backOption('Red')).toBeSelected();
        expect(backOption('Blue')).not.toBeSelected();
        expect(screen.getByTestId('swatch-red')).toBeTruthy();
        expect(screen.queryByTestId('swatch-blue')).toBeNull();
        await fireEvent.press(backOption('Blue'));
        expect(onChange).toHaveBeenCalledWith('blue');
    });

    it('is read-only when disabled', async () => {
        const onChange = jest.fn();
        await render(<ChoiceRow label="Colour" options={options} value="red" onChange={onChange} disabled />);
        expect(backOption('Blue')).toBeDisabled();
        await fireEvent.press(backOption('Blue'));
        expect(onChange).not.toHaveBeenCalled();
    });
});

describe('RoomSettingsSheet', () => {
    const props = { visible: true, onClose: jest.fn(), roomName: 'Pub', settings: { ...DEFAULT_ROOM_SETTINGS, showCardPowers: true, cardBack: 'red' as const, turnTimer: 30 as const } };

    it('lets the owner change a setting and shows it right away', async () => {
        const onChange = jest.fn();
        await render(<RoomSettingsSheet {...props} canEdit onChange={onChange} />);
        expect(powersSwitch()).toBeChecked();
        expect(screen.getByText('Special cards show what they do (e.g. CLEAR ALL)')).toBeTruthy();
        await fireEvent.press(powersSwitch());
        expect(onChange).toHaveBeenCalledWith({ showCardPowers: false });
        expect(powersSwitch()).not.toBeChecked();
    });

    it('lets the owner pick the card back colour', async () => {
        const onChange = jest.fn();
        await render(<RoomSettingsSheet {...props} canEdit onChange={onChange} />);
        // Only for players without a back of their own: a chosen back wins on their device.
        expect(screen.getByText("For players who haven't picked a back in Looks")).toBeTruthy();
        expect(backOption('Red')).toBeSelected();
        await fireEvent.press(backOption('Blue'));
        expect(onChange).toHaveBeenCalledWith({ cardBack: 'blue' });
        expect(backOption('Blue')).toBeSelected();
        expect(backOption('Red')).not.toBeSelected();
    });

    it('follows the settings broadcast by the server', async () => {
        const view = await render(<RoomSettingsSheet {...props} canEdit onChange={jest.fn()} />);
        await view.rerender(<RoomSettingsSheet {...props} settings={{ ...DEFAULT_ROOM_SETTINGS, showCardPowers: false, cardBack: 'blue' as const, turnTimer: 30 as const }} canEdit onChange={jest.fn()} />);
        expect(powersSwitch()).not.toBeChecked();
        expect(backOption('Blue')).toBeSelected();
    });

    it('is read-only for the other players', async () => {
        const onChange = jest.fn();
        await render(<RoomSettingsSheet {...props} canEdit={false} onChange={onChange} />);
        expect(screen.getByText('Only the owner of Pub can change these.')).toBeTruthy();
        // Plain "label: value" rows instead of controls.
        expect(screen.queryByRole('switch')).toBeNull();
        expect(screen.queryByRole('radio')).toBeNull();
        expect(screen.getByLabelText('Show card powers: On')).toBeTruthy();
        expect(screen.getByLabelText('Card backs: Red')).toBeTruthy();
        expect(screen.getByText('House rules')).toBeTruthy();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('lets the owner change the number of seats, not below the players seated', async () => {
        const onSlotsChange = jest.fn();
        const view = await render(<RoomSettingsSheet {...props} canEdit onChange={jest.fn()} slots={4} minSlots={3} onSlotsChange={onSlotsChange} />);
        expect(screen.getByRole('radio', { name: '4' })).toBeSelected();
        expect(screen.queryByRole('radio', { name: '2' })).toBeNull();
        expect(screen.getByRole('radio', { name: '8' })).toBeTruthy();
        await fireEvent.press(screen.getByRole('radio', { name: '6' }));
        expect(onSlotsChange).toHaveBeenCalledWith(6);
        // Shown at once, before the server's broadcast.
        expect(screen.getByRole('radio', { name: '6' })).toBeSelected();
        await view.rerender(<RoomSettingsSheet {...props} canEdit={false} onChange={jest.fn()} slots={6} minSlots={3} onSlotsChange={onSlotsChange} />);
        expect(screen.getByLabelText('Players: 6')).toBeTruthy();
    });

    it('lets the owner switch the room between private and public', async () => {
        const onVisibilityChange = jest.fn();
        const view = await render(
            <RoomSettingsSheet {...props} canEdit onChange={jest.fn()} visibility="private" onVisibilityChange={onVisibilityChange} />,
        );
        expect(screen.getByRole('radio', { name: 'Private' })).toBeSelected();
        await fireEvent.press(screen.getByRole('radio', { name: 'Public' }));
        expect(onVisibilityChange).toHaveBeenCalledWith('public');
        // Shown at once, before the server's broadcast; then the broadcast value.
        expect(screen.getByRole('radio', { name: 'Public' })).toBeSelected();
        await view.rerender(
            <RoomSettingsSheet {...props} canEdit onChange={jest.fn()} visibility="public" onVisibilityChange={onVisibilityChange} />,
        );
        expect(screen.getByRole('radio', { name: 'Public' })).toBeSelected();
    });

    it('shows the visibility read-only to the other players', async () => {
        const onVisibilityChange = jest.fn();
        await render(
            <RoomSettingsSheet {...props} canEdit={false} onChange={jest.fn()} visibility="public" onVisibilityChange={onVisibilityChange} />,
        );
        expect(screen.getByLabelText('Visibility: Public')).toBeTruthy();
        expect(screen.queryByRole('radio', { name: 'Private' })).toBeNull();
        expect(onVisibilityChange).not.toHaveBeenCalled();
    });

    it('shows the bot speed only with bots at the table; the owner picks it', async () => {
        const onChange = jest.fn();
        const view = await render(<RoomSettingsSheet {...props} canEdit onChange={onChange} />);
        expect(screen.queryByText('Bot speed')).toBeNull();
        await view.rerender(<RoomSettingsSheet {...props} canEdit onChange={onChange} hasBots />);
        expect(screen.getByText('Bots')).toBeTruthy();
        expect(screen.getByText('How long the bots think before a move')).toBeTruthy();
        expect(screen.getByRole('radio', { name: 'Normal' })).toBeSelected();
        await fireEvent.press(screen.getByRole('radio', { name: 'Slow' }));
        expect(onChange).toHaveBeenCalledWith({ botSpeed: 'slow' });
        expect(screen.getByRole('radio', { name: 'Slow' })).toBeSelected();
        await fireEvent.press(screen.getByRole('radio', { name: 'Fast' }));
        expect(onChange).toHaveBeenCalledWith({ botSpeed: 'fast' });
    });

    it('shows the bot speed read-only to the other players', async () => {
        await render(<RoomSettingsSheet {...props} settings={{ ...props.settings, botSpeed: 'fast' }} canEdit={false} onChange={jest.fn()} hasBots />);
        expect(screen.getByLabelText('Bot speed: Fast')).toBeTruthy();
        expect(screen.queryByRole('radio', { name: 'Slow' })).toBeNull();
    });

    it('closes with Done', async () => {
        const onClose = jest.fn();
        await render(<RoomSettingsSheet {...props} onClose={onClose} canEdit onChange={jest.fn()} />);
        await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
        expect(onClose).toHaveBeenCalled();
    });
});

describe('CreateRoomModal', () => {
    it('creates a room with the default settings', async () => {
        const onCreate = jest.fn();
        await render(<CreateRoomModal visible onClose={jest.fn()} onCreate={onCreate} />);
        expect(screen.getByText('Table settings')).toBeTruthy();
        // No bots at a new table yet: no bot speed (it stays normal).
        expect(screen.queryByText('Bot speed')).toBeNull();
        expect(powersSwitch()).toBeChecked();
        await fireEvent.changeText(screen.getByLabelText('Table name'), 'Pub');
        await fireEvent.press(screen.getByRole('button', { name: 'Create table' }));
        expect(onCreate).toHaveBeenCalledWith({ name: 'Pub', slots: 2, visibility: 'private', settings: { ...DEFAULT_ROOM_SETTINGS, showCardPowers: true, cardBack: 'red' as const, turnTimer: 30 as const } });
    });

    it('sends the chosen settings', async () => {
        const onCreate = jest.fn();
        await render(<CreateRoomModal visible onClose={jest.fn()} onCreate={onCreate} />);
        await fireEvent.press(powersSwitch());
        await fireEvent.changeText(screen.getByLabelText('Table name'), 'Pub');
        await fireEvent.press(screen.getByRole('button', { name: 'Create table' }));
        expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ settings: { ...DEFAULT_ROOM_SETTINGS, showCardPowers: false, cardBack: 'red' as const, turnTimer: 30 as const } }));
    });

    it('sends the chosen card back colour', async () => {
        const onCreate = jest.fn();
        await render(<CreateRoomModal visible onClose={jest.fn()} onCreate={onCreate} />);
        expect(backOption('Red')).toBeSelected();
        await fireEvent.press(backOption('Blue'));
        await fireEvent.changeText(screen.getByLabelText('Table name'), 'Pub');
        await fireEvent.press(screen.getByRole('button', { name: 'Create table' }));
        expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ settings: { ...DEFAULT_ROOM_SETTINGS, showCardPowers: true, cardBack: 'blue' as const, turnTimer: 30 as const } }));
    });
});

const room = (extra: Partial<TRoom> = {}): TRoom => ({
    name: 'Pub',
    owner: 'me',
    players: [{ username: 'me', socketId: 's1' }],
    slots: 2,
    visibility: 'public',
    settings: { ...DEFAULT_ROOM_SETTINGS, showCardPowers: false, cardBack: 'blue' as const, turnTimer: 0 as const },
    ...extra,
});

describe('RoomCard', () => {
    const permissions: RoomPermissions = {
        canJoin: false,
        canInvite: false,
        invitedYou: false,
        canLeave: false,
        canDelete: true,
        canStart: false,
        canViewSettings: true,
        canEditSettings: true,
    };
    const handlers = { onJoin: jest.fn(), onLeave: jest.fn(), onDelete: jest.fn(), onStart: jest.fn() };

    it('shows the settings and opens them for the owner', async () => {
        const onSettings = jest.fn();
        await render(<RoomCard room={room()} isCurrent permissions={permissions} {...handlers} onSettings={onSettings} />);
        expect(screen.getByText('Settings: Card powers hidden · Blue backs · No turn timer')).toBeTruthy();
        await fireEvent.press(screen.getByRole('button', { name: 'Change settings of table Pub' }));
        expect(onSettings).toHaveBeenCalled();
    });

    it('shows each player with their avatar (chosen, or generated from the name)', async () => {
        const players = [
            { username: 'me', socketId: 's1', avatar: 'owl' as const },
            { username: 'Julcsi', socketId: 's2', avatar: null },
            { username: 'old', socketId: 's3' }, // older servers send no avatar
        ];
        await render(<RoomCard room={room({ players, slots: 4 })} isCurrent permissions={permissions} {...handlers} onSettings={jest.fn()} />);
        expect(screen.getByText('Players 3/4')).toBeTruthy();
        // The owner wears the crown; one seat is free.
        expect(screen.getByLabelText('owner')).toBeTruthy();
        expect(screen.getByText('Julcsi')).toBeTruthy();
        expect(screen.getByTestId('avatar-owl')).toBeTruthy();
        expect(screen.getAllByTestId(/^avatar-/)).toHaveLength(3);
        expect(screen.getAllByTestId(`avatar-${generatedAvatarId('Julcsi')}`).length).toBeGreaterThan(0);
    });

    it('offers a read-only view to the other players and defaults for rooms without settings', async () => {
        const noSettings = { ...room(), settings: undefined } as unknown as TRoom;
        await render(
            <RoomCard
                room={noSettings}
                isCurrent
                permissions={{ ...permissions, canDelete: false, canEditSettings: false }}
                {...handlers}
                onSettings={jest.fn()}
            />,
        );
        expect(screen.getByText('Settings: Card powers shown · Red backs · 30s turns')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'View settings of table Pub' })).toBeTruthy();
    });

    it('lets the owner add a bot to a free seat and remove it again', async () => {
        const onAddBot = jest.fn();
        const onRemoveBot = jest.fn();
        const players = [
            { username: 'me', socketId: 's1' },
            { username: '🤖 Lady Luck', socketId: null, bot: true },
        ];
        const view = await render(
            <RoomCard room={room({ players, slots: 3 })} isCurrent permissions={permissions} {...handlers} onSettings={jest.fn()} onAddBot={onAddBot} onRemoveBot={onRemoveBot} />,
        );
        await fireEvent.press(screen.getByTestId('add-bot'));
        expect(onAddBot).toHaveBeenCalled();
        await fireEvent.press(screen.getByRole('button', { name: 'Remove 🤖 Lady Luck' }));
        expect(onRemoveBot).toHaveBeenCalledWith('🤖 Lady Luck');
        // Full: no more bots; another player's room: no bot controls at all.
        await view.rerender(<RoomCard room={room({ players, slots: 2 })} isCurrent permissions={permissions} {...handlers} onSettings={jest.fn()} onAddBot={onAddBot} onRemoveBot={onRemoveBot} />);
        expect(screen.queryByTestId('add-bot')).toBeNull();
        await view.rerender(
            <RoomCard room={room({ players, slots: 3 })} isCurrent permissions={{ ...permissions, canDelete: false }} {...handlers} onSettings={jest.fn()} onAddBot={onAddBot} onRemoveBot={onRemoveBot} />,
        );
        expect(screen.queryByTestId('add-bot')).toBeNull();
        expect(screen.queryByRole('button', { name: /^Remove / })).toBeNull();
    });

    it('lets anyone see the settings (read-only) before joining', async () => {
        await render(
            <RoomCard
                room={room()}
                isCurrent={false}
                permissions={{ ...permissions, canDelete: false, canViewSettings: false, canEditSettings: false }}
                {...handlers}
                onSettings={jest.fn()}
            />,
        );
        expect(screen.getByRole('button', { name: 'View settings of table Pub' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
    });

    describe('bot speed badge', () => {
        const withBot = [
            { username: 'me', socketId: 's1' },
            { username: '🤖 Lady Luck', socketId: null, bot: true },
        ];
        const roomWith = (players: TRoom['players'], botSpeed?: BotSpeed) =>
            room({ players, slots: 3, settings: { ...DEFAULT_ROOM_SETTINGS, ...(botSpeed ? { botSpeed } : {}) } });

        it.each([
            ['slow', 'Slow'],
            ['normal', 'Normal'],
            ['fast', 'Fast'],
        ] as const)('shows %s bots next to "Your table"', async (speed, label) => {
            await render(<RoomCard room={roomWith(withBot, speed)} isCurrent permissions={permissions} {...handlers} onSettings={jest.fn()} />);
            expect(screen.getByText('Your table')).toBeTruthy();
            expect(screen.getByLabelText(`Bot speed: ${label}`)).toBeTruthy();
            expect(screen.getByText(label)).toBeTruthy();
            expect(screen.getByTestId(`bot-speed-icon-${speed}`, { includeHiddenElements: true })).toBeTruthy();
        });

        it("shows on other people's tables with bots too, but not on tables without bots", async () => {
            const notMine = { ...permissions, canJoin: true, canDelete: false, canEditSettings: false };
            const view = await render(<RoomCard room={roomWith(withBot, 'fast')} isCurrent={false} permissions={notMine} {...handlers} onSettings={jest.fn()} />);
            expect(screen.queryByText('Your table')).toBeNull();
            expect(screen.getByLabelText('Bot speed: Fast')).toBeTruthy();
            await view.rerender(<RoomCard room={roomWith([{ username: 'me', socketId: 's1' }], 'fast')} isCurrent permissions={permissions} {...handlers} onSettings={jest.fn()} />);
            expect(screen.queryByTestId('bot-speed-badge')).toBeNull();
            expect(screen.queryByLabelText(/^Bot speed/)).toBeNull();
        });

        it('defaults to normal for a room from a server without the setting', async () => {
            const { botSpeed: _omitted, ...older } = DEFAULT_ROOM_SETTINGS;
            await render(<RoomCard room={room({ players: withBot, slots: 3, settings: older as TRoom['settings'] })} isCurrent permissions={permissions} {...handlers} onSettings={jest.fn()} />);
            expect(screen.getByLabelText('Bot speed: Normal')).toBeTruthy();
        });
    });
});

describe('BotSpeedIcon', () => {
    it.each(['slow', 'normal', 'fast'] as const)('renders the %s gauge, decorative by default', async speed => {
        await render(<BotSpeedIcon speed={speed} size={18} color="#123456" />);
        // Hidden from screen readers: the badge around it says the speed.
        expect(screen.getByTestId(`bot-speed-icon-${speed}`, { includeHiddenElements: true })).toBeTruthy();
        expect(screen.queryByTestId(`bot-speed-icon-${speed}`)).toBeNull();
    });

    it('is decorative unless it gets a label', async () => {
        await render(<BotSpeedIcon speed="slow" accessibilityLabel="Bot speed: Slow" />);
        expect(screen.getByLabelText('Bot speed: Slow')).toBeTruthy();
    });
});

describe('roomSettingsOf', () => {
    it('picks up by tap by default, but automatically on a room from an older server (no pickUp)', () => {
        expect(roomSettingsOf(undefined).pickUp).toBe('manual');
        expect(roomSettingsOf({ ...DEFAULT_ROOM_SETTINGS }).pickUp).toBe('manual');
        expect(roomSettingsOf({ ...DEFAULT_ROOM_SETTINGS, pickUp: 'auto' }).pickUp).toBe('auto');
        const { pickUp: _left, ...older } = DEFAULT_ROOM_SETTINGS;
        expect(roomSettingsOf(older).pickUp).toBe('auto');
    });
});

describe('useRoomSettings', () => {
    async function setup(rooms: TRooms, roomId?: number) {
        const store = configureStore({ reducer: { user: userReducer, rooms: roomsReducer } });
        store.dispatch(setUser({ id: 1, username: 'me' }));
        store.dispatch(setRooms(rooms));
        const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
        return renderHook(() => useRoomSettings(roomId), { wrapper });
    }

    it('returns the defaults for an unknown room', async () => {
        const { result } = await setup({}, 3);
        expect(result.current).toEqual({ ...DEFAULT_ROOM_SETTINGS, showCardPowers: true, cardBack: 'red' as const, turnTimer: 30 as const });
    });

    it('returns the settings of a room by id', async () => {
        const { result } = await setup({ 3: room() }, 3);
        expect(result.current).toEqual({ ...DEFAULT_ROOM_SETTINGS, showCardPowers: false, cardBack: 'blue' as const, turnTimer: 0 as const });
    });

    it('returns the settings of the current room without an id', async () => {
        const { result } = await setup({ 1: room({ owner: 'x', players: [], settings: { ...DEFAULT_ROOM_SETTINGS, showCardPowers: true, cardBack: 'red' as const, turnTimer: 30 as const } }), 2: room() });
        expect(result.current).toEqual({ ...DEFAULT_ROOM_SETTINGS, showCardPowers: false, cardBack: 'blue' as const, turnTimer: 0 as const });
    });
});
