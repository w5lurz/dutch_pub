import { useTranslation } from 'react-i18next';

import { ChoiceRow } from '@/components/ui';
import { setAppearance, useAppearance, type AppearanceChoice } from '@/lib/appearance';

/**
 * "Appearance" on the Account tab (this phone only): System (follow the phone, the default),
 * Light or Dark. Applies at once to the whole app, and the game table's lamp on automatic.
 */
export function AppearanceSetting() {
    const { t } = useTranslation();
    const value = useAppearance();
    const options: { value: AppearanceChoice; label: string }[] = [
        { value: 'system', label: t('account.appearanceSystem') },
        { value: 'light', label: t('account.appearanceLight') },
        { value: 'dark', label: t('account.appearanceDark') },
    ];
    return (
        <ChoiceRow
            label={t('account.appearance')}
            description={t('account.appearanceDescription')}
            options={options}
            value={value}
            onChange={setAppearance}
            testID="appearance-setting"
        />
    );
}

export default AppearanceSetting;
