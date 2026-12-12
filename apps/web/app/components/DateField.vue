<script setup lang="ts">
import { isIsoDate } from '@cairn/core'

/**
 * Day, month and year as three big boxes; focus moves on as each one fills.
 * The form keeps a plain YYYY-MM-DD string, or '' until the three parts make a real date.
 */
const model = defineModel<string>({ required: true })
defineProps<{ legend: string, invalid?: boolean }>()

const parts = [
    { key: 'day', label: 'Day', size: 2, placeholder: 'DD' },
    { key: 'month', label: 'Month', size: 2, placeholder: 'MM' },
    { key: 'year', label: 'Year', size: 4, placeholder: 'YYYY' },
] as const
type Key = typeof parts[number]['key']

const [y = '', m = '', d = ''] = model.value.split('-')
const value = reactive<Record<Key, string>>({ day: d, month: m, year: y })
const inputs = useTemplateRef<HTMLInputElement[]>('inputs')

function onInput(i: number, event: Event) {
    const input = event.target as HTMLInputElement
    const part = parts[i]!
    const digits = input.value.replace(/\D/g, '').slice(0, part.size)
    input.value = digits
    value[part.key] = digits
    const iso = `${value.year}-${value.month.padStart(2, '0')}-${value.day.padStart(2, '0')}`
    model.value = value.year.length === 4 && value.month && value.day && isIsoDate(iso) ? iso : ''
    if (digits.length === part.size) inputs.value?.[i + 1]?.focus()
}

function onKeydown(i: number, event: KeyboardEvent) {
    const input = event.target as HTMLInputElement
    if (event.key === 'Backspace' && !input.value && i > 0) {
        event.preventDefault()
        inputs.value?.[i - 1]?.focus()
    }
}
</script>

<template>
    <fieldset class="date-field">
        <legend class="field-label date-field-legend">{{ legend }}</legend>
        <div class="date-field-parts">
            <label v-for="(part, i) in parts" :key="part.key" class="date-field-part" :class="`date-field-part--${part.key}`">
                <span class="sr-only">{{ part.label }}</span>
                <input ref="inputs" :value="value[part.key]" class="field-box date-field-input" :class="{ 'is-invalid': invalid }"
                    inputmode="numeric" autocomplete="off" :maxlength="part.size" :placeholder="part.placeholder"
                    @input="onInput(i, $event)" @keydown="onKeydown(i, $event)" @focus="($event.target as HTMLInputElement).select()">
            </label>
        </div>
    </fieldset>
</template>

<style lang="scss" scoped>
.date-field {
    min-width: 0;
    margin: $spacer-0;
    padding: $spacer-0;
    border: 0;
}

.date-field-legend {
    margin-bottom: $spacer-2;
    padding: $spacer-0;
    transition: color 0.15s ease;

    .date-field:focus-within & {
        color: $tint;
    }
}

.date-field-parts {
    display: flex;
    gap: $spacer-3;
}

.date-field-part {
    flex: 2 1 0;
    min-width: 0;
    max-width: 6.5rem;

    &--year {
        flex-grow: 3;
        max-width: 10.5rem;
    }
}

.date-field-input {
    width: 100%;
    height: 4.25rem;
    padding: $spacer-0;
    font-family: $font-mono;
    font-size: 1.875rem;
    font-weight: $font-weight-medium;
    font-variant-numeric: tabular-nums;
    text-align: center;
    color: $label;
    outline: none;

    &::placeholder {
        color: $label-quaternary;
    }

    @include up($bp-md) {
        height: 5.25rem;
        font-size: 2.5rem;
    }
}
</style>
