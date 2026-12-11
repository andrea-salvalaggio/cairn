<script setup lang="ts">
import type { Device } from '@cairn/core'

/**
 * iPhone with a live Lock Screen. Every size is in iOS points (--u = 1pt on screen),
 * so the frame, island and clock keep real proportions on every model.
 */
// theme keys the wallpaper: a new theme crossfades, while color and date edits update in place.
// focus lights one part of the wallpaper and dims the rest: the pile of stones, the title with its counter, or the title alone.
const props = defineProps<{ device: Device, svg?: string, theme?: string, timeZone: string, now: Date, focus?: 'dots' | 'heading' | 'title' }>()

// Display corner radius in points per resolution group (measured values published for each model).
const CORNER: Record<string, number> = {
    'iphone-5.4': 44,
    'iphone-6.1-notch': 47.33,
    'iphone-6.1': 55,
    'iphone-6.3': 62,
    'iphone-6.5': 62,
    'iphone-6.7-notch': 53.33,
    'iphone-6.7': 55,
    'iphone-6.9': 62,
}

const width = computed(() => props.device.width / props.device.scale)
const island = computed(() => props.device.cutout === 'island')

// 24-hour clock with a leading zero (09:06), whatever the browser locale.
const time = computed(() =>
    new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: props.timeZone }).format(props.now))
// The large clock spaces the colon apart (dx in the template), so it needs the two halves.
const hours = computed(() => time.value.slice(0, 2))
const minutes = computed(() => time.value.slice(-2))

// The spotlight reads where the part sits in the rendered SVG, so it follows every theme, date and device.
const screen = useTemplateRef<HTMLElement>('screen')
// Fractions of the screen. With no focus the dimming fades out and the hole stays put, ready to glide to the next part.
const spot = ref({ left: 0, top: 0, right: 1, bottom: 1, on: false })
const FOCUS = { dots: ['#dots'], heading: ['#title', '#counter'], title: ['#title'] } as const
// Room around the part, in fractions of the screen width.
const PAD = 0.04
function aim() {
    // During a theme crossfade the incoming wallpaper is the last one.
    const svg = [...(screen.value?.querySelectorAll<SVGSVGElement>('.wallpaper svg') ?? [])].at(-1)
    const { width: W, height: H } = svg?.viewBox.baseVal ?? { width: 0, height: 0 }
    const boxes = props.focus && svg ? FOCUS[props.focus].map(id => svg.querySelector<SVGGraphicsElement>(id)?.getBBox()).filter(b => b?.width) : []
    if (!W || !boxes.length) return (spot.value = { ...spot.value, on: false })
    const padY = PAD * W / H
    spot.value = {
        left: Math.min(...boxes.map(b => b!.x)) / W - PAD,
        right: Math.max(...boxes.map(b => b!.x + b!.width)) / W + PAD,
        top: Math.min(...boxes.map(b => b!.y)) / H - padY,
        bottom: Math.max(...boxes.map(b => b!.y + b!.height)) / H + padY,
        on: true,
    }
}
watch(() => [props.focus, props.svg, props.device.id], () => nextTick(aim), { immediate: true, flush: 'post' })

// English like the rest of the site, whatever the browser locale: "Tuesday, November 17".

const date = computed(() =>
    new Intl.DateTimeFormat('en-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: props.timeZone }).format(props.now))
</script>

<template>
    <figure
        class="phone"
        :class="island ? 'is-island' : 'is-notch'"
        :style="{ '--w': width, '--h': device.height / device.scale, '--r': CORNER[device.id] ?? 55 }"
        :aria-label="`Lock Screen preview: ${date}, ${time}`"
    >
        <span v-if="island" class="key key--action" />
        <span class="key key--volume-up" />
        <span class="key key--volume-down" />
        <span class="key key--side" />

        <div ref="screen" class="screen">
            <Transition name="wallpaper">
                <div v-if="svg" :key="theme" class="wallpaper" v-html="svg" />
            </Transition>

            <div class="lock" aria-hidden="true">

                <div class="status">
                    <svg viewBox="0 0 18 12" class="status-icon"><rect x="0" y="7.5" width="3.4" height="4.5" rx="1.2" /><rect x="4.9" y="5" width="3.4" height="7" rx="1.2" /><rect x="9.8" y="2.5" width="3.4" height="9.5" rx="1.2" /><rect x="14.6" y="0" width="3.4" height="12" rx="1.2" opacity=".35" /></svg>
                    <span class="status-network">5G</span>
                    <!-- iOS battery: translucent body, level fill with a straight edge. -->
                    <svg viewBox="0 0 29 13" class="status-icon status-icon--battery"><rect width="26" height="13" rx="4" opacity=".35" /><path d="M4 0h16.8v13H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4" /><path d="M27.3 4.5v4a2 2 0 0 0 0-4" opacity=".35" /></svg>
                </div>

                <p class="date">
                    {{ date }}
                </p>
                <!-- x offset recentres the -1.5 letter-spacing. SVG text so the numerals get a round-joined stroke: softly rounded corners, like the iOS clock. -->
                <svg class="clock" :viewBox="`0 0 ${width} 124`"><text :x="width / 2 - 0.75" y="104" text-anchor="middle">{{ hours }}<tspan dx="5">:</tspan><tspan dx="5">{{ minutes }}</tspan></text></svg>

                <span class="quick quick--left">
                    <svg viewBox="0 0 24 24" class="quick-icon"><path fill-rule="evenodd" d="M7.5 1.5h9A1.5 1.5 0 0 1 18 3v2H6V3a1.5 1.5 0 0 1 1.5-1.5M6 6h12l-2.4 5a2.5 2.5 0 0 0-.3 1.1V21a1.5 1.5 0 0 1-1.5 1.5h-3.6A1.5 1.5 0 0 1 8.7 21v-8.9a2.5 2.5 0 0 0-.3-1.1zm6 7.4a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 1 0 0-2.8" /></svg>
                </span>
                <span class="quick quick--right">
                    <svg viewBox="0 0 24 24" class="quick-icon"><path fill-rule="evenodd" d="M9.2 3.5h5.6a1.5 1.5 0 0 1 1.3.8L17 6h2.5A2.5 2.5 0 0 1 22 8.5v10a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 18.5v-10A2.5 2.5 0 0 1 4.5 6H7l.9-1.7a1.5 1.5 0 0 1 1.3-.8M12 8.8a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 1 0 0-8.8m0 2a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 1 1 0-4.8" /></svg>
                </span>
                <span class="home" />
            </div>
            <div
                class="spot"
                :class="{ 'is-on': spot.on }"
                :style="{ left: `${spot.left * 100}%`, top: `${spot.top * 100}%`, right: `${(1 - spot.right) * 100}%`, bottom: `${(1 - spot.bottom) * 100}%` }"
                aria-hidden="true"
            />
            <div class="cutout" aria-hidden="true" />
        </div>
    </figure>
</template>

<style scoped lang="scss">
$titanium-light: #8D8A86;
$titanium-mid: #5C5A57;
$titanium-dark: #2D2C2A;
$key-light: #6E6B67;
$key-dark: #3A3937;

@function pt($value) {
    @return calc(var(--u) * #{$value});
}

.phone {
    --screen: min(300px, calc(100vw - 72px));
    --u: calc(var(--screen) / var(--w));
    --edge: #{pt(3)};
    --bezel: #{pt(5.5)};

    position: relative;
    width: calc(var(--screen) + 2 * (var(--edge) + var(--bezel)));
    margin: $spacer-0 auto;
    padding: var(--edge);
    border-radius: calc(var(--u) * var(--r) + var(--edge) + var(--bezel));
    background: linear-gradient(135deg, $titanium-light 0%, $key-dark 22%, $titanium-mid 50%, $titanium-dark 78%, $titanium-light 100%);
    box-shadow:
        0 0 0 0.5px rgba($white, 0.15) inset,
        0 40px 80px -20px rgba($black, 0.9),
        0 0 0 1px rgba($black, 0.6);
}

.key {
    position: absolute;
    left: calc(-1 * var(--edge));
    width: pt(3);
    border-radius: pt(2) 0 0 pt(2);
    background: linear-gradient(90deg, $key-light, $key-dark);

    &--action {
        top: pt(150);
        height: pt(30);
    }

    &--volume-up {
        top: pt(210);
        height: pt(58);
    }

    &--volume-down {
        top: pt(285);
        height: pt(58);
    }

    &--side {
        top: pt(240);
        right: calc(-1 * var(--edge));
        left: auto;
        height: pt(95);
        border-radius: 0 pt(2) pt(2) 0;
        background: linear-gradient(270deg, $key-light, $key-dark);
    }
}

.screen {
    position: relative;
    box-sizing: content-box;
    width: var(--screen);
    overflow: hidden;
    aspect-ratio: var(--w) / var(--h);
    border: var(--bezel) solid $black;
    border-radius: calc(var(--u) * var(--r) + var(--bezel));
    background-color: $black;
}

.spot {
    position: absolute;
    border-radius: pt(14);
    pointer-events: none;
    box-shadow:
        0 0 0 pt(1.5) transparent,
        0 0 pt(18) pt(2) transparent,
        0 0 pt(14) 100vmax rgba($black, 0);
    transition: left 700ms cubic-bezier(0.22, 1, 0.36, 1), top 700ms cubic-bezier(0.22, 1, 0.36, 1), right 700ms cubic-bezier(0.22, 1, 0.36, 1), bottom 700ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 500ms ease;

    &.is-on {
        box-shadow:
            0 0 0 pt(1.5) color-mix(in srgb, $tint 75%, transparent),
            0 0 pt(18) pt(2) color-mix(in srgb, $tint 35%, transparent),
            0 0 pt(14) 100vmax rgba($black, 0.75);
    }

    @include reduced-motion {
        transition: box-shadow 300ms ease;
    }
}

.wallpaper {
    position: absolute;
    inset: 0;

    :deep(svg) {
        display: block;
        width: 100%;
        height: 100%;
    }
}

.wallpaper-enter-active,
.wallpaper-leave-active {
    transition: opacity 200ms ease, filter 200ms ease;
}

.wallpaper-enter-from,
.wallpaper-leave-to {
    opacity: 0;
    filter: blur(2px);
}

.lock {
    position: absolute;
    inset: 0;
    font-family: $font-display;
    color: $white;
    pointer-events: none;
    user-select: none;
}

.cutout {
    position: absolute;
    left: 50%;
    translate: -50% 0;
    background-color: $black;

    .is-island & {
        top: pt(11);
        width: pt(125);
        height: pt(37);
        border-radius: $radius-pill;
    }

    .is-notch & {
        top: 0;
        width: pt(162);
        height: pt(32);
        border-radius: 0 0 pt(20) pt(20);
    }
}

.status {
    position: absolute;
    top: pt(20);
    right: pt(28);
    display: flex;
    align-items: center;
    gap: pt(6);
    fill: currentColor;
}

.status-icon {
    height: pt(12);

    &--battery {
        height: pt(13);
    }
}

.status-network {
    font-size: pt(15);
    font-weight: $font-weight-semibold;
    line-height: 1;
}


.date,
.clock {
    position: absolute;
    inset-inline: 0;
    margin: $spacer-0;
    text-align: center;
    font-variant-numeric: tabular-nums;
}

.date {
    top: pt(91);
    font-size: pt(24);
    font-weight: $font-weight-medium;
    line-height: 1;
}

.clock {
    top: pt(110);
    width: 100%;
    overflow: visible;
    font-size: 120px;
    font-weight: $font-weight-semibold;
    letter-spacing: -1.5px;
    font-variant-numeric: proportional-nums;
    fill: currentColor;
    stroke: currentColor;
    stroke-width: 3px;
    stroke-linejoin: round;
}

.quick {
    position: absolute;
    bottom: pt(51);
    display: grid;
    place-items: center;
    width: pt(57);
    height: pt(57);
    border-radius: $radius-pill;
    background: rgba($grouped, 0.72);
    box-shadow:
        inset 0 pt(1) pt(0.5) rgba($white, 0.22),
        inset 0 pt(-1) pt(0.5) rgba($white, 0.1),
        inset 0 0 0 pt(0.5) rgba($white, 0.08);
    backdrop-filter: blur(20px) saturate(160%);

    &--left {
        left: pt(47);
    }

    &--right {
        right: pt(47);
    }
}

.quick-icon {
    width: pt(30);
    height: pt(30);
    fill: currentColor;
}

.home {
    position: absolute;
    bottom: pt(8);
    left: 50%;
    width: pt(140);
    height: pt(5);
    translate: -50% 0;
    border-radius: $radius-pill;
    background-color: $white;
}
</style>
