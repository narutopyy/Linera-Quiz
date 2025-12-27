// Quiz Arena - Sound Effects Manager
// Uses Web Audio API for reliable playback

class SoundManager {
    private audioContext: AudioContext | null = null
    private enabled: boolean = true

    private getContext(): AudioContext {
        if (!this.audioContext) {
            this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)()
        }
        return this.audioContext
    }

    // Resume audio context (needed after user interaction)
    async resume() {
        const ctx = this.getContext()
        if (ctx.state === 'suspended') {
            await ctx.resume()
        }
    }

    toggle(enabled: boolean) {
        this.enabled = enabled
    }

    // Generate a beep tone
    private playTone(frequency: number, duration: number, type: OscillatorType = 'sine', volume: number = 0.3) {
        if (!this.enabled) return

        try {
            const ctx = this.getContext()
            const oscillator = ctx.createOscillator()
            const gainNode = ctx.createGain()

            oscillator.connect(gainNode)
            gainNode.connect(ctx.destination)

            oscillator.frequency.value = frequency
            oscillator.type = type
            gainNode.gain.value = volume

            // Fade out
            gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration)

            oscillator.start(ctx.currentTime)
            oscillator.stop(ctx.currentTime + duration)
        } catch (e) {
            console.warn('Sound playback failed:', e)
        }
    }

    // Countdown beep (3, 2, 1)
    countdown() {
        this.playTone(800, 0.15, 'square', 0.2)
    }

    // Game start fanfare
    gameStart() {
        this.playTone(523, 0.15, 'square', 0.2) // C
        setTimeout(() => this.playTone(659, 0.15, 'square', 0.2), 150) // E
        setTimeout(() => this.playTone(784, 0.3, 'square', 0.2), 300) // G
    }

    // Correct answer ding
    correct() {
        this.playTone(880, 0.1, 'sine', 0.3) // A5
        setTimeout(() => this.playTone(1108, 0.2, 'sine', 0.3), 100) // C#6
    }

    // Wrong answer buzz
    wrong() {
        this.playTone(200, 0.3, 'sawtooth', 0.2)
    }

    // Time warning tick
    tick() {
        this.playTone(1000, 0.05, 'square', 0.1)
    }

    // Time's up alarm
    timeUp() {
        this.playTone(400, 0.2, 'square', 0.3)
        setTimeout(() => this.playTone(300, 0.3, 'square', 0.3), 200)
    }

    // Streak bonus sound
    streak() {
        this.playTone(523, 0.1, 'sine', 0.2)
        setTimeout(() => this.playTone(659, 0.1, 'sine', 0.2), 100)
        setTimeout(() => this.playTone(784, 0.1, 'sine', 0.2), 200)
        setTimeout(() => this.playTone(1046, 0.2, 'sine', 0.3), 300)
    }

    // Winner celebration
    winner() {
        const notes = [523, 659, 784, 1046, 784, 1046]
        notes.forEach((freq, i) => {
            setTimeout(() => this.playTone(freq, 0.15, 'square', 0.2), i * 150)
        })
    }
}

export const sounds = new SoundManager()
