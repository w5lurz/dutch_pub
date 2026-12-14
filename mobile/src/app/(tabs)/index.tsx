import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { AppLogo } from '@/components/icons';
import { Screen } from '@/components/ui';
import { AboutSection, CardsSection, HowTheGameWorksSection, SectionHeading, Title, WelcomeActions } from '@/components/welcome';

/** Home tab: about the game, how it works, and the card rules. */
export default function HomeScreen() {
    const { t } = useTranslation();
    return (
        <Screen scroll background="gray" contentClassName="pb-16">
            <View className="my-4 items-center gap-2">
                <AppLogo size={64} />
                <Title>{t('app.name')}</Title>
            </View>

            <AboutSection />
            <HowTheGameWorksSection />
            <CardsSection />

            <SectionHeading className="mt-8 text-center">{t('home.outro')}</SectionHeading>
            <WelcomeActions className="mt-4" />
        </Screen>
    );
}
