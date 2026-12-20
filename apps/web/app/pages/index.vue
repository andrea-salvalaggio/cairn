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
// Older models live in a list that takes the cards' place: the step never shows both.
const otherModel = ref(false)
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
// An example date makes a preview, never a live link.
const pngPath = computed(() => (result.value.config && !missingDate.value ? `/w/${encodeConfig(result.value.config)}.png` : undefined))
const liveUrl = computed(() => (pngPath.value ? new URL(pngPath.value, window.location.origin).toString() : ''))
const guideOpen = ref(false)

// One question at a time; the preview stays beside it the whole way.
const steps = ['Type', 'Date', 'Style', 'Device']
const DATE_STEP = 1
const step = ref(0)
// What the preview lights at each step: the stones while picking the date, the title and counter while styling,
// narrowed to the title alone while its field is being typed in.
const titleFocused = ref(false)
// The field can leave the page while focused, and then no blur arrives.
watch(step, () => (titleFocused.value = false))
const focus = computed(() => [undefined, 'dots', titleFocused.value ? 'title' : 'heading', undefined][step.value] as 'dots' | 'heading' | 'title' | undefined)
// Past the Date step only once the dates make a wallpaper, so the last step's buttons are never dead.
const datesReady = computed(() => !missingDate.value && !(['birthDate', 'startDate', 'targetDate'] as const).some(fieldError))
const canReach = (i: number) => i <= DATE_STEP || datesReady.value
// Phones: the form flows like the desktop column, so the fields get all the room and the buttons scroll into view.
// Peeking lays the phone over the whole screen.
// Same query as $phone-portrait in _variables.scss.
const sheetQuery = matchMedia('(orientation: portrait) and (max-width: 47.99875rem)')
const sheetLayout = ref(sheetQuery.matches)
const onSheetQuery = () => (sheetLayout.value = sheetQuery.matches)
const peekingRaw = ref(false)
// Rotating or widening the window leaves the sheet layout, and the form must not stay hidden there.
const peeking = computed({ get: () => peekingRaw.value && sheetLayout.value, set: (v: boolean) => (peekingRaw.value = v) })
onMounted(() => sheetQuery.addEventListener('change', onSheetQuery))
onBeforeUnmount(() => sheetQuery.removeEventListener('change', onSheetQuery))

const stepTitle = useTemplateRef<HTMLElement>('stepTitle')
// The pressed button may be gone with the old step, so keyboard and screen reader land on the new question.
// On phones focus would jump the page; the glide to the top below moves it instead.
const focusStep = () => stepTitle.value?.focus({ preventScroll: sheetLayout.value })
const stepDir = ref<'next' | 'prev'>('next')
watch(step, (now, before) => {
    stepDir.value = now > before ? 'next' : 'prev'
    if (!sheetLayout.value) return
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
})

// Phones: a sideways swipe on the form drags the step under the finger and moves between steps,
// wherever the buttons would allow it.
const stage = useTemplateRef<HTMLElement>('stage')
let swipe: { x: number, y: number, at: number, el: HTMLElement, dx: number, axis?: 'x' | 'y' } | undefined
const canSwipe = (dir: 1 | -1) => dir > 0 ? step.value < steps.length - 1 && canReach(step.value + 1) : step.value > 0
const onSwipeStart = (e: TouchEvent) => {
    const t = e.touches[0]!
    const el = stage.value?.firstElementChild
    // Screen edges belong to the browser's own back and forward swipes; fields keep their own drags.
    const edge = t.clientX < 24 || t.clientX > window.innerWidth - 24
    const blocked = !sheetLayout.value || e.touches.length > 1 || edge || stage.value!.childElementCount !== 1
        || (e.target as Element).closest('input, textarea, select')
    swipe = blocked || !(el instanceof HTMLElement) ? undefined : { x: t.clientX, y: t.clientY, at: performance.now(), el, dx: 0 }
}
const onSwipeMove = (e: TouchEvent) => {
    if (!swipe) return
    const t = e.touches[0]!
    const dx = t.clientX - swipe.x
    const dy = t.clientY - swipe.y
    if (!swipe.axis) {
        if (Math.hypot(dx, dy) < 10) return
        swipe.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    }
    if (swipe.axis === 'y') return
    // A step with nowhere to go still moves, a third as far, so the swipe reads as refused.
    swipe.dx = canSwipe(dx < 0 ? 1 : -1) ? dx : dx / 3
    swipe.el.style.transition = 'none'
    swipe.el.style.translate = `${swipe.dx}px 0`
}
const onSwipeEnd = (e: TouchEvent) => {
    if (!swipe) return
    const { el, dx, at, axis } = swipe
    swipe = undefined
    if (axis !== 'x') return
    const dir = dx < 0 ? 1 : -1
    const far = Math.abs(dx) > 80 || (Math.abs(dx) > 30 && performance.now() - at < 250)
    el.style.transition = ''
    // The leaving step keeps its translate, so the slide out starts where the finger let go.
    if (e.type === 'touchend' && far && canSwipe(dir)) return void (step.value += dir)
    el.style.transition = 'translate 300ms cubic-bezier(0.22, 1, 0.36, 1)'
    el.style.translate = ''
    el.addEventListener('transitionend', () => (el.style.transition = ''), { once: true })
}

const contacts = [
    { label: 'LinkedIn', icon: 'i-fa7-brands-linkedin-in', href: 'https://linkedin.com/in/andrea-salvalaggio' },
    { label: 'GitHub', icon: 'i-fa7-brands-github', href: 'https://github.com/andrea-salvalaggio' },
]
</script>

<template>
    <main class="editor">
        <div class="workspace" :class="{ 'is-peeking': peeking }">
            <header class="intro">
                <h1><CairnLogo /></h1>
                <p>A wallpaper that grows, <span class="intro-line">one stone at a time.</span></p>
                <button type="button" class="peek-toggle" :aria-label="peeking ? 'Back to editing' : 'Show preview'" @click="peeking = !peeking">
                    <UIcon :name="peeking ? 'i-lucide-x' : 'i-lucide-smartphone'" class="peek-icon" />
                </button>
            </header>

            <section class="preview" aria-label="Wallpaper preview">
                <span class="preview-grain" aria-hidden="true" />
                <IPhoneMockup :device="device" :svg="result.svg" :theme="form.theme" :time-zone="form.timeZone" :now="now" :focus="focus" />
            </section>

            <section class="form" :inert="peeking" @touchstart.passive="onSwipeStart" @touchmove.passive="onSwipeMove" @touchend="onSwipeEnd" @touchcancel="onSwipeEnd">
                <nav class="steps" aria-label="Steps">
                    <div class="steps-list">
                        <button v-for="(name, i) in steps" :key="name" type="button" class="steps-item" :class="{ 'is-done': i < step }"
                            :aria-label="name" :aria-current="i === step ? 'step' : undefined" :disabled="!canReach(i)" @click="step = i">
                            <svg class="steps-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                            <span class="steps-num">0{{ i + 1 }}</span>
                            <span class="steps-name">{{ name }}</span>
                        </button>
                    </div>
                </nav>

                <!-- out-in: the old step leaves before the new one enters, so the form never holds both.
                     Phones slide both at once instead, stacked in one grid cell so the page keeps its height. -->
                <div ref="stage" class="step-stage">
                <Transition :name="sheetLayout ? `step-${stepDir}` : 'field-swap'" :mode="sheetLayout ? undefined : 'out-in'"
                    :duration="sheetLayout ? { enter: 660, leave: 520 } : undefined" @enter="focusStep">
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
                            <input :value="form.titles[form.theme]" class="field-input" maxlength="48" :placeholder="defaultTitles[form.theme]" @input="onTitleInput" @focus="titleFocused = true" @blur="titleFocused = false">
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
                    <Transition name="field-swap" mode="out-in">
                    <div v-if="!otherModel" class="device-list" role="radiogroup" aria-label="iPhone model" @keydown="onRadioKeys">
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
                    <label v-else class="field-box">
                        <span class="sr-only">iPhone model</span>
                        <select v-model="form.model" class="field-input">
                            <option v-for="m in models" :key="m.model" :value="m.model">{{ m.model }}</option>
                        </select>
                        <UIcon name="i-lucide-chevrons-up-down" class="field-icon" />
                    </label>
                    </Transition>
                    <button type="button" class="device-toggle" @click="otherModel = !otherModel">
                        <Transition name="swap" mode="out-in">
                            <span :key="String(otherModel)">{{ otherModel ? 'Show the latest iPhones' : 'Another iPhone?' }}</span>
                        </Transition>
                    </button>
                    <label class="field-box tz-row">
                        <span class="tz-label">Time zone</span>
                        <select v-model="form.timeZone" class="field-input tz-select">
                            <option v-for="z in timeZones" :key="z.zone" :value="z.zone">{{ z.label }}</option>
                        </select>
                        <UIcon name="i-lucide-chevrons-up-down" class="field-icon" />
                    </label>
                </div>
                </Transition>
                </div>

                <Transition name="swap">
                    <p v-if="result.error && !result.error.field" class="ios-footnote form-error" role="alert">{{ result.error.message }}</p>
                </Transition>

                <div class="actions">
                    <button v-if="step > 0" type="button" class="ios-button ios-button--outline actions-back" aria-label="Back" @click="step--" @pointermove="trackGlow">
                        <UIcon name="i-lucide-chevron-left" class="ios-icon actions-back-icon" />
                        <span class="actions-back-label">Back</span>
                    </button>
                    <button v-if="step < steps.length - 1" type="button" class="ios-button ios-button--filled actions-main" :disabled="!canReach(step + 1)"
                        @click="step++" @pointermove="trackGlow">
                        Continue
                    </button>
                    <button v-else type="button" class="ios-button ios-button--filled actions-main" :disabled="!pngPath"
                        @click="guideOpen = true" @pointermove="trackGlow">
                        <UIcon name="i-heroicons-sparkles-20-solid" class="ios-icon" /> Set up your wallpaper
                    </button>
                    <div id="credits-slot" class="credits-slot" />
                </div>
            </section>

            <Transition name="field-swap">
                <button v-if="peeking" type="button" class="peek-back" @click="peeking = false">Back to editing</button>
            </Transition>
        </div>

        <SetupGuide v-model:open="guideOpen" :url="liveUrl" />

        <Teleport defer to="#credits-slot" :disabled="!sheetLayout">
        <footer class="credits">
            <p>Made by <a href="https://andreasalvalaggio.vercel.app/" target="_blank" rel="noopener">Andrea Salvalaggio</a></p>
            <nav class="credits-links" aria-label="Contact">
                <a v-for="link in contacts" :key="link.label" :href="link.href" :aria-label="link.label" :title="link.label"
                    target="_blank" rel="noopener">
                    <UIcon :name="link.icon" class="credits-icon" />
                </a>
            </nav>
        </footer>
        </Teleport>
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
    min-height: 100svh;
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
            padding-block: 0.875rem;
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
        width: 2.75rem;
        height: 2.75rem;
        margin: -0.875rem 0;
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
    font-size: clamp(#{$font-size-hero-sm}, 10.5vw, #{$font-size-hero});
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

.device-toggle {
    align-self: flex-start;
    margin: calc(-0.6875rem - #{$spacer-2}) $spacer-0 -0.6875rem;
    padding: 0.6875rem $spacer-0;
    font: inherit;
    font-size: $font-size-subhead;
    color: $tint;
    cursor: pointer;
    border: 0;
    background: none;

    @include hover {
        text-decoration: underline;
    }

    &:focus-visible {
        outline: 2px solid $tint;
        outline-offset: 2px;
        border-radius: $radius-1;
    }
}

.tz-row {
    cursor: pointer;
}

.tz-label {
    flex-shrink: 0;
}

.tz-select {
    color: $label-muted;
    text-align: right;
    text-align-last: right;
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
    display: flex;
    margin-bottom: $spacer-6;

    @include up($bp-md) {
        margin-bottom: 2.5rem;
    }
}

.steps-list {
    display: flex;
    gap: $spacer-2;
}

.steps-item {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    padding: $spacer-0;
    overflow: hidden;
    white-space: nowrap;
    color: $label-muted;
    cursor: pointer;
    border: 1.5px solid $gray-2;
    border-radius: $radius-pill;
    background-color: transparent;
    transition: width 520ms cubic-bezier(0.34, 1.3, 0.64, 1), background-color 300ms ease, border-color 300ms ease, color 300ms ease, transform 280ms cubic-bezier(0.22, 1, 0.36, 1);

    &.is-done,
    &[aria-current="step"] {
        color: $on-tint;
        border-color: $tint;
        background-color: $tint;
    }

    &[aria-current="step"] {
        width: 7.25rem;
        gap: 0.375rem;
    }

    &:not(:disabled, [aria-current="step"]) {
        @include hover {
            transform: scale(1.08);
        }
    }

    &:not(:disabled, .is-done, [aria-current="step"]) {
        @include hover {
            color: $label;
            border-color: $gray;
        }
    }

    &:active:not(:disabled) {
        transform: scale(0.96);
        transition-duration: 520ms, 300ms, 300ms, 300ms, 100ms;
    }

    &:disabled {
        opacity: 0.4;
        cursor: default;
    }

    &:focus-visible {
        outline: 2px solid $tint;
        outline-offset: 3px;
    }

    @include reduced-motion {
        transition: none;
    }
}

.steps-check {
    flex-shrink: 0;
    width: 0;
    height: 1rem;
    opacity: 0;
    transition: width 400ms $ease-out, opacity 250ms ease;

    fill: none;
    stroke: currentColor;
    stroke-width: 3.25;
    stroke-linecap: round;
    stroke-linejoin: round;

    .is-done & {
        width: 1rem;
        opacity: 1;
    }
}

.steps-num {
    max-width: 1.5rem;
    overflow: hidden;
    font-family: $font-mono;
    font-size: 0.75rem;
    font-weight: $font-weight-medium;
    transition: max-width 400ms $ease-out;

    .is-done & {
        max-width: 0;
    }
}

.steps-name {
    max-width: 0;
    overflow: hidden;
    font-size: 0.8125rem;
    font-weight: $font-weight-semibold;
    opacity: 0;
    transition: max-width 450ms $ease-out, opacity 250ms ease;

    [aria-current="step"] & {
        max-width: 4.5rem;
        opacity: 1;
        transition-delay: 0ms, 180ms;
    }
}

.steps-check,
.steps-num,
.steps-name {
    @include reduced-motion {
        transition: none;
    }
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

.step-stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr);

    > * {
        grid-area: 1 / 1;
    }
}

.step-next-enter-active,
.step-prev-enter-active {
    transition: transform 520ms $ease-out, opacity 360ms ease;

    > * {
        transition: transform 520ms $ease-out;
    }

    @each $n, $delay in (2: 45ms, 3: 90ms, 'n+4': 135ms) {
        > :nth-child(#{$n}) {
            transition-delay: $delay;
        }
    }
}

.step-next-leave-active,
.step-prev-leave-active {
    pointer-events: none;
    transition: transform 520ms $ease-out, opacity 240ms ease;

    > * {
        transition: transform 520ms $ease-out;
    }
}

@each $cls, $sign in (step-next-enter-from: 1, step-next-leave-to: -1, step-prev-enter-from: -1, step-prev-leave-to: 1) {
    .#{$cls} {
        opacity: 0;
        transform: translateX($sign * 32%);

        @each $n, $shift in (1: 36px, 2: 72px, 3: 108px, 'n+4': 144px) {
            > :nth-child(#{$n}) {
                transform: translateX($sign * $shift);
            }
        }
    }
}

@include reduced-motion {
    [class*="step-next-"],
    [class*="step-prev-"] {
        &,
        > * {
            transform: none !important;
        }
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
}

.credits-slot:empty {
    display: none;
}

.actions .actions-back {
    flex-shrink: 0;
    width: $pill-height;
    padding: $spacer-0;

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


.peek-toggle,
.peek-back {
    display: none;
}

@media #{$phone-portrait} {
    .workspace {
        grid-template-areas: "intro" "form";
        grid-template-rows: auto 1fr;
        min-height: 100svh;
    }

    .actions-main {
        font-size: $font-size-body;
    }

    .form {
        touch-action: pan-y;
    }

    .steps {
        position: sticky;
        top: calc(env(safe-area-inset-top) + 4.25rem);
        z-index: 2;
        margin-bottom: 2.25rem;
        padding-block: $spacer-3;
        background-color: $bg;
        box-shadow: 0 0 0 100vmax $bg;
        clip-path: inset(0 -100vmax);
    }

    .steps-item {
        width: 2.5rem;
        height: 2.5rem;

        &[aria-current="step"] {
            width: 8rem;
        }
    }

    .credits-slot {
        flex-basis: 100%;
        margin-top: $spacer-2;

        .credits {
            margin-top: $spacer-0;
            padding: $spacer-0;

            &::before {
                display: none;
            }
        }
    }

    .actions {
        position: sticky;
        bottom: 0;
        z-index: 2;
        margin-top: auto;
        padding: $spacer-3 $spacer-0 max(env(safe-area-inset-bottom), #{$spacer-3});
        background-color: $bg;
        box-shadow: 0 0 0 100vmax $bg;
        clip-path: inset(0 -100vmax);
    }

    .intro {
        position: sticky;
        top: 0;
        z-index: 4;
        padding: calc(env(safe-area-inset-top) + #{$spacer-3}) $spacer-0 $spacer-3;
        background-color: $bg;
        box-shadow: 0 0 0 100vmax $bg;
        clip-path: inset(0 -100vmax);

        p {
            display: none;
        }
    }

    .editor {
        gap: $spacer-0;
        padding-top: $spacer-0;
        overflow-x: clip;
    }

    .peek-toggle {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 2.75rem;
        height: 2.75rem;
        padding: $spacer-0;
        color: $label;
        cursor: pointer;
        border: 1px solid rgba($white, 0.12);
        border-radius: $radius-pill;
        background-color: rgba($grouped, 0.6);
    }

    .peek-icon {
        width: 1.125rem;
        height: 1.125rem;
    }

    .preview {
        position: fixed;
        inset: 0;
        z-index: 3;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: calc(env(safe-area-inset-top) + 4.75rem) $spacer-0 calc(env(safe-area-inset-bottom) + 5.5rem);
        container-type: size;
        background-color: $bg;
        visibility: hidden;
        opacity: 0;
        transition: opacity 300ms ease, visibility 0s 300ms;

        &::before,
        &::after {
            opacity: 0.75;
            filter: blur(48px);
        }

        &::before {
            inset: 22% 16% 30% 8%;
        }

        &::after {
            inset: 34% 8% 20% 18%;
        }

        :deep(.phone) {
            --screen: min(300px, 64cqw, calc((100cqh - #{$spacer-4}) / 2.25));
            scale: 0.96;
            transition: scale 550ms cubic-bezier(0.22, 1, 0.36, 1);
        }

        @include reduced-motion {
            transition: none;

            :deep(.phone) {
                transition: none;
            }
        }
    }

    .is-peeking .preview {
        visibility: visible;
        opacity: 1;
        transition: opacity 300ms ease;

        :deep(.phone) {
            scale: 1;
        }

        @include reduced-motion {
            transition: none;
        }
    }

    .peek-back {
        position: fixed;
        left: 50%;
        bottom: calc(env(safe-area-inset-bottom) + #{$spacer-4});
        z-index: 4;
        display: block;
        height: 3rem;
        padding: $spacer-0 1.375rem;
        font: inherit;
        font-size: $font-size-subhead;
        font-weight: $font-weight-semibold;
        color: $label;
        white-space: nowrap;
        cursor: pointer;
        border: 1px solid rgba($white, 0.14);
        border-radius: $radius-pill;
        background-color: rgba($grouped, 0.6);
        backdrop-filter: blur(20px);
        -webkit-backdrop-filter: blur(20px);
        translate: -50% 0;
    }
}
</style>
