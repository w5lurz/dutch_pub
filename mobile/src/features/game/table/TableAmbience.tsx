import type { Game } from '@dutch-pub/shared';

import { Ashtray } from '../decor/Ashtray';
import { DayVisitors } from '../decor/DayVisitors';
import { Moth } from '../decor/Moth';
import { TableCans } from '../decor/TableCans';
import { TableLamp } from '../decor/TableLamp';
import { useCardSize, type TableLayout } from '../hooks/useCardSize';

type TableAmbienceProps = {
    /**
     * `table`: the things lying on the table, drawn under the seats and cards (the ashtray, the cans).
     * `above`: what hangs or flies over everything (the lamp, a moth, the day's visitors).
     */
    layer: 'table' | 'above';
    layout: TableLayout;
    /** Games in a row (`game.streak`): the cans. */
    streak: Game['streak'];
    /** Picks the table's random details the same on every device (the room id). */
    seed: number;
    /** The safe area's top: the lamp hangs below it. */
    insetTop: number;
};

/** The table's surroundings that don't take part in the game: decor, the lamp and passing visitors. */
export function TableAmbience({ layer, layout, streak, seed, insetTop }: TableAmbienceProps) {
    return layer === 'table' ? <TableDecor layout={layout} streak={streak} seed={seed} /> : <AboveTable insetTop={insetTop} />;
}

function TableDecor({ layout, streak, seed }: Pick<TableAmbienceProps, 'layout' | 'streak' | 'seed'>) {
    const { height: cardHeight } = useCardSize('md');
    return (
        <>
            {/* Night only: an ashtray with a burning cigarette near the table's bottom-left corner, a bit
            in from the edge (portrait: on the left between the left seat's cards and yours). */}
            <Ashtray
                seed={seed}
                size={Math.round(cardHeight * (layout === 'portrait' ? 0.75 : 0.85))}
                style={layout === 'portrait' ? { left: '7%', top: '65%' } : { left: '10%', bottom: '13%' }}
            />
            {/* Several games in a row: empty beer and cola cans on the free parts of the table. */}
            <TableCans streak={streak} layout={layout} size={Math.round(cardHeight * 0.6)} seed={seed} />
        </>
    );
}

function AboveTable({ insetTop }: { insetTop: number }) {
    return (
        <>
            {/* The lamp itself, hanging above the table at the top edge (it flickers now and then), and a
            moth that sometimes circles it (night only). */}
            <TableLamp insetTop={insetTop} />
            <Moth insetTop={insetTop} />
            {/* By day: a bee, a butterfly or (rarely) a frisbee passing over now and then. */}
            <DayVisitors />
        </>
    );
}
