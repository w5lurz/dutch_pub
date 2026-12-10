import { LooksStore } from '@/components/looks';
import { Screen } from '@/components/ui';

/** The looks store (table skins, card backs), opened from the tab screens' top-right corner. */
export default function LooksScreen() {
    return (
        <Screen scroll background="gray" contentClassName="pb-12">
            <LooksStore />
        </Screen>
    );
}
