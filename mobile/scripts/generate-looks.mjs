// Renders the looks' raster art (table textures, every card back) into
// assets/images/looks/. Run from mobile/:  node scripts/generate-looks.mjs [part of the name]
// (`node scripts/generate-looks.mjs table-` writes only the tables, leaving the card backs alone).
//
// The art is drawn on a <canvas> in headless Chrome (DevTools protocol on port 9336, or
// LOOKS_CDP_PORT), so no image library has to be installed: the app only gets the finished
// JPG / PNG files, which are cheap to draw on slow phones (one bitmap, no SVG per frame).
// Everything random comes from a seeded generator: the same script gives the same pictures
// (the bytes may differ slightly between Chrome versions). Chrome: CHROME_PATH, or its usual place.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'assets', 'images', 'looks');
const PORT = Number(process.env.LOOKS_CDP_PORT ?? 9336);
/** Optional: only the pictures whose names contain this (e.g. `table-`), the others are left alone. */
const only = process.argv[2];

const CHROMES = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
].filter(Boolean);

/**
 * The app logo's strokes (src/components/icons/AppLogo.tsx, the source of truth) as a plain SVG
 * string, so the card back shows the same lettering.
 */
function logoSvg(color) {
    const source = fs.readFileSync(path.join(here, '..', 'src', 'components', 'icons', 'AppLogo.tsx'), 'utf8');
    const viewBox = source.match(/viewBox="([^"]+)"/)[1];
    const widths = { thick: 16, thin: 12 };
    const shapes = [...source.matchAll(/<(Line|Polyline|Rect) \{\.\.\.(thick|thin)\} ([^/]+)\/>/g)].map(
        ([, tag, weight, attributes]) =>
            `<${tag.toLowerCase()} ${attributes.trim()} stroke="${color}" stroke-width="${widths[weight]}" fill="none" stroke-miterlimit="10"/>`,
    );
    if (shapes.length < 10) throw new Error('AppLogo.tsx changed: update logoSvg in generate-looks.mjs');
    return { viewBox, body: shapes.join('') };
}

/**
 * The lattice backs' colours and the card's paper / edge, read from src/components/cards/palette.ts
 * (the source of truth: BACK_COLORS names the backs, CARD_COLORS has the paper and its edge).
 */
function latticeColors() {
    const source = fs.readFileSync(path.join(here, '..', 'src', 'components', 'cards', 'palette.ts'), 'utf8');
    const block = name => {
        const start = source.indexOf(`export const ${name} = {`);
        return source.slice(start, source.indexOf('} as const;', start));
    };
    const card = block('CARD_COLORS');
    const face = card.match(/\bface: '(#[0-9a-f]{6})'/i)?.[1];
    const edge = card.match(/\bedge: '(#[0-9a-f]{6})'/i)?.[1];
    const backs = Object.fromEntries(
        [...block('BACK_COLORS').matchAll(/(\w+): \{ field: '(#[0-9a-f]{6})', line: '(#[0-9a-f]{6})' \}/gi)].map(([, id, field, line]) => [id, { field, line }]),
    );
    if (!face || !edge || Object.keys(backs).length < 4) throw new Error('palette.ts changed: update latticeColors in generate-looks.mjs');
    return { face, edge, backs };
}

// ---- PNG -----------------------------------------------------------------------------------

/** CRC-32 of a PNG chunk's type and data. */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
function crc32(bytes) {
    let c = 0xffffffff;
    for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
}

/**
 * RGBA pixels as a small PNG (truecolour with alpha). Canvas's own PNGs are barely compressed:
 * here each row gets the filter with the smallest sum of (signed) bytes, the usual heuristic,
 * and the strongest deflate. A lattice back: about 7 KB.
 */
function encodePng(width, height, rgba) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8; // bit depth
    header[9] = 6; // RGBA
    const stride = width * 4;
    const rows = Buffer.alloc((stride + 1) * height);
    const candidate = Buffer.alloc(stride);
    for (let y = 0; y < height; y++) {
        const line = rgba.subarray(y * stride, (y + 1) * stride);
        const prev = y ? rgba.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
        let best = Infinity;
        for (let filter = 0; filter < 5; filter++) {
            let sum = 0;
            for (let i = 0; i < stride; i++) {
                const a = i >= 4 ? line[i - 4] : 0;
                const b = prev[i];
                const c = i >= 4 ? prev[i - 4] : 0;
                const p = a + b - c;
                const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
                const value = (line[i] - [0, a, b, (a + b) >> 1, paeth][filter]) & 0xff;
                candidate[i] = value;
                sum += value < 128 ? value : 256 - value;
            }
            if (sum < best) {
                best = sum;
                rows[y * (stride + 1)] = filter;
                candidate.copy(rows, y * (stride + 1) + 1);
            }
        }
    }
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const data = zlib.deflateSync(rows, { level: 9, memLevel: 9 });
    return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', data), chunk('IEND', Buffer.alloc(0))]);
}

// ---- Drawing (runs in the page) ---------------------------------------------------------

/** Every picture, drawn in the page: `{ name: dataUrl }`. */
async function drawAll({ logo, colors }) {
    /** A seeded random generator (mulberry32): the same pictures every run. */
    const seeded = seed => () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const canvasOf = (width, height) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return [canvas, canvas.getContext('2d')];
    };
    /** Adds grain: each pixel's brightness moves by up to ±amount. */
    const grain = (ctx, width, height, amount, random) => {
        const image = ctx.getImageData(0, 0, width, height);
        const data = image.data;
        for (let i = 0; i < data.length; i += 4) {
            const n = (random() - 0.5) * 2 * amount;
            data[i] += n;
            data[i + 1] += n;
            data[i + 2] += n;
        }
        ctx.putImageData(image, 0, 0);
    };
    /** Soft blotches: a small random image blown up (smoothly), laid over at `alpha`. */
    const mottle = (ctx, width, height, cells, alpha, random) => {
        const [small, sctx] = canvasOf(cells, Math.max(2, Math.round((cells * height) / width)));
        const image = sctx.createImageData(small.width, small.height);
        for (let i = 0; i < image.data.length; i += 4) {
            const v = random() < 0.5 ? 0 : 255;
            image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
            image.data[i + 3] = Math.round(random() * 255 * alpha);
        }
        sctx.putImageData(image, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(small, 0, 0, width, height);
    };

    /**
     * Card-room baize: green felt with fibres and soft blotches (the shaped table draws its rail).
     * Returns the canvas.
     */
    const felt = (width, height, seed) => {
        const random = seeded(seed);
        const [canvas, ctx] = canvasOf(width, height);
        ctx.fillStyle = '#25693f';
        ctx.fillRect(0, 0, width, height);
        mottle(ctx, width, height, 40, 0.045, random);
        // Fibres: many short strokes, a little lighter or darker than the felt.
        for (let i = 0; i < (width * height) / 40; i++) {
            const x = random() * width;
            const y = random() * height;
            const angle = random() * Math.PI;
            const length = 1.5 + random() * 4;
            ctx.strokeStyle = random() < 0.5 ? `rgba(190, 235, 200, ${0.04 + random() * 0.06})` : `rgba(5, 30, 15, ${0.05 + random() * 0.07})`;
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
            ctx.stroke();
        }
        grain(ctx, width, height, 7, random);
        return canvas;
    };

    /**
     * Kitchen oilcloth: a pale red-and-white gingham (two crossing bands make the darker squares)
     * with faint weave lines, a slight gloss and print grain. Kept soft on purpose: the cards and
     * backs must stand out on it (the first version's deep reds and bright flowers drowned them).
     * `flowers`: small white flowers on every other darker square (the flowered look), kept small
     * and faint for the same reason. An even pattern: the shaped table cuts its cloth from it.
     * Returns the canvas.
     */
    const oilcloth = (width, height, seed, { flowers = false } = {}) => {
        const random = seeded(seed);
        const [canvas, ctx] = canvasOf(width, height);
        const cell = Math.round(Math.max(width, height) / 56);
        ctx.fillStyle = '#faf6ee';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = 'rgba(214, 84, 82, 0.30)';
        for (let x = 0; x < width; x += cell * 2) ctx.fillRect(x, 0, cell, height);
        for (let y = 0; y < height; y += cell * 2) ctx.fillRect(0, y, width, cell);
        // Fine weave lines inside the bands (printed oilcloth imitates woven gingham).
        ctx.strokeStyle = 'rgba(170, 40, 40, 0.07)';
        ctx.lineWidth = 1;
        for (let x = 0; x < width; x += 3) {
            if (Math.floor(x / cell) % 2) continue;
            ctx.beginPath();
            ctx.moveTo(x + 0.5, 0);
            ctx.lineTo(x + 0.5, height);
            ctx.stroke();
        }
        for (let y = 0; y < height; y += 3) {
            if (Math.floor(y / cell) % 2) continue;
            ctx.beginPath();
            ctx.moveTo(0, y + 0.5);
            ctx.lineTo(width, y + 0.5);
            ctx.stroke();
        }
        if (flowers) {
            // A five-petal flower on every other darker square (staggered rows). Before the gloss
            // and grain, so they lie in the print like the checks. No random numbers here, so the
            // grain matches the plain cloth's for the same seed.
            const flower = (cx, cy, r) => {
                ctx.fillStyle = 'rgba(255, 253, 248, 0.82)';
                for (let p = 0; p < 5; p++) {
                    const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
                    ctx.beginPath();
                    ctx.arc(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.34, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.fillStyle = 'rgba(236, 190, 92, 0.75)';
                ctx.beginPath();
                ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
                ctx.fill();
            };
            for (let row = 0; row * cell * 2 < height + cell; row++) {
                for (let col = 0; col * cell * 2 < width + cell; col++) {
                    if ((row + col) % 2) continue;
                    flower(col * cell * 2 + cell / 2, row * cell * 2 + cell / 2, cell * 0.36);
                }
            }
        }
        // Gloss: a broad, faint light from the top left.
        const gloss = ctx.createLinearGradient(0, 0, width, height);
        gloss.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
        gloss.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
        gloss.addColorStop(1, 'rgba(0, 0, 0, 0.06)');
        ctx.fillStyle = gloss;
        ctx.fillRect(0, 0, width, height);
        grain(ctx, width, height, 5, random);
        return canvas;
    };

    /**
     * An old pub table's top, `long` x `short`: worn brown planks along its long side (always
     * drawn lengthwise: the shaped table turns its whole picture for portrait), with soft grain, a
     * few knots, dark seams and butt joints, scratches and faint rings left by glasses. The grain
     * is kept low in contrast on purpose: cards, the dark backs and the name pills must stay easy
     * to see on it. Returns the canvas.
     */
    const pubWood = (long, short, seed) => {
        const random = seeded(seed);
        const [canvas, ctx] = canvasOf(long, short);

        // Smooth value noise on a seeded lattice (no library in the page): fbm of a few octaves.
        const lattice = Float32Array.from({ length: 256 * 256 }, () => random());
        const smooth = t => t * t * (3 - 2 * t);
        const noise = (x, y) => {
            const xi = Math.floor(x);
            const yi = Math.floor(y);
            const fx = smooth(x - xi);
            const fy = smooth(y - yi);
            const at = (i, j) => lattice[((j & 255) << 8) | (i & 255)];
            const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * fx;
            const bottom = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * fx;
            return top + (bottom - top) * fy;
        };
        const fbm = (x, y) => (noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.17) - 0.5;

        // Planks across the short side, a little uneven in width, each its own brown; some are
        // two boards meeting at a butt joint (staggered, so the table doesn't read as stripes).
        const count = 6;
        const planks = [];
        let edge = 0;
        for (let i = 0; i < count; i++) {
            const size = i === count - 1 ? short - edge : Math.round((short / count) * (0.9 + random() * 0.2));
            const tone = 0.86 + random() * 0.28;
            const joint = random() < 0.5 ? Math.round(long * (0.18 + random() * 0.64)) : null;
            planks.push({
                top: edge,
                size,
                base: [98 * tone, 66 * tone, 44 * tone],
                // The grain's own course per board (and per piece, either side of a joint).
                offset: [random() * 1000, random() * 1000],
                period: 13 + random() * 7,
                // A gentle arch (flat-sawn "cathedral" grain) on some boards, none on others.
                arch: random() < 0.6 ? (random() - 0.5) * 0.9 : 0,
                archAt: long * (0.2 + random() * 0.6),
                joint,
            });
            edge += size;
        }
        // A few knots, each in a board, not on its edge or a joint.
        const knots = [];
        while (knots.length < 4) {
            const plank = planks[Math.floor(random() * count)];
            const knot = {
                plank,
                x: long * (0.08 + random() * 0.84),
                y: plank.top + plank.size * (0.3 + random() * 0.4),
                r: 7 + random() * 6,
            };
            // A knot by a joint would sit among its nails: draw another.
            if (plank.joint === null || Math.abs(knot.x - plank.joint) > 70) knots.push(knot);
        }

        const image = ctx.createImageData(long, short);
        const data = image.data;
        for (const plank of planks) {
            const own = knots.filter(knot => knot.plank === plank);
            for (let y = plank.top; y < plank.top + plank.size; y++) {
                const local = y - plank.top;
                for (let x = 0; x < long; x++) {
                    const piece = plank.joint !== null && x >= plank.joint ? 1 : 0;
                    const ox = plank.offset[piece];
                    // Where the grain lines run: across the board, warped by slow noise, arched.
                    const along = (x - plank.archAt) / long;
                    let g = local + fbm(ox + x / 300, local / 50) * 38 + plank.arch * along * along * long * 0.35;
                    // Knots: the lines fold into eyes around them (a non-monotonic bend).
                    for (const knot of own) {
                        const dx = (x - knot.x) / (knot.r * 4.5);
                        const dy = y - knot.y;
                        g -= knot.r * 2.2 * Math.exp(-dx * dx) * Math.tanh(dy / (knot.r * 1.1));
                    }
                    // Rings of uneven width (a slow wobble in the count), each a soft darker band
                    // (latewood) fading into the lighter earlywood, never a ruled line.
                    const rings = g / plank.period + fbm(ox + 3 + x / 400, g / 60) * 1.6;
                    const ring = rings - Math.floor(rings);
                    const late = Math.max(0, 1 - Math.abs(ring - 0.8) / 0.22);
                    const strength = 0.55 + noise(ox + x / 300, Math.floor(rings) * 0.37) * 0.6;
                    // Pores: long thin streaks along the board.
                    const pore = noise(ox + x / 55, local / 1.6) - 0.5;
                    // Broad lighter and darker streaks that follow the grain (figure).
                    const figure = noise(ox + 11 + x / 380, g / 26) - 0.5;
                    // Slow tone changes along the board (old wood, not a print).
                    const drift = fbm(ox * 0.3 + x / 500, local / 160 + 7);
                    let light = 1 + drift * 0.16 + figure * 0.12 - late * late * (3 - 2 * late) * 0.13 * strength + pore * 0.06;
                    for (const knot of own) {
                        const kx = (x - knot.x) / 1.6;
                        const ky = y - knot.y;
                        const d = Math.sqrt(kx * kx + ky * ky) / knot.r;
                        // The knot itself: a dark core with a crisp rim, a softer shadow around it.
                        if (d < 1.8) {
                            const core = Math.max(0, Math.min(1, (1 - d) / 0.25));
                            const halo = 1 - d / 1.8;
                            light *= 1 - 0.3 * core - 0.2 * halo * halo - (d > 1 && d < 1.15 ? 0.07 : 0);
                        }
                    }
                    // The boards' worn, rounded edges hold a little more dirt.
                    light *= 1 - 0.12 * Math.exp(-Math.min(local, plank.size - 1 - local) / 5);
                    const i = (y * long + x) * 4;
                    data[i] = plank.base[0] * light;
                    data[i + 1] = plank.base[1] * light;
                    data[i + 2] = plank.base[2] * light;
                    data[i + 3] = 255;
                }
            }
        }
        ctx.putImageData(image, 0, 0);

        // Wear: lighter, polished patches where elbows and glasses slide; grime toward the seams.
        ctx.globalCompositeOperation = 'soft-light';
        mottle(ctx, long, short, 8, 0.1, random);
        ctx.globalCompositeOperation = 'source-over';
        // The seams: a dark gap with a faint lit edge below it; joints across a board, with two nails.
        for (const plank of planks) {
            if (plank.top > 0) {
                const shade = ctx.createLinearGradient(0, plank.top - 6, 0, plank.top + 6);
                shade.addColorStop(0, 'rgba(25, 12, 4, 0)');
                shade.addColorStop(0.5, 'rgba(25, 12, 4, 0.22)');
                shade.addColorStop(1, 'rgba(25, 12, 4, 0)');
                ctx.fillStyle = shade;
                ctx.fillRect(0, plank.top - 6, long, 12);
                ctx.fillStyle = 'rgba(18, 9, 3, 0.8)';
                ctx.fillRect(0, plank.top - 1, long, 2.5);
                ctx.fillStyle = 'rgba(190, 140, 95, 0.16)';
                ctx.fillRect(0, plank.top + 1.5, long, 1);
            }
            if (plank.joint !== null) {
                ctx.fillStyle = 'rgba(18, 9, 3, 0.75)';
                ctx.fillRect(plank.joint - 1, plank.top, 2, plank.size);
                ctx.fillStyle = 'rgba(190, 140, 95, 0.14)';
                ctx.fillRect(plank.joint + 1, plank.top, 1, plank.size);
                for (const side of [-1, 1]) {
                    for (const at of [0.28, 0.72]) {
                        ctx.fillStyle = 'rgba(28, 22, 18, 0.7)';
                        ctx.beginPath();
                        ctx.arc(plank.joint + side * 9, plank.top + plank.size * at, 2.2, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
        }
        // Scratches: short, faint, mostly along the grain.
        for (let i = 0; i < 90; i++) {
            const x = random() * long;
            const y = random() * short;
            const angle = (random() - 0.5) * (random() < 0.8 ? 0.5 : 3);
            const length = 12 + random() * 60;
            ctx.strokeStyle = random() < 0.7 ? `rgba(215, 170, 125, ${0.05 + random() * 0.08})` : `rgba(20, 10, 4, ${0.08 + random() * 0.08})`;
            ctx.lineWidth = 0.6 + random() * 0.8;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x + Math.cos(angle) * length * 0.5, y + Math.sin(angle) * length * 0.5 + (random() - 0.5) * 4, x + Math.cos(angle) * length, y + Math.sin(angle) * length);
            ctx.stroke();
        }
        // Rings left by wet glasses: faint and soaked in (blurred), often only part of a circle,
        // sometimes two overlapping, with a hint of the stain inside.
        ctx.filter = 'blur(1.4px)';
        for (let i = 0; i < 5; i++) {
            const x = long * (0.08 + random() * 0.84);
            const y = short * (0.1 + random() * 0.8);
            const r = short * (0.035 + random() * 0.02);
            for (let k = 0; k < (random() < 0.4 ? 2 : 1); k++) {
                const cx = x + k * r * 0.5;
                const cy = y + k * r * 0.3;
                const start = random() * Math.PI * 2;
                const sweep = Math.PI * (1.3 + random() * 0.7);
                ctx.fillStyle = 'rgba(30, 14, 4, 0.035)';
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = `rgba(30, 14, 4, ${0.14 + random() * 0.08})`;
                ctx.lineWidth = 2 + random() * 1.5;
                ctx.beginPath();
                ctx.arc(cx, cy, r, start, start + sweep);
                ctx.stroke();
            }
        }
        ctx.filter = 'none';
        // Two old cigarette burns (there is an ashtray on the table): a soft scorch, a darker core.
        for (let i = 0; i < 2; i++) {
            const x = long * (0.1 + random() * 0.8);
            const y = short * (0.1 + random() * 0.8);
            const angle = (random() - 0.5) * 0.8;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            ctx.filter = 'blur(2.5px)';
            ctx.fillStyle = 'rgba(32, 15, 5, 0.32)';
            ctx.beginPath();
            ctx.ellipse(0, 0, 17, 7, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.filter = 'blur(0.8px)';
            ctx.fillStyle = 'rgba(20, 9, 3, 0.4)';
            ctx.beginPath();
            ctx.ellipse(2, 0, 10, 3, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        ctx.filter = 'none';
        // Old varnish: a faint warm sheen from the top left, a little darker far from it.
        const sheen = ctx.createLinearGradient(0, 0, long, short);
        sheen.addColorStop(0, 'rgba(255, 220, 170, 0.07)');
        sheen.addColorStop(0.55, 'rgba(255, 220, 170, 0)');
        sheen.addColorStop(1, 'rgba(10, 4, 0, 0.1)');
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, long, short);
        grain(ctx, long, short, 3, random);
        return canvas;
    };

    // ---- Shaped tables -----------------------------------------------------------------------
    //
    // Every look is drawn like the garden photo: a table with its own shape seen from above,
    // a soft shadow under it and calm, darker surroundings, so the table reads as the play area.
    // The table covers the screen as the garden table does in its photo (measured from
    // assets/images/table.jpg: an n = 4 superellipse, centre at 50% / 48.5%, half sizes 46.2% of
    // the width and 44.1% of the height). Drawn lengthwise, then turned a quarter clockwise for
    // portrait, like the garden's portrait photo.

    /** The garden table's box in a landscape picture of `long` x `short`. */
    const tableBox = (long, short) => ({ cx: long * 0.5, cy: short * 0.485, a: long * 0.4623, b: short * 0.441 });

    /** A superellipse path (|x/a|^n + |y/b|^n = 1): the garden table's rounded-rectangle-ish outline. */
    const superellipse = (ctx, cx, cy, a, b, n = 4, wave = () => 0) => {
        ctx.beginPath();
        const steps = 720;
        for (let i = 0; i <= steps; i++) {
            const t = (i / steps) * Math.PI * 2;
            const c = Math.cos(t);
            const s = Math.sin(t);
            const w = wave(t);
            const x = cx + (a + w) * Math.sign(c) * Math.abs(c) ** (2 / n);
            const y = cy + (b + w) * Math.sign(s) * Math.abs(s) ** (2 / n);
            if (i) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
        }
        ctx.closePath();
    };

    /**
     * The outline of each table, `inset` pixels inside its edge (rims and bands are drawn as
     * outlines at growing insets).
     */
    const outlines = {
        // A folding poker table top: a long rectangle with big rounded corners (the radius 17% of
        // its short side). Not a racetrack: its round ends would cut into the seats at the corners.
        poker: ({ cx, cy, a, b }) => inset => (ctx => {
            ctx.beginPath();
            ctx.roundRect(cx - a + inset, cy - b + inset, 2 * (a - inset), 2 * (b - inset), Math.max(0, 2 * b * 0.17 - inset));
        }),
        // The garden table's own shape.
        garden: ({ cx, cy, a, b }) => inset => (ctx => superellipse(ctx, cx, cy, a - inset, b - inset)),
        // A pub table: square corners (barely softened).
        rectangle: ({ cx, cy, a, b }) => inset => (ctx => {
            ctx.beginPath();
            ctx.roundRect(cx - a + inset, cy - b + inset, 2 * (a - inset), 2 * (b - inset), Math.max(0, 3 - inset));
        }),
    };

    /** A soft shadow under the table: a wide faint one and a tighter contact shadow, toward the bottom right. */
    const tableShadow = (ctx, outline, short) => {
        for (const [blur, dx, dy, alpha] of [
            [short * 0.035, short * 0.012, short * 0.022, 0.55],
            [short * 0.008, short * 0.003, short * 0.006, 0.45],
        ]) {
            ctx.save();
            ctx.filter = `blur(${blur}px)`;
            ctx.translate(dx, dy);
            ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
            outline(0)(ctx);
            ctx.fill();
            ctx.restore();
        }
    };

    /** The surroundings fade darker toward the screen's edges (the lamp lights the table). */
    const vignette = (ctx, width, height, alpha) => {
        const gradient = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.3, width / 2, height / 2, Math.hypot(width, height) / 2);
        gradient.addColorStop(0, 'rgba(0, 0, 0, 0)');
        gradient.addColorStop(1, `rgba(0, 0, 0, ${alpha})`);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);
    };

    /** A card room's carpet: dark wine red with a faint diamond weave. */
    const carpet = (ctx, width, height, random) => {
        ctx.fillStyle = '#3a181d';
        ctx.fillRect(0, 0, width, height);
        const step = Math.round(height / 14);
        ctx.strokeStyle = 'rgba(214, 160, 110, 0.06)';
        ctx.lineWidth = 2;
        for (let k = -height; k < width + height; k += step) {
            ctx.beginPath();
            ctx.moveTo(k, 0);
            ctx.lineTo(k + height, height);
            ctx.moveTo(k, height);
            ctx.lineTo(k + height, 0);
            ctx.stroke();
        }
        // A small dot in every diamond.
        ctx.fillStyle = 'rgba(214, 160, 110, 0.07)';
        for (let x = step / 2; x < width + step; x += step) {
            for (let y = 0; y < height + step; y += step) {
                ctx.beginPath();
                ctx.arc(x + (Math.round(y / step) % 2 ? step / 2 : 0) - step / 2, y, step * 0.08, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        mottle(ctx, width, height, 24, 0.05, random);
        grain(ctx, width, height, 9, random);
        vignette(ctx, width, height, 0.45);
    };

    /** A kitchen floor: muted blue-grey tiles in a soft check, grey grout (the plain oilcloth's). */
    const kitchenTiles = (ctx, width, height, random) => {
        const tile = Math.round(height / 7.5);
        const grout = 3;
        ctx.fillStyle = '#2b2f31';
        ctx.fillRect(0, 0, width, height);
        const ox = Math.round((width / 2) % tile);
        const oy = Math.round((height / 2) % tile);
        for (let x = ox - tile; x < width; x += tile) {
            for (let y = oy - tile; y < height; y += tile) {
                const dark = (Math.round((x - ox) / tile) + Math.round((y - oy) / tile)) % 2 !== 0;
                const v = 1 + (random() - 0.5) * 0.08;
                const [r, g, b] = dark ? [74, 81, 86] : [96, 103, 106];
                ctx.fillStyle = `rgb(${r * v}, ${g * v}, ${b * v})`;
                ctx.fillRect(x + grout / 2, y + grout / 2, tile - grout, tile - grout);
                // A faint glaze highlight on each tile's top-left.
                const gloss = ctx.createLinearGradient(x, y, x + tile, y + tile);
                gloss.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
                gloss.addColorStop(1, 'rgba(0, 0, 0, 0.05)');
                ctx.fillStyle = gloss;
                ctx.fillRect(x + grout / 2, y + grout / 2, tile - grout, tile - grout);
            }
        }
        mottle(ctx, width, height, 20, 0.04, random);
        grain(ctx, width, height, 5, random);
        vignette(ctx, width, height, 0.5);
    };

    /**
     * A Dutch kitchen floor (the game is the Holland Pub): Delft-style hand-painted tiles, one
     * loose cobalt motif on each cream tile (a tulip, a bouquet, a bird on a branch, a sailing
     * boat, a windmill) with small sprigs in the corners, thin grey grout. Our own simple motifs,
     * drawn as brush strokes (a faint wash under a firmer line). Kept calm on purpose: faded blue,
     * tiles much bigger than the oilcloth's checks, the whole floor dimmed and darker toward the
     * screen's edges, so the table stays the bright thing to look at. `portrait`: the picture is
     * turned a quarter clockwise afterwards, so the motifs are drawn turned back (upright on screen).
     */
    const delftTiles = (ctx, width, height, random, { portrait = false } = {}) => {
        const tile = Math.round(height / 6);
        const grout = 3;
        ctx.fillStyle = '#a3a39e';
        ctx.fillRect(0, 0, width, height);
        // A brush stroke along `points` ([x, y] in the motif's units, a smooth curve through them):
        // a wide, pale wash and the firmer line over it, a little thicker where the brush presses.
        const stroke = (points, size, ink) => {
            const path = () => {
                ctx.beginPath();
                ctx.moveTo(...points[0]);
                for (let i = 1; i < points.length - 1; i++) {
                    const [x, y] = points[i];
                    const [nx, ny] = points[i + 1];
                    ctx.quadraticCurveTo(x, y, i === points.length - 2 ? nx : (x + nx) / 2, i === points.length - 2 ? ny : (y + ny) / 2);
                }
                if (points.length === 2) ctx.lineTo(...points[1]);
            };
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = `rgba(70, 110, 185, ${ink * 0.3})`;
            ctx.lineWidth = size * 3.4;
            path();
            ctx.stroke();
            ctx.strokeStyle = `rgba(38, 76, 160, ${ink})`;
            ctx.lineWidth = size * 1.5;
            path();
            ctx.stroke();
        };
        // A filled blot (petals, the sail, the bird's body): a wash with a darker rim.
        const blot = (points, ink) => {
            ctx.beginPath();
            ctx.moveTo(...points[0]);
            for (let i = 1; i < points.length; i++) {
                const [x, y] = points[i];
                const [nx, ny] = points[(i + 1) % points.length];
                ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
            }
            ctx.closePath();
            ctx.fillStyle = `rgba(70, 110, 185, ${ink * 0.5})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(38, 76, 160, ${ink * 0.8})`;
            ctx.lineWidth = 0.05;
            ctx.stroke();
        };
        // The motifs, in units of about half a tile around its middle (y down).
        const motifs = [
            // A tulip: a cup of three petals on a curved stem, two long leaves.
            ink => {
                stroke([[0.02, 0.78], [-0.06, 0.3], [0, -0.12]], 0.05, ink);
                blot([[-0.3, 0.12], [-0.42, -0.45], [-0.12, -0.2], [0, -0.62], [0.12, -0.2], [0.42, -0.45], [0.3, 0.12], [0, 0.04]], ink);
                blot([[0, 0.72], [-0.46, 0.3], [-0.5, -0.02], [-0.18, 0.36]], ink * 0.8);
                blot([[0.02, 0.7], [0.4, 0.42], [0.46, 0.12], [0.16, 0.4]], ink * 0.8);
            },
            // A bouquet: three round flowers on stems, gathered at the bottom, a bow.
            ink => {
                for (const [x, y] of [[-0.36, -0.3], [0.05, -0.55], [0.38, -0.22]]) {
                    stroke([[0, 0.7], [x * 0.5, 0.1], [x, y]], 0.04, ink);
                    for (let p = 0; p < 5; p++) {
                        const a = (p / 5) * Math.PI * 2;
                        blot([[x, y], [x + Math.cos(a - 0.4) * 0.2, y + Math.sin(a - 0.4) * 0.2], [x + Math.cos(a) * 0.25, y + Math.sin(a) * 0.25], [x + Math.cos(a + 0.4) * 0.2, y + Math.sin(a + 0.4) * 0.2]], ink * 0.75);
                    }
                }
                stroke([[-0.2, 0.52], [0, 0.42], [0.2, 0.52]], 0.04, ink);
                blot([[-0.2, 0.1], [-0.5, -0.02], [-0.3, 0.26]], ink * 0.7);
            },
            // A bird on a branch: a round body, a wing stroke, a long tail, a few leaves.
            ink => {
                stroke([[-0.75, 0.5], [-0.1, 0.3], [0.7, 0.42]], 0.05, ink);
                blot([[-0.48, 0.0], [-0.35, -0.36], [0.05, -0.38], [0.35, -0.1], [0.3, 0.2], [-0.15, 0.24]], ink);
                stroke([[-0.3, -0.08], [-0.02, -0.22], [0.22, -0.06]], 0.045, ink);
                stroke([[0.3, 0.0], [0.6, -0.05], [0.8, -0.2]], 0.05, ink);
                stroke([[-0.47, -0.22], [-0.62, -0.18]], 0.04, ink);
                for (const x of [-0.5, 0.15, 0.48]) blot([[x, 0.44], [x + 0.12, 0.62], [x + 0.22, 0.48]], ink * 0.7);
            },
            // A sailing boat on the water: a curved hull, a mast, two sails, wavy lines.
            ink => {
                blot([[-0.55, 0.22], [0, 0.38], [0.55, 0.2], [0.42, 0.4], [-0.4, 0.42]], ink);
                stroke([[0.0, 0.25], [0.0, -0.7]], 0.045, ink);
                blot([[0.05, -0.64], [0.48, 0.12], [0.05, 0.14]], ink * 0.8);
                blot([[-0.05, -0.48], [-0.4, 0.12], [-0.05, 0.12]], ink * 0.65);
                stroke([[-0.75, 0.58], [-0.4, 0.5], [-0.05, 0.6], [0.3, 0.52], [0.7, 0.6]], 0.035, ink);
                stroke([[-0.45, 0.72], [-0.15, 0.66], [0.2, 0.74]], 0.03, ink * 0.7);
            },
            // A windmill: a tapering tower with a door, four crossed sails, a line of land.
            ink => {
                blot([[-0.2, 0.55], [-0.12, -0.15], [0.12, -0.15], [0.2, 0.55]], ink * 0.85);
                for (const a of [0.5, 2.07, 3.64, 5.21]) {
                    const [c, s] = [Math.cos(a), Math.sin(a)];
                    stroke([[0, -0.22], [c * 0.62, -0.22 + s * 0.62]], 0.04, ink);
                    blot([[c * 0.2 - s * 0.02, -0.22 + s * 0.2 + c * 0.02], [c * 0.6 - s * 0.12, -0.22 + s * 0.6 + c * 0.12], [c * 0.6, -0.22 + s * 0.6], [c * 0.2, -0.22 + s * 0.2]], ink * 0.6);
                }
                stroke([[-0.75, 0.56], [-0.2, 0.52], [0.4, 0.58], [0.75, 0.54]], 0.04, ink);
                stroke([[-0.04, 0.55], [-0.04, 0.38], [0.04, 0.38], [0.04, 0.55]], 0.03, ink);
            },
        ];
        // A small sprig in each corner: four tiles together make a little flower at each meeting.
        const corner = ink => {
            stroke([[0, 0], [0.16, 0.06], [0.26, 0.04]], 0.035, ink);
            stroke([[0, 0], [0.06, 0.16], [0.04, 0.26]], 0.035, ink);
            blot([[0, 0], [0.14, 0.02], [0.13, 0.13], [0.02, 0.14]], ink * 0.7);
        };

        const ox = Math.round((width / 2) % tile);
        const oy = Math.round((height / 2) % tile);
        for (let x = ox - tile; x < width; x += tile) {
            for (let y = oy - tile; y < height; y += tile) {
                const inner = tile - grout;
                const x0 = x + grout / 2;
                const y0 = y + grout / 2;
                // Cream glaze, each tile a little different (hand-made).
                const v = 1 + (random() - 0.5) * 0.06;
                const warm = random() * 8;
                ctx.fillStyle = `rgb(${(236 + warm) * v}, ${(230 + warm * 0.5) * v}, ${(214 - warm) * v})`;
                ctx.fillRect(x0, y0, inner, inner);
                ctx.save();
                ctx.beginPath();
                ctx.rect(x0, y0, inner, inner);
                ctx.clip();
                const ink = 0.4 + random() * 0.18;
                const half = inner / 2;
                for (const [cx, cy, sx, sy] of [[x0, y0, 1, 1], [x0 + inner, y0, -1, 1], [x0, y0 + inner, 1, -1], [x0 + inner, y0 + inner, -1, -1]]) {
                    ctx.save();
                    ctx.translate(cx, cy);
                    ctx.scale(sx * half, sy * half);
                    corner(ink * 0.8);
                    ctx.restore();
                }
                ctx.save();
                ctx.translate(x0 + half, y0 + half);
                if (portrait) ctx.rotate(-Math.PI / 2);
                ctx.rotate((random() - 0.5) * 0.12);
                const scale = half * (0.7 + random() * 0.08);
                ctx.scale(scale, scale);
                motifs[Math.floor(random() * motifs.length)](ink);
                ctx.restore();
                // The glaze: a faint light on the top-left, the edges a little darker.
                const gloss = ctx.createLinearGradient(x0, y0, x0 + inner, y0 + inner);
                gloss.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
                gloss.addColorStop(1, 'rgba(0, 0, 0, 0.06)');
                ctx.fillStyle = gloss;
                ctx.fillRect(x0, y0, inner, inner);
                ctx.restore();
            }
        }
        mottle(ctx, width, height, 20, 0.05, random);
        grain(ctx, width, height, 5, random);
        // Dimmed (the lamp lights the table, not the floor), and darker toward the edges.
        ctx.fillStyle = 'rgba(40, 34, 28, 0.26)';
        ctx.fillRect(0, 0, width, height);
        vignette(ctx, width, height, 0.42);
    };

    /** An old pub's floor: dark, worn flagstones of uneven size in dark mortar. */
    const flagstones = (ctx, width, height, random) => {
        ctx.fillStyle = '#16130f';
        ctx.fillRect(0, 0, width, height);
        const gap = 4;
        for (let y = -height * 0.1; y < height; ) {
            const rowHeight = height * (0.15 + random() * 0.08);
            for (let x = -random() * height * 0.3; x < width; ) {
                const stoneWidth = height * (0.24 + random() * 0.22);
                const v = 0.8 + random() * 0.35;
                // Some stones a little browner, some greyer.
                const warm = random() * 6;
                const [r, g, b] = [(58 + warm) * v, (55 + warm * 0.4) * v, (52 - warm * 0.5) * v];
                ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
                ctx.beginPath();
                ctx.roundRect(x + gap / 2 + random() * 2, y + gap / 2 + random() * 2, stoneWidth - gap - random() * 3, rowHeight - gap - random() * 3, 4 + random() * 8);
                ctx.fill();
                // Worn edges: a faint light along the top left, darker toward the bottom right.
                const wear = ctx.createLinearGradient(x, y, x + stoneWidth, y + rowHeight);
                wear.addColorStop(0, 'rgba(255, 240, 220, 0.05)');
                wear.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
                ctx.fillStyle = wear;
                ctx.fill();
                x += stoneWidth;
            }
            y += rowHeight;
        }
        mottle(ctx, width, height, 36, 0.08, random);
        ctx.globalCompositeOperation = 'soft-light';
        mottle(ctx, width, height, 140, 0.12, random);
        ctx.globalCompositeOperation = 'source-over';
        grain(ctx, width, height, 9, random);
        vignette(ctx, width, height, 0.5);
    };

    /**
     * Strokes `outline` from `from` to `to` pixels inside the edge, each ring in the colour
     * `color(u)` (u: 0 at `from`, 1 at `to`): a rounded rim's shading, following the curve.
     */
    const rim = (ctx, outline, from, to, color) => {
        const rings = Math.max(8, Math.ceil(Math.abs(to - from)));
        ctx.lineWidth = (Math.abs(to - from) / rings) * 1.8;
        for (let k = 0; k < rings; k++) {
            const u = (k + 0.5) / rings;
            ctx.strokeStyle = color(u);
            outline(from + (to - from) * u)(ctx);
            ctx.stroke();
        }
    };

    /** A dark shadow inside `outline(inset)`, cast by the rim onto the table top. */
    const innerShadow = (ctx, outline, inset, size, color) => {
        ctx.save();
        outline(inset)(ctx);
        ctx.clip();
        ctx.filter = `blur(${size / 2}px)`;
        ctx.strokeStyle = color;
        ctx.lineWidth = size;
        outline(inset - size * 0.25)(ctx);
        ctx.stroke();
        ctx.restore();
    };

    const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
    const rgb = ([r, g, b], alpha = 1) => `rgba(${r}, ${g}, ${b}, ${alpha})`;

    /**
     * A poker table shaped like a folding poker top (a long rectangle with big rounded corners):
     * a padded black rail (shaded round, lit from the top left), a thin walnut trim, plain felt
     * inside with the rail's shadow, on a card room's wine-red carpet. Nothing printed on the felt
     * (no betting line or card boxes): the cards and seats are what lies on it.
     */
    const shapedFelt = (ctx, long, short, random, seed) => {
        const box = tableBox(long, short);
        const outline = outlines.poker(box);
        carpet(ctx, long, short, random);
        tableShadow(ctx, outline, short);
        const rail = short * 0.058;
        const trim = short * 0.014;
        // The padded rail: dark at both edges, a highlight a third of the way in.
        const dark = [12, 10, 10];
        const light = [66, 56, 52];
        rim(ctx, outline, 0, rail, u => rgb(u < 0.35 ? mix(dark, light, Math.sin((u / 0.35) * Math.PI / 2)) : mix(light, dark, (u - 0.35) / 0.65)));
        // The light falls from the top left: the far side of the rail is a little darker.
        ctx.save();
        outline(0)(ctx);
        ctx.clip();
        const side = ctx.createLinearGradient(box.cx - box.a, box.cy - box.b, box.cx + box.a, box.cy + box.b);
        side.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
        side.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
        ctx.fillStyle = side;
        ctx.fillRect(0, 0, long, short);
        ctx.restore();
        // The walnut trim between the rail and the felt.
        rim(ctx, outline, rail, rail + trim, u => rgb(mix([92, 56, 30], [58, 34, 17], u)));
        // The felt.
        const inset = rail + trim;
        ctx.save();
        outline(inset)(ctx);
        ctx.clip();
        ctx.drawImage(felt(Math.round(2 * box.a), Math.round(2 * box.b), seed), box.cx - box.a, box.cy - box.b);
        // A broad, faint light in the middle of the felt (the lamp above).
        const lamp = ctx.createRadialGradient(box.cx, box.cy, 0, box.cx, box.cy, box.a);
        lamp.addColorStop(0, 'rgba(255, 255, 230, 0.06)');
        lamp.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
        ctx.fillStyle = lamp;
        ctx.fillRect(0, 0, long, short);
        ctx.restore();
        innerShadow(ctx, outline, inset, short * 0.04, 'rgba(2, 16, 8, 0.75)');
        // The trim's dark edge against the felt.
        ctx.strokeStyle = 'rgba(8, 4, 2, 0.8)';
        ctx.lineWidth = 1.5;
        outline(inset)(ctx);
        ctx.stroke();
    };

    /**
     * A kitchen table in the garden table's shape, the oilcloth over it hanging a little over the
     * edge (a soft wavy hem, darker where it bends down, a light line along the table's edge): the
     * plain one on grey kitchen tiles (`kitchenTiles`, the owner's choice), the flowered one on
     * Delft-style tiles (`delftTiles`).
     */
    const shapedOilcloth = (ctx, long, short, random, seed, options) => {
        const box = tableBox(long, short);
        const outline = outlines.garden(box);
        if (options.flowers) delftTiles(ctx, long, short, random, options);
        else kitchenTiles(ctx, long, short, random);
        tableShadow(ctx, outline, short);
        const hang = short * 0.024;
        // The hem: soft folds, a few per side (their phase from the seed).
        const phase = random() * Math.PI * 2;
        const wave = t => -hang * 0.12 * (1 + Math.sin(t * 46 + phase) * 0.7 + Math.sin(t * 19 + phase * 2) * 0.3);
        const cloth = ctx2 => superellipse(ctx2, box.cx, box.cy, box.a, box.b, 4, wave);
        ctx.save();
        cloth(ctx);
        ctx.clip();
        ctx.drawImage(oilcloth(Math.round(2 * box.a), Math.round(2 * box.b), seed, options), box.cx - box.a, box.cy - box.b);
        // Where the cloth bends down over the edge it turns from the light: a darker band.
        ctx.filter = `blur(${hang * 0.35}px)`;
        ctx.strokeStyle = 'rgba(70, 30, 25, 0.42)';
        ctx.lineWidth = hang * 1.6;
        cloth(ctx);
        ctx.stroke();
        ctx.filter = 'none';
        // The table's edge under the cloth catches the light.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.5;
        outline(hang)(ctx);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(90, 40, 35, 0.18)';
        ctx.lineWidth = 1.5;
        outline(hang - 2.5)(ctx);
        ctx.stroke();
        ctx.restore();
    };

    /**
     * An old pub table: a rectangle with square corners, the worn planks running its length, a
     * chamfered edge (lit on the top and left, dark on the bottom and right), on dark flagstones.
     */
    const shapedPubWood = (ctx, long, short, random, seed) => {
        const box = tableBox(long, short);
        const outline = outlines.rectangle(box);
        flagstones(ctx, long, short, random);
        tableShadow(ctx, outline, short);
        const x0 = box.cx - box.a;
        const y0 = box.cy - box.b;
        const w = 2 * box.a;
        const h = 2 * box.b;
        ctx.drawImage(pubWood(Math.round(w), Math.round(h), seed), x0, y0);
        // The chamfer: four bevelled strips around the top.
        const c = short * 0.013;
        const strips = [
            ['rgba(255, 225, 180, 0.16)', [x0, y0], [x0 + w, y0], [x0 + w - c, y0 + c], [x0 + c, y0 + c]],
            ['rgba(255, 225, 180, 0.09)', [x0, y0], [x0 + c, y0 + c], [x0 + c, y0 + h - c], [x0, y0 + h]],
            ['rgba(15, 6, 2, 0.45)', [x0, y0 + h], [x0 + c, y0 + h - c], [x0 + w - c, y0 + h - c], [x0 + w, y0 + h]],
            ['rgba(15, 6, 2, 0.35)', [x0 + w, y0], [x0 + w, y0 + h], [x0 + w - c, y0 + h - c], [x0 + w - c, y0 + c]],
        ];
        for (const [color, ...points] of strips) {
            ctx.fillStyle = color;
            ctx.beginPath();
            points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.closePath();
            ctx.fill();
        }
        // The board ends at both short ends: end grain is darker.
        for (const x of [x0, x0 + w - c * 2.2]) {
            const end = ctx.createLinearGradient(x, 0, x + c * 2.2, 0);
            end.addColorStop(x === x0 ? 0 : 1, 'rgba(20, 8, 2, 0.28)');
            end.addColorStop(x === x0 ? 1 : 0, 'rgba(20, 8, 2, 0)');
            ctx.fillStyle = end;
            ctx.fillRect(x, y0, c * 2.2, h);
        }
        ctx.strokeStyle = 'rgba(10, 4, 1, 0.85)';
        ctx.lineWidth = 1.5;
        outline(0)(ctx);
        ctx.stroke();
    };

    /** One shaped table picture of `width` x `height` (portrait: drawn lengthwise, then turned; `draw` gets `portrait` in its options). */
    const shaped = (draw, width, height, seed, options) => {
        const random = seeded(seed);
        const portrait = height > width;
        const [long, short] = portrait ? [height, width] : [width, height];
        const [canvas, ctx] = canvasOf(long, short);
        draw(ctx, long, short, random, seed + 100, { ...options, portrait });
        if (!portrait) return canvas;
        const [turned, tctx] = canvasOf(width, height);
        tctx.translate(width, 0);
        tctx.rotate(Math.PI / 2);
        tctx.drawImage(canvas, 0, 0);
        return turned;
    };

    /**
     * The Holland Pub card back: the app's lettering in an oval on a slate field with a fine
     * lattice, inside the white paper border every back has (the same 240 x 336 card as the SVG
     * backs, drawn 1.25x for sharp small cards). Transparent outside the rounded card.
     */
    const hollandPubBack = async () => {
        const blue = '#93c5fd';
        const slate = '#374151';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="-120 -168 240 336">
            <defs>
                <pattern id="lattice" width="10" height="10" patternUnits="userSpaceOnUse">
                    <rect width="10" height="10" fill="${slate}"/>
                    <path d="M0 0L10 10M10 0L0 10" stroke="#4b5563" stroke-width="1"/>
                </pattern>
            </defs>
            <rect x="-119.5" y="-167.5" width="239" height="335" rx="12" fill="#ffffff" stroke="#b8bcc4" stroke-width="1.5"/>
            <rect x="-106" y="-154" width="212" height="308" rx="7" fill="url(#lattice)"/>
            <rect x="-99" y="-147" width="198" height="294" rx="4" fill="none" stroke="${blue}" stroke-width="2" stroke-opacity="0.8"/>
            <ellipse cx="0" cy="0" rx="84" ry="112" fill="#2b323d" stroke="${blue}" stroke-width="3"/>
            <ellipse cx="0" cy="0" rx="77" ry="105" fill="none" stroke="${blue}" stroke-width="1" stroke-opacity="0.7"/>
            <svg x="-62" y="-50" width="124" height="100" viewBox="${logo.viewBox}">${logo.body}</svg>
        </svg>`;
        const image = new Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await image.decode();
        const [canvas, ctx] = canvasOf(300, 420);
        ctx.drawImage(image, 0, 0);
        return canvas;
    };

    /**
     * A classic back: a fine diamond lattice in the back's field / line colours (12 x 12 cells:
     * diagonals both ways, a small diamond on each crossing), white border with the thin grey
     * edge, a thin inner line and the field's own stroke around the lattice. This drawing is the
     * source of truth (it replaced the app's SVG back, which drew the same for every card). The
     * same card and scale as the Holland Pub back; transparent outside the rounded card. Returns
     * its canvas.
     */
    const latticeBack = async ({ field, line }) => {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="-120 -168 240 336">
            <defs>
                <pattern id="lattice" x="0" y="0" width="12" height="12" patternUnits="userSpaceOnUse">
                    <rect width="12" height="12" fill="${field}"/>
                    <path d="M0 0L12 12M12 0L0 12" stroke="${line}" stroke-width="1.1" stroke-opacity="0.7"/>
                    <path d="M6 3.6L8.4 6L6 8.4L3.6 6Z" fill="${line}" fill-opacity="0.8"/>
                </pattern>
            </defs>
            <rect x="-119.5" y="-167.5" width="239" height="335" rx="12" fill="${colors.face}" stroke="${colors.edge}" stroke-width="1.5"/>
            <rect x="-106" y="-154" width="212" height="308" rx="7" fill="url(#lattice)"/>
            <rect x="-99" y="-147" width="198" height="294" rx="4" fill="none" stroke="${line}" stroke-width="2" stroke-opacity="0.9"/>
            <rect x="-106" y="-154" width="212" height="308" rx="7" fill="none" stroke="${field}" stroke-width="2.5"/>
        </svg>`;
        const image = new Image();
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await image.decode();
        const [canvas, ctx] = canvasOf(300, 420);
        ctx.drawImage(image, 0, 0);
        return canvas;
    };

    /** A canvas's raw RGBA pixels: Node writes the PNG (much smaller than canvas's own). */
    const pixelsOf = (canvas, bytes = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data) => {
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { width: canvas.width, height: canvas.height, rgba: btoa(binary) };
    };

    const jpeg = (canvas, quality = 0.8) => canvas.toDataURL('image/jpeg', quality);
    const backs = {};
    for (const [id, back] of Object.entries(colors.backs)) {
        const canvas = await latticeBack(back);
        backs[`back-${id}.png`] = pixelsOf(canvas);
    }
    const hollandPub = await hollandPubBack();

    // Kept in the page and fetched one by one: all of them in one DevTools reply got too big.
    window.looks = {
        // The felt a little finer: its fibres turn blocky at the default quality.
        'table-felt.jpg': jpeg(shaped(shapedFelt, 1200, 741, 41), 0.82),
        'table-felt-portrait.jpg': jpeg(shaped(shapedFelt, 741, 1200, 42), 0.82),
        'table-oilcloth.jpg': jpeg(shaped(shapedOilcloth, 1200, 741, 51)),
        'table-oilcloth-portrait.jpg': jpeg(shaped(shapedOilcloth, 741, 1200, 52)),
        'table-oilcloth-flowers.jpg': jpeg(shaped(shapedOilcloth, 1200, 741, 53, { flowers: true })),
        'table-oilcloth-flowers-portrait.jpg': jpeg(shaped(shapedOilcloth, 741, 1200, 54, { flowers: true })),
        'table-pubwood.jpg': jpeg(shaped(shapedPubWood, 1200, 741, 61)),
        'table-pubwood-portrait.jpg': jpeg(shaped(shapedPubWood, 741, 1200, 62)),
        'back-holland-pub.png': hollandPub.toDataURL('image/png'),
        ...backs,
    };
    return Object.keys(window.looks);
}

// ---- Chrome ------------------------------------------------------------------------------

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
    const chrome = CHROMES.find(candidate => fs.existsSync(candidate));
    if (!chrome) throw new Error('Chrome not found: set CHROME_PATH.');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'looks-chrome-'));
    const browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], {
        stdio: 'ignore',
    });
    try {
        let target;
        for (let i = 0; i < 50 && !target; i++) {
            await sleep(200);
            target = await fetch(`http://127.0.0.1:${PORT}/json/list`)
                .then(response => response.json())
                .then(list => list.find(entry => entry.type === 'page'))
                .catch(() => null);
        }
        if (!target) throw new Error(`Chrome did not open its DevTools port ${PORT}.`);
        const ws = new WebSocket(target.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
            ws.addEventListener('open', resolve);
            ws.addEventListener('error', reject);
        });
        let id = 0;
        const pending = new Map();
        ws.addEventListener('message', event => {
            const message = JSON.parse(event.data);
            pending.get(message.id)?.(message);
            pending.delete(message.id);
        });
        const send = (method, params) =>
            new Promise(resolve => {
                id += 1;
                pending.set(id, resolve);
                ws.send(JSON.stringify({ id, method, params }));
            });

        const args = { logo: logoSvg('#93c5fd'), colors: latticeColors() };
        const { result, exceptionDetails } = await send('Runtime.evaluate', {
            expression: `(${drawAll.toString()})(${JSON.stringify(args)})`,
            awaitPromise: true,
            returnByValue: true,
        }).then(message => message.result);
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        for (const name of result.value) {
            if (only && !name.includes(only)) continue;
            const picture = await send('Runtime.evaluate', { expression: `window.looks[${JSON.stringify(name)}]`, returnByValue: true }).then(
                message => message.result.result.value,
            );
            // A data URL (canvas's own JPG / PNG) or raw pixels (the lattice backs).
            const bytes =
                typeof picture === 'string'
                    ? Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64')
                    : encodePng(picture.width, picture.height, Buffer.from(picture.rgba, 'base64'));
            fs.mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true });
            fs.writeFileSync(path.join(OUT, name), bytes);
            console.log(`${name}: ${Math.round(bytes.length / 1024)} KB`);
        }
        ws.close();
    } finally {
        browser.kill();
        // Chrome may still hold its profile for a moment.
        await sleep(500);
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    }
}

await main();
