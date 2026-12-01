import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text } from 'react-native';

import { useTheme } from '@/lib/theme';

export type CheckboxProps = {
    label: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    disabled?: boolean;
    className?: string;
};

/** A tick box with its label beside it; the whole row toggles it (e.g. "I am at least 16 years old"). */
export function Checkbox({ label, checked, onChange, disabled = false, className = '' }: CheckboxProps) {
    const colors = useTheme();
    return (
        <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked, disabled }}
            accessibilityLabel={label}
            disabled={disabled}
            onPress={() => onChange(!checked)}
            hitSlop={6}
            className={`min-h-11 flex-row items-center gap-3 active:opacity-70 ${disabled ? 'opacity-50' : ''} ${className}`}
        >
            <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={26} color={checked ? colors.accent : colors.textMuted} />
            <Text className="flex-1 text-base text-gray-900">{label}</Text>
        </Pressable>
    );
}

export default Checkbox;
