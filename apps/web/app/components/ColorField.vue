<script setup lang="ts">
import { DEFAULT_ACCENT } from '@cairn/core'

/**
 * Accent color: a row of swatches, the last one opening the full picker for any other color.
 * The form keeps a plain uppercase hex string.
 */
defineOptions({ inheritAttrs: false })
const model = defineModel<string>({ required: true })

// Cairn's ochre first, then iOS system colors that read well on the dark wallpaper.
const PRESETS = [
    { name: 'Ochre', hex: DEFAULT_ACCENT },
    { name: 'Red', hex: '#FF453A' },
    { name: 'Pink', hex: '#FF375F' },
    { name: 'Purple', hex: '#BF5AF2' },
    { name: 'Blue', hex: '#0A84FF' },
    { name: 'Teal', hex: '#40C8E0' },
    { name: 'Green', hex: '#30D158' },
]

const hex = computed({
    get: () => model.value.toUpperCase(),
    set: (value: string | undefined) => { if (value) model.value = value.toUpperCase() },
})
const custom = computed(() => !PRESETS.some(p => p.hex === hex.value))

// ARIA radio group: Tab reaches only the checked swatch, arrows move and select.
function onKeys(e: KeyboardEvent) {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]
    if (!step) return
    e.preventDefault()
    const items = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('[role="radio"]')]
    const next = items[(items.indexOf(e.target as HTMLButtonElement) + step + items.length) % items.length]
    next?.focus()
    if (next?.dataset.hex) hex.value = next.dataset.hex
}
</script>

<template>
    <div class="color-field" role="radiogroup" v-bind="$attrs" @keydown="onKeys">
        <button v-for="p in PRESETS" :key="p.hex" type="button" role="radio" class="color-swatch"
            :aria-checked="p.hex === hex" :tabindex="p.hex === hex ? 0 : -1" :aria-label="p.name" :data-hex="p.hex"
            :style="{ '--swatch': p.hex }" @click="hex = p.hex" />
        <UPopover :content="{ align: 'end', sideOffset: 8 }" modal>
            <button type="button" role="radio" class="color-swatch color-swatch--custom"
                :aria-checked="custom" :tabindex="custom ? 0 : -1" :aria-label="custom ? `Custom color ${hex}` : 'Custom color'"
                :style="custom ? { '--swatch': hex } : undefined" />
            <template #content>
                <div class="color-panel">
                    <UColorPicker v-model="hex" />
                    <span class="color-hex">{{ hex }}</span>
                </div>
            </template>
        </UPopover>
    </div>
</template>

<style lang="scss">
.color-field {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 2.75rem));
    padding: 5px;
    margin: -5px;
}

.color-swatch {
    display: grid;
    place-items: center;
    width: 100%;
    height: 2.75rem;
    padding: $spacer-0;
    cursor: pointer;
    border: 0;
    background: none;
    transition: transform 120ms $ease-out;

    &::before {
        content: "";
        width: min(2.25rem, 100%);
        aspect-ratio: 1;
        border-radius: $radius-pill;
        background: var(--swatch);
        box-shadow: inset 0 0 0 1px rgba($white, 0.15);
        transition: box-shadow 150ms ease;
    }

    @include hover {
        transform: scale(1.08);
    }

    &[aria-checked="true"]::before {
        box-shadow: 0 0 0 3px $bg, 0 0 0 5px var(--swatch);
    }

    &:active {
        transform: scale(0.92);
    }

    &:focus-visible {
        outline: none;

        &::before {
            outline: 2px solid $label;
            outline-offset: 4px;
        }
    }

    @include reduced-motion {
        transition: none;

        &::before {
            transition: none;
        }
    }

    &--custom {
        &::before {
            background: var(--swatch, conic-gradient(#FF453A, #FF9F0A, #FFD60A, #30D158, #40C8E0, #0A84FF, #BF5AF2, #FF375F, #FF453A));
        }

        &[aria-checked="true"]::before {
            box-shadow: 0 0 0 3px $bg, 0 0 0 5px $label;
        }
    }
}

.color-panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: $spacer-2;
    padding: $spacer-3;
}

.color-hex {
    font-size: $font-size-subhead;
    font-variant-numeric: tabular-nums;
    color: $label-muted;
}
</style>
