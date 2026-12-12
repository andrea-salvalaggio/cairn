import { type Colors, type Config, resolveColors } from './config'
import { getTitleFont } from './fonts'
import { getDevice } from './devices'
import { buildModel, type Cell } from './model'

/** Layout constants in points. Dot size is fixed by design (docs/adr/0002-fixed-dot-size.md). */
export const LAYOUT = {
    pitch: 20,
    dot: 16,
    /** Centre of the whole block (title, counter, dots) as a fraction of the screen height:
     *  the middle of the free area between the clock and the Lock Screen buttons. Provisional. */
    blockCenter: 0.57,
    titleSize: 20,
    /** From the title baseline to the counter baseline. */
    counterGap: 22,
    counterSize: 13,
    /** From the counter baseline to the centre of the top row of dots. */
    dotsGap: 28,
} as const

export const FONT_FAMILY = 'Geist'

const n = (value: number) => Number(value.toFixed(2)).toString()

function escapeXml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Monochrome: the accent color belongs to the current stone alone. */
function fill(cell: Cell, colors: Colors): string {
    return cell.state === 'current' ? colors.accent : cell.state === 'future' ? colors.future : colors.past
}

/**
 * A stone: an equilateral triangle with sharp corners, its base on the row line.
 * Drawn around 0,0, then moved into place with translate().
 */
function stone(cx: number, cy: number, d: number, color: string): string {
    const base = d / 2
    const apex = base - d * Math.sqrt(3) / 2
    return `<path d="M${n(-d / 2)} ${n(base)}L${n(d / 2)} ${n(base)}L0 ${n(apex)}Z" transform="translate(${n(cx)} ${n(cy)})" fill="${color}"/>`
}

/**
 * Pure renderer: same config and same day always give the same SVG.
 * `today` is the user's calendar date (YYYY-MM-DD), resolved in their time zone by the caller.
 */
export function render(config: Config, today: string): string {
    const device = getDevice(config.device)
    const colors = resolveColors(config)
    const model = buildModel(config, today)
    const { width: W, height: H, scale } = device

    const pitch = Math.round(LAYOUT.pitch * scale)
    const dot = Math.round(LAYOUT.dot * scale)
    // Laid from the bottom up, left to right, every other row shifted half a pitch:
    // each stone rests between two below it, the same pile as the logo.
    const rows = Math.ceil(model.cells.length / model.columns)
    const stagger = rows > 1 ? pitch / 2 : 0
    const gridWidth = (model.columns - 1) * pitch + dot + stagger
    const x0 = Math.round((W - gridWidth) / 2) // left edge of the grid; the text aligns to it
    // The base row is placed so the whole block, from the title's cap height to the bottom of the base row, is centred.
    const above = (LAYOUT.titleSize * 0.75 + LAYOUT.counterGap + LAYOUT.dotsGap) * scale
    const base = Math.round(H * LAYOUT.blockCenter + (above + (rows - 1) * pitch - dot / 2) / 2)
    const top = base - (rows - 1) * pitch

    const cells = model.cells
        .map((cell, i) => {
            const row = Math.floor(i / model.columns)
            const cx = x0 + dot / 2 + (i % model.columns) * pitch + (row % 2) * stagger
            const cy = base - row * pitch
            return stone(cx, cy, dot, fill(cell, colors))
        })
        .join('')

    // Long titles shrink to fit the grid width instead of running past it.
    const font = getTitleFont(config.font)
    const titleSize = Math.min(LAYOUT.titleSize * scale * font.scale, gridWidth / (Math.max(1, model.title.length) * font.charEm))
    const counterSize = LAYOUT.counterSize * scale
    const text = (x: number, y: number, size: number, color: string, value: string, weight = 400, family = FONT_FAMILY, italic = false) =>
        `<text x="${n(x)}" y="${n(y)}" font-family="${family}, sans-serif" font-size="${n(size)}" font-weight="${weight}"${italic ? ' font-style="italic"' : ''} fill="${color}">${escapeXml(value)}</text>`

    const [lead, rest] = model.counter
    const counterY = top - LAYOUT.dotsGap * scale
    const titleY = counterY - LAYOUT.counterGap * scale

    return [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
        `<rect id="background" width="${W}" height="${H}" fill="${colors.bg}"/>`,
        `<g id="title">${text(x0, titleY, titleSize, colors.past, model.title, font.weight, font.family, font.italic)}</g>`,
        `<g id="counter">`,
        // The key number in the dots' color, its context in the label color: "64d left · 27%".
        `<text x="${n(x0)}" y="${n(counterY)}" font-family="${FONT_FAMILY}, sans-serif" font-size="${n(counterSize)}" font-weight="400" fill="${colors.past}">${escapeXml(lead)}`,
        rest === undefined ? '' : `<tspan fill="${colors.label}">\u00A0· ${escapeXml(rest)}</tspan>`, // no-break space: resvg drops a leading plain one,
        `</text>`,
        `</g>`,
        `<g id="dots">${cells}</g>`,
        `</svg>`,
    ].join('')
}
