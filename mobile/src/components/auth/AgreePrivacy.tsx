import type { ReactNode } from 'react';
import { Linking, Text } from 'react-native';
import { Trans, useTranslation } from 'react-i18next';

import { PRIVACY_URL } from '@/lib/config';
import { useTheme } from '@/lib/theme';

/** The privacy policy link inside the agreement sentence (a component, so its style survives `Trans`). */
function PrivacyLink({ children }: { children?: ReactNode }) {
    const { t } = useTranslation();
    const { accent } = useTheme();
    return (
        // A style, not classes: nested in the sentence (`Trans`) the link classes were lost.
        <Text
            accessibilityRole="link"
            accessibilityHint={t('common.opensInBrowser')}
            onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})}
            style={{ color: accent, fontWeight: '600', textDecorationLine: 'underline' }}
        >
            {children}
        </Text>
    );
}

/** "By registering you agree to the Privacy policy." under the registration forms (password or Google). */
export function AgreePrivacy() {
    return (
        <Text className="text-center text-sm text-gray-600">
            <Trans i18nKey="auth.agreePrivacy" components={{ url: <PrivacyLink /> }} />
        </Text>
    );
}

export default AgreePrivacy;
