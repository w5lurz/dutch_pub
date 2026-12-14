import { getDeviceSetting, setDeviceSetting } from './deviceSettings';

// The chat rules (backend /rules page): accepted once on this phone, before the first chat
// message (between friends or at a table). The Play Store asks apps with chat between users to
// have users agree to such rules.

const SETTING = 'chatRules';
let accepted = false;

/** On app start: whether the rules were accepted on this phone. */
export async function initChatRules(): Promise<void> {
    accepted = (await getDeviceSetting(SETTING)) === 'accepted';
}

/** Whether the rules were accepted (outside React). */
export const chatRulesAccepted = () => accepted;

/** The user agreed (remembered on this phone). */
export function acceptChatRules(): void {
    accepted = true;
    setDeviceSetting(SETTING, 'accepted');
}
