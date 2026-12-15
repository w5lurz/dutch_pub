import { createSettingStore, onOff } from '@/lib/settingStore';

// The chat rules (backend /rules page): accepted once on this phone, before the first chat
// message (between friends or at a table). The Play Store asks apps with chat between users to
// have users agree to such rules.

// Stored as `accepted` since the start; nothing ever un-accepts them, so the other word is never written.
const chatRules = createSettingStore('chatRules', false, onOff('accepted', 'not-accepted'));

/** On app start: whether the rules were accepted on this phone. */
export const initChatRules = chatRules.init;

/** Whether the rules were accepted (outside React). */
export const chatRulesAccepted = chatRules.get;

/** The user agreed (remembered on this phone). */
export const acceptChatRules = () => chatRules.set(true);
