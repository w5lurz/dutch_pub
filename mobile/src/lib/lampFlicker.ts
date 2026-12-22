import { createSettingStore } from './settingStore';

// Whether the lamp above the night table flickers now and then (TableLamp). On by default; a
// switch on the Account tab turns it off on this device, e.g. for players with photosensitive
// epilepsy (the switch's description says so). The system's "reduce motion" turns it off too.

const lampFlicker = createSettingStore('lamp-flicker', true);

/** On app start: whether this device has the flicker turned off. */
export const initLampFlicker = lampFlicker.init;

/** Turns the lamp's flicker on or off on this device (remembered). */
export const setLampFlickerOn = lampFlicker.set;

/** Whether the lamp may flicker (re-renders when the switch changes). */
export const useLampFlickerOn = lampFlicker.use;
