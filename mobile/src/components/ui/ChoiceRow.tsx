import { Text, View } from 'react-native';

import { SegmentedControl, type SegmentedOption } from './SegmentedControl';

export type ChoiceRowProps<T extends string | number> = {
    label: string;
    /** One line under the label explaining what the setting does. */
    description?: string;
    options: readonly SegmentedOption<T>[];
    value: T;
    onChange: (value: T) => void;
    /** Shows the value read-only (e.g. for players who don't own the room). */
    disabled?: boolean;
    className?: string;
    testID?: string;
};

/**
 * A labelled one-of-a-few setting: label and description, then a full-width segmented control
 * (a radio group named after the label) under them. Not beside them like `SettingRow`'s switch:
 * half a narrow phone is too little for 7 player counts or "Automatikus | Koppintásra", and the
 * description gets the whole width too. Always under, so every choice in a list lines up the same.
 */
export function ChoiceRow<T extends string | number>({
    label,
    description,
    options,
    value,
    onChange,
    disabled = false,
    className = '',
    testID,
}: ChoiceRowProps<T>) {
    return (
        <View testID={testID} className={`gap-2 py-1.5 ${className}`}>
            <View className="gap-0.5">
                <Text className="text-base font-medium text-gray-900">{label}</Text>
                {description ? <Text className="text-sm text-gray-700">{description}</Text> : null}
            </View>
            <SegmentedControl options={options} value={value} onChange={onChange} disabled={disabled} accessibilityLabel={label} />
        </View>
    );
}

export default ChoiceRow;
