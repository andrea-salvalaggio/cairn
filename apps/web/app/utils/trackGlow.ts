/** The hover glow on .ios-button sits under the pointer: CSS reads the position from these two variables. */
export function trackGlow(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return
    const button = event.currentTarget as HTMLElement
    const rect = button.getBoundingClientRect()
    button.style.setProperty('--mx', `${event.clientX - rect.left}px`)
    button.style.setProperty('--my', `${event.clientY - rect.top}px`)
}
