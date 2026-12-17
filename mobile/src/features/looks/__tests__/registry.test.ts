import { CARD_BACK_IDS, TABLE_SKIN_IDS } from '@dutch-pub/shared';

import { i18n } from '@/i18n';
import { de } from '@/i18n/locales/de';
import { en } from '@/i18n/locales/en';
import { es } from '@/i18n/locales/es';
import { fr } from '@/i18n/locales/fr';
import { hu } from '@/i18n/locales/hu';
import { uk } from '@/i18n/locales/uk';
import { zh } from '@/i18n/locales/zh';
import { CARD_BACK_LIST, CARD_BACKS, cardBackFor } from '@/components/cards/cardBacks';

import { TABLE_SKIN_LIST, TABLE_SKINS, tableSkinFor, type TableSkin, type TableTheme } from '../data/tableSkins';

// Node's file access in Jest (the app's TypeScript setup has no Node types).
declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as { readFileSync: (file: string, encoding: 'utf8') => string; statSync: (file: string) => { size: number } };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('path') as { join: (...parts: string[]) => string };

describe('looks registry', () => {
    it('has every shared id, in the shared order', () => {
        expect(TABLE_SKIN_LIST.map(skin => skin.id)).toEqual([...TABLE_SKIN_IDS]);
        expect(CARD_BACK_LIST.map(back => back.id)).toEqual([...CARD_BACK_IDS]);
        for (const id of TABLE_SKIN_IDS) expect(TABLE_SKINS[id].id).toBe(id);
        for (const id of CARD_BACK_IDS) expect(CARD_BACKS[id].id).toBe(id);
    });

    it('draws every back as a picture (cheap at a full table), each its own, with its own grey burnt one', () => {
        for (const back of CARD_BACK_LIST) expect(back.art.kind).toBe('image');
        const pictures = CARD_BACK_LIST.flatMap(back => [back.art.source, back.art.burnt]);
        expect(new Set(pictures).size).toBe(2 * CARD_BACK_LIST.length);
    });

    it('falls back to the defaults for unknown ids', () => {
        expect(tableSkinFor('disco').id).toBe('garden');
        expect(tableSkinFor(undefined).id).toBe('garden');
        expect(tableSkinFor(null).id).toBe('garden');
        expect(tableSkinFor('constructor').id).toBe('garden');
        expect(tableSkinFor('felt').id).toBe('felt');
        expect(cardBackFor('glitter').id).toBe('red');
        expect(cardBackFor(undefined).id).toBe('red');
        expect(cardBackFor('felt').id).toBe('red');
        expect(cardBackFor('hollandPub').id).toBe('hollandPub');
    });

    it('names every look in every language', () => {
        for (const texts of [en, hu, de, es, fr, uk, zh]) {
            for (const id of TABLE_SKIN_IDS) expect(texts.looks.tables[id]).toBeTruthy();
            for (const id of CARD_BACK_IDS) expect(texts.looks.backs[id]).toBeTruthy();
        }
        expect(i18n.t(TABLE_SKINS.oilcloth.nameKey)).toBe('Kitchen oilcloth');
        expect(i18n.t(TABLE_SKINS.oilclothFlowers.nameKey)).toBe('Oilcloth with flowers');
        expect(i18n.t(TABLE_SKINS.pubWood.nameKey)).toBe('Old pub table');
        expect(i18n.t(CARD_BACKS.charcoal.nameKey)).toBe('Charcoal lattice');
    });

    it('gives every skin both modes, both layouts, and tones to check against', () => {
        for (const skin of TABLE_SKIN_LIST) {
            expect(skin.modes.day.mode).toBe('day');
            expect(skin.modes.night.mode).toBe('night');
            expect(skin.background.wide).toBeTruthy();
            expect(skin.background.portrait).toBeTruthy();
            // Every skin is a table with the floor around it, stretched like the garden photo, so
            // the seats land on the table the same way whichever is chosen.
            expect(skin.background.fit).toBe('stretch');
            expect(skin.tones.length).toBeGreaterThanOrEqual(2);
        }
    });

    it('keeps the garden as it was, and the bees outdoors only', () => {
        expect(TABLE_SKINS.garden.modes.day.paletteClass).toBe('light-palette');
        expect(TABLE_SKINS.garden.decor).toEqual({ visitors: true, cans: true, ashtray: true });
        expect(TABLE_SKINS.felt.decor.visitors).toBe(false);
        expect(TABLE_SKINS.oilcloth.decor.visitors).toBe(false);
        expect(TABLE_SKINS.oilclothFlowers.decor.visitors).toBe(false);
        expect(TABLE_SKINS.pubWood.decor.visitors).toBe(false);
    });

    it('the generated pictures exist and stay small', () => {
        const dir = path.join(__dirname, '../../../../assets/images/looks');
        for (const [name, limit] of [
            // The tables: 64-128 KB now (the oilcloths' checks and tiles compress worst).
            ['table-felt.jpg', 160],
            ['table-felt-portrait.jpg', 160],
            ['table-oilcloth.jpg', 160],
            ['table-oilcloth-portrait.jpg', 160],
            ['table-oilcloth-flowers.jpg', 160],
            ['table-oilcloth-flowers-portrait.jpg', 160],
            ['table-pubwood.jpg', 160],
            ['table-pubwood-portrait.jpg', 160],
            ['back-holland-pub.png', 80],
            // The lattice backs: plain patterns, a few KB each.
            ['back-red.png', 20],
            ['back-blue.png', 20],
            ['back-green.png', 20],
            ['back-charcoal.png', 20],
            // The burnt heap's grey backs (6-20 KB now).
            ['back-holland-pub-burnt.png', 40],
            ['back-red-burnt.png', 20],
            ['back-blue-burnt.png', 20],
            ['back-green-burnt.png', 20],
            ['back-charcoal-burnt.png', 20],
        ] as const) {
            const kb = Math.ceil(fs.statSync(path.join(dir, name)).size / 1024);
            expect(kb <= limit ? 'ok' : `${name}: ${kb} KB`).toBe('ok');
        }
    });
});

// ---- Contrast: labels on every table, by day and at night ----------------------------------

type Rgb = [number, number, number];

/** '#rrggbb', 'rgb(r, g, b)' or 'rgba(r, g, b, a)' → [r, g, b] and alpha. */
function parse(color: string): { rgb: Rgb; alpha: number } {
    if (color.startsWith('#')) {
        const n = parseInt(color.slice(1), 16);
        return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], alpha: 1 };
    }
    const parts = color.match(/[\d.]+/g)!.map(Number);
    return { rgb: [parts[0], parts[1], parts[2]], alpha: parts[3] ?? 1 };
}

/** `top` (with its alpha) laid over the opaque `bottom`. */
const over = (top: string, bottom: Rgb): Rgb => {
    const { rgb, alpha } = parse(top);
    return rgb.map((c, i) => c * alpha + bottom[i] * (1 - alpha)) as Rgb;
};

/** WCAG relative luminance and contrast ratio. */
const luminance = ([r, g, b]: Rgb) => {
    const lin = (c: number) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: Rgb, b: Rgb) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
};

/** The palettes' text colours used on the table (pile titles, "No cards": gray-700 / gray-800), from global.css. */
function paletteText(paletteClass: TableTheme['paletteClass']): string[] {
    const css = fs.readFileSync(path.join(__dirname, '../../../global.css'), 'utf8');
    const block = css.slice(css.indexOf(`.${paletteClass} {`));
    return ['700', '800'].map(shade => {
        const value = block.match(new RegExp(`--gray-${shade}: (\\d+) (\\d+) (\\d+);`))!;
        return `rgb(${value[1]}, ${value[2]}, ${value[3]})`;
    });
}

/**
 * The table under a label at night, where it is brightest: the lamp's darkening at its lightest
 * (22% of #0a0f1e) with its warm pool on top (TableLighting's NIGHT_TABLE and WARM_POOL centres).
 */
const litAtNight = (tone: Rgb): Rgb => over('rgba(255, 196, 119, 0.16)', over('rgba(10, 15, 30, 0.22)', tone));

describe('label contrast on every table (WCAG AA, 4.5:1)', () => {
    const cases = TABLE_SKIN_LIST.flatMap((skin: TableSkin) =>
        (['day', 'night'] as const).flatMap(mode =>
            skin.tones.map(tone => ({ skin: skin.id, mode, tone, theme: skin.modes[mode] })),
        ),
    );

    it.each(cases)('$skin by $mode on $tone', ({ mode, tone, theme }) => {
        const table = mode === 'night' ? litAtNight(parse(tone).rgb) : parse(tone).rgb;
        const pill = over(String(theme.labelStyle.backgroundColor), table);
        const texts = [theme.nameColors.active, theme.nameColors.other, ...paletteText(theme.paletteClass)];
        for (const text of texts) {
            const ratio = contrast(parse(text).rgb, pill);
            // The failing colour and its ratio in the message.
            expect(ratio >= 4.5 ? 'ok' : `${text}: ${ratio.toFixed(2)}`).toBe('ok');
        }
    });

    it('dark tables get light text by day too', () => {
        expect(TABLE_SKINS.felt.modes.day.paletteClass).toBe('night-palette');
        expect(TABLE_SKINS.oilcloth.modes.day.paletteClass).toBe('light-palette');
        expect(TABLE_SKINS.oilclothFlowers.modes.day.paletteClass).toBe('light-palette');
        expect(TABLE_SKINS.pubWood.modes.day.paletteClass).toBe('night-palette');
        for (const skin of TABLE_SKIN_LIST) expect(skin.modes.night.paletteClass).toBe('night-palette');
    });
});
