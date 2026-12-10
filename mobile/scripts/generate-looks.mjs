// Renders the looks' raster art (table textures, the Holland Pub card back) into
// assets/images/looks/. Run from mobile/:  node scripts/generate-looks.mjs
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

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'assets', 'images', 'looks');
const PORT = Number(process.env.LOOKS_CDP_PORT ?? 9336);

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

// ---- Drawing (runs in the page) ---------------------------------------------------------

/** Every picture, drawn in the page: `{ name: dataUrl }`. */
async function drawAll({ logo }) {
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
     * Card-room baize: green felt with fibres and soft blotches, darker toward a dark wooden rail
     * around the edge (a straight band with small corners: it may be stretched to the screen).
     */
    const felt = (width, height, seed) => {
        const random = seeded(seed);
        const [canvas, ctx] = canvasOf(width, height);
        const short = Math.min(width, height);
        const rail = Math.round(short * 0.034);
        const radius = Math.round(short * 0.05);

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

        // The felt darkens toward the rail (worn, in the rail's shadow): bands along each edge.
        const band = short * 0.16;
        const edges = [
            [0, rail, 0, rail + band],
            [0, height - rail, 0, height - rail - band],
            [rail, 0, rail + band, 0],
            [width - rail, 0, width - rail - band, 0],
        ];
        for (const [x0, y0, x1, y1] of edges) {
            const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
            gradient.addColorStop(0, 'rgba(4, 22, 12, 0.55)');
            gradient.addColorStop(1, 'rgba(4, 22, 12, 0)');
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, width, height);
        }

        // The rail: dark walnut with a lighter ridge and a few grain lines, over everything outside
        // the felt's rounded rectangle.
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.roundRect(rail, rail, width - 2 * rail, height - 2 * rail, radius);
        ctx.clip('evenodd');
        ctx.fillStyle = '#3a2314';
        ctx.fillRect(0, 0, width, height);
        for (let i = 0; i < 160; i++) {
            const horizontal = random() < 0.5;
            const offset = random() * rail;
            ctx.strokeStyle = `rgba(${random() < 0.5 ? '20, 10, 4' : '110, 70, 40'}, ${0.15 + random() * 0.2})`;
            ctx.lineWidth = 0.5 + random();
            ctx.beginPath();
            if (horizontal) {
                const start = random() * width;
                const y = random() < 0.5 ? offset : height - offset;
                ctx.moveTo(start, y);
                ctx.lineTo(start + 40 + random() * 120, y + (random() - 0.5));
            } else {
                const start = random() * height;
                const x = random() < 0.5 ? offset : width - offset;
                ctx.moveTo(x, start);
                ctx.lineTo(x + (random() - 0.5), start + 40 + random() * 120);
            }
            ctx.stroke();
        }
        // The ridge: a soft highlight along the middle of the rail.
        ctx.strokeStyle = 'rgba(160, 105, 60, 0.35)';
        ctx.lineWidth = rail * 0.3;
        ctx.beginPath();
        ctx.roundRect(rail * 0.5, rail * 0.5, width - rail, height - rail, radius + rail * 0.5);
        ctx.stroke();
        ctx.restore();
        // The rail's inner edge: a dark line where it meets the felt.
        ctx.strokeStyle = 'rgba(10, 5, 2, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(rail, rail, width - 2 * rail, height - 2 * rail, radius);
        ctx.stroke();
        return canvas.toDataURL('image/jpeg', 0.82);
    };

    /**
     * Kitchen oilcloth: red-and-white gingham (two crossing bands make the dark squares) with small
     * white flowers on the dark squares, a slight gloss and print grain. An even pattern with
     * round details: the app covers the screen with it (cut, never stretched).
     */
    const oilcloth = (width, height, seed) => {
        const random = seeded(seed);
        const [canvas, ctx] = canvasOf(width, height);
        const cell = Math.round(Math.max(width, height) / 56);
        ctx.fillStyle = '#f8f3e8';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = 'rgba(196, 40, 44, 0.55)';
        for (let x = 0; x < width; x += cell * 2) ctx.fillRect(x, 0, cell, height);
        for (let y = 0; y < height; y += cell * 2) ctx.fillRect(0, y, width, cell);
        // Fine weave lines inside the bands (printed oilcloth imitates woven gingham).
        ctx.strokeStyle = 'rgba(150, 20, 25, 0.12)';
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
        // A five-petal flower on every other dark square (staggered rows).
        const flower = (cx, cy, r) => {
            ctx.fillStyle = 'rgba(255, 252, 245, 0.95)';
            for (let p = 0; p < 5; p++) {
                const a = (p / 5) * Math.PI * 2 - Math.PI / 2;
                ctx.beginPath();
                ctx.arc(cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.36, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = '#f2b632';
            ctx.beginPath();
            ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
            ctx.fill();
        };
        for (let row = 0; row * cell * 2 < height + cell; row++) {
            for (let col = 0; col * cell * 2 < width + cell; col++) {
                if ((row + col) % 2) continue;
                flower(col * cell * 2 + cell / 2, row * cell * 2 + cell / 2, cell * 0.42);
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
        return canvas.toDataURL('image/jpeg', 0.8);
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
        return canvas.toDataURL('image/png');
    };

    return {
        'table-felt.jpg': felt(1012, 625, 11),
        'table-felt-portrait.jpg': felt(625, 1012, 12),
        'table-oilcloth.jpg': oilcloth(1200, 741, 21),
        'table-oilcloth-portrait.jpg': oilcloth(741, 1200, 22),
        'back-holland-pub.png': await hollandPubBack(),
    };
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

        const args = { logo: logoSvg('#93c5fd') };
        const { result, exceptionDetails } = await send('Runtime.evaluate', {
            expression: `(${drawAll.toString()})(${JSON.stringify(args)})`,
            awaitPromise: true,
            returnByValue: true,
        }).then(message => message.result);
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        fs.mkdirSync(OUT, { recursive: true });
        for (const [name, dataUrl] of Object.entries(result.value)) {
            const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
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
