import { useSyncExternalStore } from 'react';

import { getDeviceSetting, setDeviceSetting } from './deviceSettings';

// Whether the lamp above the night table flickers now and then (TableLamp). On by default; a
// switch on the Account tab turns it off on this device, e.g. for players with photosensitive
// epilepsy (the switch's description says so). The system's "reduce motion" turns it off too.

const SETTING = 'lamp-flicker';
let on = true;
const listeners = new Set<() => void>();

/** On app start: whether this device has the flicker turned off. */
export async function initLampFlicker(): Promise<void> {
    on = (await getDeviceSetting(SETTING)) !== 'off';
    listeners.forEach(listener => listener());
}

/** Turns the lamp's flicker on or off on this device (remembered). */
export function setLampFlickerOn(value: boolean): void {
    on = value;
    setDeviceSetting(SETTING, value ? 'on' : 'off');
    listeners.forEach(listener => listener());
}

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};

/** Whether the lamp may flicker (re-renders when the switch changes). */
export function useLampFlickerOn(): boolean {
    return useSyncExternalStore(subscribe, () => on);
}
