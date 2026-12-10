<script setup lang="ts">
import {
    type Config,
    ConfigError,
    DEFAULT_ACCENT,
    DEFAULT_DEVICE,
    DEFAULT_TITLE_FONT,
    TITLE_FONTS,
    buildModel,
    type TitleFontId,
    type ThemeId,
    deviceModels,
    encodeConfig,
    stripEmoji,
    getDevice,
    parseConfig,
    render,
    todayInTimeZone,
} from '@cairn/core'

// Live clock: the mockup ticks and the wallpaper rolls over at midnight in the chosen time zone.
const now = ref(new Date())
const timer = setInterval(() => (now.value = new Date()), 1000)
onBeforeUnmount(() => clearInterval(timer))

const detectedZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
const offsetOf = (timeZone: string) =>
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(now.value).find(p => p.type === 'timeZoneName')?.value ?? ''
// Alphabetical, the detected zone included (it can be an alias the list lacks, like Europe/Kiev); it stays preselected.
const timeZones = [...new Set([detectedZone, ...Intl.supportedValuesOf('timeZone')])].sort()
    .map(zone => ({ zone, label: `${zone.replaceAll('_', ' ')} · ${offsetOf(zone)}` }))

const themes: { label: string, value: ThemeId, blurb: string, question: string, explain: string }[] = [
    { label: 'Birthday', value: 'birthday', blurb: 'One stone per year of a 90-year life', question: 'When were you born?', explain: 'One stone per year of a 90-year life. The colored one is the year you are living now.' },
    { label: 'Anniversary', value: 'anniversary', blurb: 'One stone per year together', question: 'When did it start?', explain: 'One stone per anniversary. The colored one is the latest.' },
    { label: 'Goal', value: 'goal', blurb: 'One stone per day to a goal', question: 'When is the big day?', explain: 'One stone per day, the colored one is today. Longer goals switch to weeks or months.' },
]
const models = deviceModels()
const featuredModels = (() => {
    const cards = ['iPhone 17', 'iPhone Air', 'iPhone 18 Pro', 'iPhone 18 Pro Max'].map((model) => {
        const device = getDevice(models.find(m => m.model === model)!.deviceId)
        return { model, name: model.replace('iPhone ', ''), size: device.label.replace('"', '″'), width: device.width / device.scale, height: device.height / device.scale }
    })
    const stretch = (value: number, all: number[], from: number, to: number) =>
        from + ((value - Math.min(...all)) / (Math.max(...all) - Math.min(...all) || 1)) * (to - from)
    return cards.map(c => ({
        ...c,
        outline: {
            width: `${stretch(c.width, cards.map(x => x.width), 1.75, 2.75)}rem`,
            height: `${stretch(c.height, cards.map(x => x.height), 3.75, 5.25)}rem`,
        },
    }))
})()

const initialToday = todayInTimeZone(detectedZone)
const plusDays = (days: number) => todayInTimeZone('UTC', new Date(Date.parse(`${initialToday}T12:00:00Z`) + days * 86_400_000))

// Same defaults as packages/core model.ts, which also uses them when the title is left empty.
const defaultTitles: Record<ThemeId, string> = { birthday: 'My life in years', anniversary: 'Together', goal: 'My goal' }

const form = reactive({
    theme: 'birthday' as ThemeId,
    model: 'iPhone 18 Pro',
    timeZone: detectedZone,
    titles: { ...defaultTitles },
    font: DEFAULT_TITLE_FONT as TitleFontId,
    // One accent for every theme: switching theme keeps the color.
    accent: DEFAULT_ACCENT,
    // Dates start empty so nobody ships a wallpaper with a made-up date; the preview fills the gaps from EXAMPLE_DATES.
    birthDate: '',
    anniversaryDate: '',
    goalStart: '',
    goalTarget: '',
})

// Black or white text on the accent, whichever reads better (WCAG relative luminance).
function onAccent(hex: string) {
    const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.179 ? '#000000' : '#FFFFFF'
}

// The chosen accent tints the whole site, not only the wallpaper.
useHead({ htmlAttrs: { style: () => `--tint: ${form.accent}; --on-tint: ${onAccent(form.accent)}` } })

// Only ever drawn in the preview, picked so the sample pile looks good.
const EXAMPLE_DATES = {
    birthDate: '1995-01-01',
    anniversaryDate: plusDays(-365 * 3 - 120),
    goalStart: initialToday,
    goalTarget: plusDays(88),
}
const REQUIRED_DATES: Record<ThemeId, (keyof typeof EXAMPLE_DATES)[]> = {
    birthday: ['birthDate'],
    anniversary: ['anniversaryDate'],
    goal: ['goalTarget', 'goalStart'],
}
const missingDate = computed(() => REQUIRED_DATES[form.theme].some(key => !form[key]))

// ARIA radio group: Tab reaches only the checked item, arrows move and select.
function onRadioKeys(e: KeyboardEvent) {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]
    if (!step) return
    e.preventDefault()
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    const next = items[(items.indexOf(e.target as HTMLButtonElement) + step + items.length) % items.length]
    next?.focus()
    next?.click()
}

// Tab lands on the checked card, or the first one while an older model is picked from the list.
const tabbableCard = computed(() => Math.max(0, featuredModels.findIndex(m => m.model === form.model)))

const today = computed(() => todayInTimeZone(form.timeZone, now.value))
const themeIndex = computed(() => themes.findIndex(t => t.value === form.theme))

const PREVIEW_BG = '#0C0A09'

// The wallpaper font has no emoji and the iOS emoji key can't be hidden, so emoji are dropped as they're typed or pasted.
const emojiBlocked = ref(false)
function onTitleInput(event: Event) {
    const input = event.target as HTMLInputElement
    const clean = stripEmoji(input.value)
    emojiBlocked.value = clean !== input.value
    if (emojiBlocked.value) {
        const caret = stripEmoji(input.value.slice(0, input.selectionStart ?? input.value.length)).length
        input.value = clean
        input.setSelectionRange(caret, caret)
    }
    form.titles[form.theme] = clean
}

const result = computed<{ config?: Config, svg?: string, error?: ConfigError }>(() => {
    const date = (key: keyof typeof EXAMPLE_DATES) => form[key] || EXAMPLE_DATES[key]
    try {
        const config = parseConfig({
            v: 1,
            theme: form.theme,
            device: models.find(m => m.model === form.model)?.deviceId,
            timeZone: form.timeZone,
            title: form.titles[form.theme],
            font: form.font,
            // Only a custom color goes in the config, so default links stay short.
            colors: form.accent === DEFAULT_ACCENT ? undefined : { accent: form.accent },
            birthDate: form.theme === 'birthday' ? date('birthDate') : undefined,
            startDate: form.theme === 'anniversary' ? date('anniversaryDate') : form.theme === 'goal' ? date('goalStart') : undefined,
            targetDate: form.theme === 'goal' ? date('goalTarget') : undefined,
        })
        // The preview keeps its warm near-black inside the phone frame; the real wallpaper is pure black.
        const svg = render({ ...config, colors: { bg: PREVIEW_BG, ...config.colors } }, today.value)
        return { config, svg }
    }
    catch (error) {
        if (error instanceof ConfigError) return { error }
        throw error
    }
})

// The message for one config key, shown under its field in place of the hint.
// Hidden while a date is missing: the error could come from an example date the user never typed.
const fieldError = (field: keyof Config) => (!missingDate.value && result.value.error?.field === field ? result.value.error.message : undefined)

// The wallpaper's own counter, read back under the date once it is the user's real date.
const counter = computed(() => (result.value.config && !missingDate.value ? buildModel(result.value.config, today.value).counter.join(' · ') : ''))
const device = computed(() => getDevice(result.value.config?.device ?? DEFAULT_DEVICE))
// An example date makes a preview, never a link or a download.
const pngPath = computed(() => (result.value.config && !missingDate.value ? `/w/${encodeConfig(result.value.config)}.png` : undefined))
const liveUrl = computed(() => (pngPath.value ? new URL(pngPath.value, window.location.origin).toString() : ''))
const guideOpen = ref(false)

// One question at a time; the preview stays beside it the whole way.
const steps = ['Type', 'Date', 'Style', 'Device']
const DATE_STEP = 1
const step = ref(0)
// Past the Date step only once the dates make a wallpaper, so the last step's buttons are never dead.
const datesReady = computed(() => !missingDate.value && !(['birthDate', 'startDate', 'targetDate'] as const).some(fieldError))
const canReach = (i: number) => i <= DATE_STEP || datesReady.value
const stepTitle = useTemplateRef<HTMLElement>('stepTitle')
// The pressed button may be gone with the old step, so keyboard and screen reader land on the new question.
const focusStep = () => stepTitle.value?.focus()

const contacts = [
    { label: 'LinkedIn', icon: 'i-fa7-brands-linkedin-in', href: 'https://linkedin.com/in/andrea-salvalaggio' },
    { label: 'GitHub', icon: 'i-fa7-brands-github', href: 'https://github.com/andrea-salvalaggio' },
]

// The download gives no sign of its own, so the button says it started for a moment.
const downloaded = ref(false)
let resetDownloaded: ReturnType<typeof setTimeout> | undefined
// The hover glow sits under the pointer: CSS reads the position from these two variables.
function trackGlow(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return
    const button = event.currentTarget as HTMLElement
    const rect = button.getBoundingClientRect()
    button.style.setProperty('--mx', `${event.clientX - rect.left}px`)
    button.style.setProperty('--my', `${event.clientY - rect.top}px`)
}

function onDownload() {
    downloaded.value = true
    clearTimeout(resetDownloaded)
    resetDownloaded = setTimeout(() => (downloaded.value = false), 2000)
}
onBeforeUnmount(() => clearTimeout(resetDownloaded))
</script>

<template>
    <main class="editor">
        <div class="workspace">
            <header class="intro">
                <h1><CairnLogo /></h1>
                <p>A wallpaper that grows, <span class="intro-line">one stone at a time.</span></p>
            </header>

            <section class="preview" aria-label="Wallpaper preview">
                <span class="preview-grain" aria-hidden="true" />
                <IPhoneMockup :device="device" :svg="result.svg" :theme="form.theme" :time-zone="form.timeZone" :now="now" />
            </section>

            <section class="form">
                <nav class="steps" aria-label="Steps">
                    <button v-for="(name, i) in steps" :key="name" type="button" class="steps-item"
                        :aria-current="i === step ? 'step' : undefined" :disabled="!canReach(i)" @click="step = i">
                        <span class="steps-bar" :class="{ 'is-done': i <= step }" aria-hidden="true" />
                        <span><span class="steps-num">0{{ i + 1 }}</span> {{ name }}</span>
                    </button>
                </nav>

                <!-- out-in: the old step leaves before the new one enters, so the form never holds both. -->
                <Transition name="field-swap" mode="out-in" @enter="focusStep">
                <div v-if="step === 0" key="type" class="fields">
                    <h2 ref="stepTitle" class="step-title" tabindex="-1">What should <br class="step-title-break">it count?</h2>
                    <div class="type-list" role="radiogroup" aria-label="Wallpaper type" @keydown="onRadioKeys">
                        <button v-for="t in themes" :key="t.value" type="button" role="radio"
                            :aria-checked="form.theme === t.value" :tabindex="form.theme === t.value ? 0 : -1" class="type-card" @click="form.theme = t.value">
                            <span class="type-card-text">
                                <span class="type-card-name">{{ t.label }}</span>
                                <span class="type-card-blurb">{{ t.blurb }}</span>
                            </span>
                            <span class="type-card-dot" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                <div v-else-if="step === 1" key="date" class="fields">
                    <header class="step-head">
                        <h2 ref="stepTitle" class="step-title" tabindex="-1">{{ themes[themeIndex]!.question }}</h2>
                        <p class="step-sub">{{ themes[themeIndex]!.explain }}</p>
                    </header>
                    <div v-if="form.theme === 'birthday'" class="field">
                        <DateField v-model="form.birthDate" legend="Birthday" :invalid="!!fieldError('birthDate')" />
                        <p v-if="fieldError('birthDate')" class="field-hint field-error" role="alert">{{ fieldError('birthDate') }}</p>
                    </div>
                    <div v-else-if="form.theme === 'anniversary'" class="field">
                        <DateField v-model="form.anniversaryDate" legend="Together since" :invalid="!!fieldError('startDate')" />
                        <p v-if="fieldError('startDate')" class="field-hint field-error" role="alert">{{ fieldError('startDate') }}</p>
                    </div>
                    <template v-else>
                        <div class="field">
                            <DateField v-model="form.goalTarget" legend="Target date" :invalid="!!fieldError('targetDate')" />
                            <p v-if="fieldError('targetDate')" class="field-hint field-error" role="alert">{{ fieldError('targetDate') }}</p>
                        </div>
                        <div class="field">
                            <DateField v-model="form.goalStart" legend="Counting from" :invalid="!!fieldError('startDate')" />
                            <p v-if="fieldError('startDate')" class="field-hint field-error" role="alert">{{ fieldError('startDate') }}</p>
                        </div>
                    </template>
                    <p v-if="counter" class="date-counter" aria-live="polite">{{ counter }}</p>
                </div>

                <div v-else-if="step === 2" key="style" class="fields">
                    <h2 ref="stepTitle" class="step-title" tabindex="-1">Make it yours.</h2>
                    <label class="field">
                        <span class="field-label">Title</span>
                        <span class="field-box" :class="{ 'is-invalid': emojiBlocked }">
                            <input :value="form.titles[form.theme]" class="field-input" maxlength="48" :placeholder="defaultTitles[form.theme]" @input="onTitleInput">
                        </span>
                        <p v-if="emojiBlocked" class="field-hint field-error" role="alert">Emoji aren’t supported on the wallpaper.</p>
                    </label>

                    <div class="field">
                        <span id="style-label" class="field-label">Style</span>
                        <div class="font-grid" role="radiogroup" aria-labelledby="style-label" @keydown="onRadioKeys">
                            <button v-for="f in TITLE_FONTS" :key="f.id" type="button" role="radio"
                                :aria-checked="form.font === f.id" :tabindex="form.font === f.id ? 0 : -1"
                                class="font-tile" @click="form.font = f.id">
                                <span class="font-tile-sample" aria-hidden="true" :style="{ fontFamily: `'${f.family}', sans-serif`, fontWeight: f.weight, fontStyle: 'italic' in f ? 'italic' : 'normal' }">Aa</span>
                                <span class="font-tile-name">{{ f.label }}</span>
                            </button>
                        </div>
                    </div>

                    <div class="field">
                        <span id="accent-label" class="field-label">Color</span>
                        <ColorField v-model="form.accent" aria-labelledby="accent-label" />
                    </div>
                </div>

                <div v-else key="device" class="fields">
                    <header class="step-head">
                        <h2 ref="stepTitle" class="step-title" tabindex="-1">Which iPhone?</h2>
                        <p class="step-sub">We render it at the exact pixel size of your screen.</p>
                    </header>
                    <div class="device-list" role="radiogroup" aria-label="iPhone model" @keydown="onRadioKeys">
                        <button v-for="(m, i) in featuredModels" :key="m.model" type="button" role="radio"
                            :aria-checked="form.model === m.model" :tabindex="i === tabbableCard ? 0 : -1"
                            :aria-label="m.model" class="device-card" @click="form.model = m.model">
                            <span class="device-card-phone" aria-hidden="true" :style="m.outline" />
                            <span class="device-card-text" aria-hidden="true">
                                <span class="device-card-name">{{ m.name }}</span>
                                <span class="device-card-size">{{ m.size }}</span>
                            </span>
                        </button>
                    </div>
                    <label class="field">
                        <span class="field-label">Or pick your model</span>
                        <span class="field-box">
                            <select v-model="form.model" class="field-input">
                                <option v-for="m in models" :key="m.model" :value="m.model">{{ m.model }}</option>
                            </select>
                            <UIcon name="i-lucide-chevrons-up-down" class="field-icon" />
                        </span>
                    </label>
                    <label class="field">
                        <span class="field-label">Time zone</span>
                        <span class="field-box">
                            <select v-model="form.timeZone" class="field-input">
                                <option v-for="z in timeZones" :key="z.zone" :value="z.zone">{{ z.label }}</option>
                            </select>
                            <UIcon name="i-lucide-chevrons-up-down" class="field-icon" />
                        </span>
                        <p class="field-hint">The wallpaper turns over at midnight in this time zone. Nothing is stored: your settings live in the link.</p>
                    </label>
                </div>
                </Transition>

                <Transition name="swap">
                    <p v-if="result.error && !result.error.field" class="ios-footnote form-error" role="alert">{{ result.error.message }}</p>
                </Transition>

                <div class="actions" :class="{ 'actions--final': step === steps.length - 1 }">
                    <button v-if="step > 0" type="button" class="ios-button actions-back" aria-label="Back" @click="step--" @pointermove="trackGlow">
                        <UIcon name="i-lucide-chevron-left" class="ios-icon actions-back-icon" />
                        <span class="actions-back-label">Back</span>
                    </button>
                    <button v-if="step < steps.length - 1" type="button" class="ios-button ios-button--filled actions-main" :disabled="!canReach(step + 1)"
                        @click="step++" @pointermove="trackGlow">
                        Continue
                    </button>
                    <template v-else>
                        <button type="button" class="ios-button ios-button--filled actions-main" aria-label="Set up your wallpaper" :disabled="!pngPath"
                            @click="guideOpen = true" @pointermove="trackGlow">
                            <UIcon name="i-heroicons-sparkles-20-solid" class="ios-icon" /> Set up<span class="actions-wide"> wallpaper</span>
                        </button>
                        <a :href="pngPath" :aria-disabled="!pngPath" download="cairn-wallpaper.png"
                            class="ios-button ios-button--tinted actions-download" @click="onDownload" @pointermove="trackGlow">
                            <Transition name="swap" mode="out-in">
                                <span :key="downloaded ? 'done' : 'idle'" class="ios-button-content">
                                    <UIcon :name="downloaded ? 'i-lucide-check' : 'i-lucide-arrow-down-to-line'" class="ios-icon" />
                                    <template v-if="downloaded">Downloaded</template>
                                    <template v-else>Download<span class="actions-wide"> PNG</span></template>
                                </span>
                            </Transition>
                        </a>
                    </template>
                </div>
            </section>
        </div>

        <SetupGuide v-model:open="guideOpen" :url="liveUrl" />

        <footer class="credits">
            <p>Made by <a href="https://andreasalvalaggio.vercel.app/" target="_blank" rel="noopener">Andrea Salvalaggio</a></p>
            <nav class="credits-links" aria-label="Contact">
                <a v-for="link in contacts" :key="link.label" :href="link.href" :aria-label="link.label" :title="link.label"
                    target="_blank" rel="noopener">
                    <UIcon :name="link.icon" class="credits-icon" />
                </a>
            </nav>
        </footer>
    </main>
</template>

<style scoped lang="scss">
.editor {
    display: grid;
    grid-template-rows: 1fr auto;
    grid-template-columns: minmax(0, max-content);
    justify-content: center;
    gap: $spacer-6;
    max-width: 64rem;
    min-height: 100dvh;
    margin: $spacer-0 auto;
    padding: env(safe-area-inset-top) max(env(safe-area-inset-right), #{$spacer}) $spacer-0 max(env(safe-area-inset-left), #{$spacer});

    @include up($bp-sm) {
        padding-inline: max(env(safe-area-inset-left), #{$spacer-4}) max(env(safe-area-inset-right), #{$spacer-4});
    }

    @include up($bp-md) {
        justify-content: start;
        gap: $spacer-8;
    }
}

.workspace {
    display: grid;
    grid-template-areas: "intro" "preview" "form";
    grid-template-columns: minmax(0, 32rem);
    gap: $spacer-4;
    align-self: start;

    @include up($bp-md) {
        grid-template-areas: "intro intro" "preview form";
        grid-template-rows: auto 1fr;
        grid-template-columns: auto minmax(0, 32rem);
        gap: $spacer-5 $spacer-8;
    }
}

.intro {
    grid-area: intro;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacer;
    padding: $spacer $spacer-0;

    @include up($bp-md) {
        margin-bottom: $spacer-4;
    }

    h1 {
        margin: $spacer-0;
        line-height: $line-height-tight;
    }

    .cairn-logo {
        height: 1.25rem;
    }

    p {
        margin: $spacer-0;
        font-size: $font-size-footnote;
        line-height: $line-height-tight;
        text-align: right;
        color: $label-secondary;
    }

    .intro-line {
        display: block;
    }

    &::after {
        content: '';
        position: absolute;
        inset: auto 0 0;
        height: 0.5px;
        background-color: $separator;
        box-shadow: 0 0 0 100vmax $separator;
        clip-path: inset(0 -100vmax);
    }
}

@media (display-mode: standalone) {
    @media #{$phone-landscape} and (min-width: $bp-md) {
        .workspace {
            grid-template-areas: "preview intro" "preview form";
        }
    }
}

.preview {
    position: relative;
    isolation: isolate;
    grid-area: preview;

    &::before,
    &::after {
        content: "";
        position: absolute;
        z-index: -1;
        border-radius: 50%;
        filter: blur(56px);
        pointer-events: none;
        animation: glow-drift 11s ease-in-out infinite alternate;

        @include reduced-motion {
            animation: none;
        }
    }

    &::before {
        inset: 10% 5% 25% 0;
        background: radial-gradient(circle, color-mix(in srgb, $tint 85%, transparent), transparent 70%);
    }

    &::after {
        inset: 35% 0 5% 10%;
        background: radial-gradient(circle, color-mix(in srgb, $tint 65%, transparent), transparent 70%);
        animation-duration: 14s;
        animation-direction: alternate-reverse;
    }

    @include down($bp-md) {
        :deep(.phone) {
            --screen: min(300px, 50vw);
        }
    }

    @include up($bp-md) {
        position: sticky;
        top: $spacer-7;
        align-self: start;
    }
}

.preview-grain {
    position: absolute;
    inset: 0;
    opacity: 0.5;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
    mix-blend-mode: overlay;
    mask-image: radial-gradient(closest-side, $black, transparent);
    pointer-events: none;
}

@keyframes glow-drift {
    0% {
        transform: translate(-12%, -8%) scale(1);
    }

    50% {
        transform: translate(10%, 6%) scale(1.15);
    }

    100% {
        transform: translate(-4%, 12%) scale(0.92);
    }
}

.form {
    display: flex;
    grid-area: form;
    flex-direction: column;
}

.credits {
    display: flex;
    align-self: end;
    align-items: center;
    justify-content: space-between;
    gap: $spacer;
    padding: $spacer-4 $spacer-0;
    position: relative;
    font-size: $font-size-footnote;
    color: $label-secondary;
    margin-top: $spacer-4;

    @include up($bp-md) {
        margin-top: $spacer-6;
    }

    &::before {
        content: '';
        position: absolute;
        inset: 0 0 auto;
        height: 0.5px;
        background-color: $separator;
        box-shadow: 0 0 0 100vmax $separator;
        clip-path: inset(0 -100vmax);
        opacity: 0.6;
    }

    p {
        margin: $spacer-0;
        white-space: nowrap;

        a {
            text-decoration: underline;
            text-decoration-thickness: 1px;
            text-underline-offset: 3px;
        }
    }

    a {
        color: inherit;
        text-decoration: none;
        transition: color 0.2s ease, transform 120ms $ease-out;

        &:focus-visible {
            color: $tint;
        }

        @media (hover: hover) and (pointer: fine) {
            &:hover {
                color: $tint;
            }
        }
    }
}

.credits-links {
    display: flex;
    margin-right: -$spacer-3;

    a {
        display: grid;
        place-items: center;
        width: 2.5rem;
        height: 2.5rem;
        margin: -$spacer-3 0;
        border-radius: $radius-pill;

        &:active {
            transform: scale(0.94);
        }
    }
}

.credits-icon {
    width: 1.25rem;
    height: 1.25rem;
}


.fields {
    display: flex;
    flex-direction: column;
    gap: $spacer-4;
}

.step-head {
    display: flex;
    flex-direction: column;
    gap: $spacer;
    margin-bottom: $spacer-3;
}

.step-title {
    margin: $spacer-0;
    font-family: $font-heading;
    font-size: $font-size-hero-sm;
    font-weight: $font-weight-bold;
    line-height: 1.05;
    letter-spacing: -0.03em;
    outline: none;

    @include up($bp-md) {
        font-size: $font-size-hero;
        line-height: 1;
        letter-spacing: -0.035em;
    }
}

.step-title-break {
    display: none;

    @include up($bp-md) {
        display: inline;
    }
}

.step-sub {
    max-width: 27.5rem;
    margin: $spacer-0;
    font-size: $font-size-body;
    line-height: $line-height-relaxed;
    color: $label-subtle;
}

.date-counter {
    align-self: flex-start;
    margin: $spacer-0;
    padding: 0.375rem $spacer-3;
    border-radius: 999px;
    background-color: color-mix(in srgb, $tint 15%, transparent);
    font-size: 0.875rem;
    font-weight: $font-weight-semibold;
    color: $tint;
}

.type-list {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    margin-top: $spacer-3;
}

.type-card {
    display: flex;
    align-items: center;
    gap: $spacer;
    min-height: 4.5rem;
    padding: $spacer-3 1.25rem;
    font: inherit;
    text-align: left;
    color: $label;
    cursor: pointer;
    border: 1.5px solid $field-border;
    border-radius: $field-radius;
    background-color: $surface;
    transition: border-color 200ms ease, transform 120ms $ease-out;

    @include hover {
        border-color: $field-border-hover;
    }

    &[aria-checked="true"] {
        border-color: $tint;

        .type-card-dot {
            border: 7px solid $tint;
        }
    }

    &:active {
        transform: scale(0.99);
    }

    &:focus-visible {
        outline: 2px solid $tint;
        outline-offset: 2px;
    }

    @include reduced-motion {
        transition: none;
    }
}

.type-card-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
}

.type-card-name {
    font-size: $font-size-body;
    font-weight: $font-weight-semibold;
}

.type-card-blurb {
    font-size: 0.875rem;
    color: $label-muted;
}

.type-card-dot {
    flex-shrink: 0;
    width: 1.375rem;
    height: 1.375rem;
    border: 2px solid $gray-2;
    border-radius: 50%;
    transition: border 200ms ease;

    @include reduced-motion {
        transition: none;
    }
}

.font-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: $spacer-2;
}

.font-tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: $spacer-1;
    min-width: 0;
    height: 5rem;
    padding: $spacer-0 $spacer-1;
    color: $label;
    cursor: pointer;
    border: 1.5px solid $field-border;
    border-radius: $field-radius;
    background-color: $surface;
    transition: border-color 150ms ease, transform 120ms $ease-out;

    @include hover {
        border-color: $field-border-hover;
    }

    &[aria-checked="true"] {
        border-color: $tint;

        .font-tile-name {
            color: $label;
        }
    }

    &:active {
        transform: scale(0.97);
    }

    &:focus-visible {
        outline: 2px solid $tint;
        outline-offset: 2px;
    }

    @include reduced-motion {
        transition: none;
    }
}

.font-tile-sample {
    font-size: 1.5rem;
    line-height: 1.2;
}

.font-tile-name {
    max-width: 100%;
    overflow: hidden;
    font-size: 0.75rem;
    color: $label-muted;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 150ms ease;
}

.device-list {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: $spacer-2;
}

.device-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: $spacer-3;
    min-width: 0;
    padding: $spacer $spacer-1;
    color: $label;
    cursor: pointer;
    border: 1.5px solid $field-border;
    border-radius: $field-radius;
    background-color: $surface;
    transition: border-color 150ms ease, transform 120ms $ease-out;

    @include hover {
        border-color: $field-border-hover;
    }

    &[aria-checked="true"] {
        border-color: $tint;

        .device-card-phone {
            border-color: $tint;
        }
    }

    &:active {
        transform: scale(0.97);
    }

    &:focus-visible {
        outline: 2px solid $tint;
        outline-offset: 2px;
    }

    @include reduced-motion {
        transition: none;
    }
}

.device-card-phone {
    flex-shrink: 0;
    border: 2px solid $gray;
    border-radius: 0.625rem;
    transition: border-color 150ms ease;
}

.device-card-text {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 100%;
}

.device-card-size {
    font-family: $font-mono;
    font-size: 0.75rem;
    color: $label-muted;
}

.device-card-name {
    max-width: 100%;
    overflow: hidden;
    font-size: 0.875rem;
    font-weight: $font-weight-semibold;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.steps {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: $spacer-2;
    margin-bottom: $spacer-5;

    @include up($bp-md) {
        margin-bottom: 2.5rem;
    }
}

.steps-item {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    min-height: $row-height;
    padding: $spacer-0;
    border: 0;
    background: none;
    font-size: $font-size-footnote;
    font-weight: $font-weight-medium;
    text-align: left;
    color: $label-muted;
    cursor: pointer;

    &[aria-current="step"] {
        color: $label;
    }

    &:disabled {
        color: $label-tertiary;
        cursor: default;
    }

    &:focus-visible {
        outline: 2px solid $tint;
        outline-offset: 4px;
        border-radius: $radius-1;
    }
}

.steps-bar {
    height: 4px;
    border-radius: 2px;
    background-color: $elevated;
    transition: background-color 300ms ease;

    &.is-done {
        background-color: $tint;
    }

    @include reduced-motion {
        transition: none;
    }
}

.steps-num {
    font-family: $font-mono;
}

.field-swap-enter-active {
    transition: opacity 180ms ease, transform 180ms $ease-out;
}

.field-swap-leave-active {
    transition: opacity 120ms ease, transform 120ms $ease-out;
}

.field-swap-enter-from {
    opacity: 0;
    transform: translateY(4px);
}

.field-swap-leave-to {
    opacity: 0;
    transform: translateY(-4px);
}

@include reduced-motion {
    .field-swap-enter-from,
    .field-swap-leave-to {
        transform: none;
    }
}

@keyframes enter {
    from {
        opacity: 0;
        transform: translateY(8px);
    }
}

@keyframes enter-fade {
    from {
        opacity: 0;
    }
}

.intro,
.preview,
.form {
    animation: enter 300ms $ease-out backwards;

    @include reduced-motion {
        animation-name: enter-fade;
    }
}

.preview {
    animation-delay: 60ms;
}

.form {
    animation-delay: 120ms;
}

.form-error {
    margin-top: $spacer-4;
    color: $red;
}

.actions {
    display: flex;
    flex-wrap: wrap;
    gap: $spacer-3;
    margin-top: $spacer-5;

    @include up($bp-md) {
        margin-top: auto;
        padding-top: $spacer-6;
    }

    .ios-button {
        height: $pill-height;
        padding: $spacer-0 1.75rem;
        font-size: $font-size-subhead;
        border-radius: $radius-pill;
    }
}

.actions--final {
    display: grid;
    grid-template-columns: auto repeat(2, minmax(0, 1fr));

    .actions-main,
    .actions-download {
        min-width: 0;
        padding-inline: $spacer;
        white-space: nowrap;
    }
}

.actions-wide {
    display: none;

    @include up($bp-sm) {
        display: inline;
    }
}

.actions .actions-back {
    flex-shrink: 0;
    width: $pill-height;
    padding: $spacer-0;
    color: $label;
    border: 1px solid $elevated;
    background-color: transparent;

    @include up($bp-sm) {
        width: auto;
        padding: $spacer-0 1.375rem;
    }
}

.actions-back-icon {
    @include up($bp-sm) {
        display: none;
    }
}

.actions-back-label {
    display: none;

    @include up($bp-sm) {
        display: inline;
    }
}

.actions-download {
    flex-basis: 100%;

    @include up($bp-sm) {
        flex-basis: auto;
    }
}

@media #{$phone-landscape} {
    .workspace {
        grid-template-columns: auto minmax(0, 1fr);
        column-gap: $spacer-6;
    }

    .preview :deep(.phone) {
        --screen: 240px;
    }
}

.actions-main {
    flex: 1;

    .ios-icon {
        width: 16px;
        height: 16px;
    }

    @include up($bp-sm) {
        flex: none;
    }
}

.actions .ios-button {
    --glow-fill: rgba(255, 255, 255, 0.06);
    --glow-edge: rgba(255, 255, 255, 0.45);
    position: relative;
    isolation: isolate;

    &::before,
    &::after {
        content: "";
        position: absolute;
        inset: 0;
        border-radius: inherit;
        opacity: 0;
        pointer-events: none;
        transition: opacity 240ms ease;
    }

    &::before {
        z-index: -1;
        background: radial-gradient(9rem circle at var(--mx, 50%) var(--my, 50%), var(--glow-fill), transparent 70%);
    }

    &::after {
        padding: 1px;
        background: radial-gradient(6rem circle at var(--mx, 50%) var(--my, 50%), var(--glow-edge), transparent 70%);
        -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
        -webkit-mask-composite: xor;
        mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    }
}

.actions .ios-button--filled {
    --glow-fill: rgba(255, 255, 255, 0.3);
    --glow-edge: rgba(255, 255, 255, 0.8);
}

.actions .ios-icon {
    transition: transform 200ms $ease-out;
}

@media (min-width: $bp-sm) and (hover: hover) and (pointer: fine) {
    .actions .ios-button:hover::before,
    .actions .ios-button:hover::after {
        opacity: 1;
    }
}

@media (min-width: $bp-sm) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
    .actions .ios-button:hover .ios-icon {
        transform: scale(1.2);
    }
}

@media (prefers-reduced-motion: no-preference) {
    .actions-download .swap-enter-active .ios-icon {
        transition: transform 180ms $ease-out;
    }

    .actions-download .swap-enter-from .ios-icon {
        transform: scale(0.8);
    }
}
</style>
