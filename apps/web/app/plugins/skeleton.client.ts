const HOLD = 800
const FADE = 400
const FALLBACK = 2500

export default defineNuxtPlugin((nuxtApp) => {
    const loader = document.getElementById('__nuxt-loader')
    if (!loader) return
    loader.id = 'cairn-loader' // Nuxt finds the loader by this id to remove it
    const root = document.documentElement
    root.classList.add('is-loading') // holds the editor's entrance animations until the loader leaves

    const mounted = new Promise<void>(resolve => nuxtApp.hooks.hookOnce('app:suspense:resolve', () => resolve()))
    const landed = matchMedia('(prefers-reduced-motion: reduce)').matches
        ? new Promise<void>(resolve => setTimeout(resolve, 300))
        : new Promise<void>((resolve) => {
            loader.querySelector('.ld-stone--3')?.addEventListener('animationend', (e) => {
                if ((e as AnimationEvent).animationName === 'ld-fall') resolve()
            })
            setTimeout(resolve, FALLBACK)
        })

    Promise.all([mounted, landed]).then(() => setTimeout(() => {
        loader.classList.add('is-leaving')
        root.classList.remove('is-loading')
        setTimeout(() => loader.remove(), FADE)
    }, HOLD))
})
