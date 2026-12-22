import { useTranslation } from 'react-i18next';

import type { SegmentedOption } from '@/components/ui';

import type { RoomVisibility } from '../logic/rooms';
import { translated, type Option } from '../RoomSettingsFields';

/** Who can join a room: guests can't join private rooms. */
const VISIBILITY_OPTIONS: readonly Option<RoomVisibility>[] = [
    { label: 'private', value: 'private' },
    { label: 'public', value: 'public' },
];

/** The visibility choices in the app's language. */
export function useVisibilityOptions(): SegmentedOption<RoomVisibility>[] {
    useTranslation();
    return translated(VISIBILITY_OPTIONS);
}
