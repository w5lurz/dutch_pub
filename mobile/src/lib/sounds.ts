import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { getDeviceSetting, setDeviceSetting } from './deviceSettings';

// The game's sound effects (synthesised by scripts/make-sounds.mjs). Short clips, mixed with
// whatever else plays on the phone (music keeps playing). On Android they follow the media
// volume, as games do there: expo-audio's "quiet in silent mode" goes by the ringer instead, so
// with the phone on vibrate / mute the table stayed quiet, and a volume key press brought a sound
// or two back. On iPhones the silent switch mutes them, as it does other games' sounds.
// A "Sounds" switch on the Account tab turns them off on this device.

const SOURCES = {
    lay: require('../../assets/sounds/lay.wav'),
    invalid: require('../../assets/sounds/invalid.wav'),
    pickup: require('../../assets/sounds/pickup.wav'),
    burn: require('../../assets/sounds/burn.wav'),
    win: require('../../assets/sounds/win.wav'),
    call: require('../../assets/sounds/call.wav'),
} as const;

export type SoundName = keyof typeof SOURCES;

const SETTING = 'sounds';
let on = true;
const listeners = new Set<() => void>();
const players: Partial<Record<SoundName, AudioPlayer>> = {};

/** Sound `name`'s player, made once (it starts loading then). */
const playerFor = (name: SoundName) => (players[name] ??= createAudioPlayer(SOURCES[name]));

/**
 * On app start: the audio mode, whether this device has sounds turned off, and the sounds loaded
 * (made at their first play instead, a table's first sounds came late).
 */
export async function initSounds(): Promise<void> {
    setAudioModeAsync({ playsInSilentMode: Platform.OS === 'android', interruptionMode: 'mixWithOthers' }).catch(() => {});
    on = (await getDeviceSetting(SETTING)) !== 'off';
    listeners.forEach(listener => listener());
    if (Platform.OS === 'web') return; // a browser may play only after a tap: made at the first play
    try {
        (Object.keys(SOURCES) as SoundName[]).forEach(playerFor);
    } catch {
        // No audio: playSound stays quiet.
    }
}

/** Plays sound `name` from the start (unless sounds are off). Never throws: a sound is only a nicety. */
export function playSound(name: SoundName): void {
    if (!on) return;
    try {
        const player = playerFor(name);
        player.seekTo(0).catch(() => {});
        player.play();
    } catch {
        // No audio (e.g. a web browser that blocks it before a tap): stay quiet.
    }
}

/** Turns the sounds on or off on this device (remembered). */
export function setSoundsOn(value: boolean): void {
    on = value;
    setDeviceSetting(SETTING, value ? 'on' : 'off');
    listeners.forEach(listener => listener());
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** Whether sounds are on (re-renders when the switch changes). */
export function useSoundsOn(): boolean {
    return useSyncExternalStore(subscribe, () => on);
}
