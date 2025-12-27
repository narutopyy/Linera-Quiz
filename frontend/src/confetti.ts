// Quiz Arena - Confetti Effect
// Canvas-based particle system for celebrations

interface Particle {
    x: number
    y: number
    vx: number
    vy: number
    color: string
    size: number
    rotation: number
    rotationSpeed: number
    life: number
}

class ConfettiManager {
    private canvas: HTMLCanvasElement | null = null
    private ctx: CanvasRenderingContext2D | null = null
    private particles: Particle[] = []
    private animationId: number | null = null
    private colors = [
        '#10b981', // emerald
        '#14b8a6', // teal
        '#22c55e', // green
        '#fbbf24', // amber
        '#f59e0b', // orange
        '#8b5cf6', // purple
        '#ec4899', // pink
    ]

    init() {
        // Create canvas if not exists
        if (!this.canvas) {
            this.canvas = document.createElement('canvas')
            this.canvas.id = 'confetti-canvas'
            this.canvas.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                pointer-events: none;
                z-index: 9999;
            `
            document.body.appendChild(this.canvas)
            this.ctx = this.canvas.getContext('2d')
            this.resize()
            window.addEventListener('resize', () => this.resize())
        }
    }

    private resize() {
        if (this.canvas) {
            this.canvas.width = window.innerWidth
            this.canvas.height = window.innerHeight
        }
    }

    // Burst confetti from a point
    burst(x?: number, y?: number, count: number = 50) {
        this.init()

        const centerX = x ?? window.innerWidth / 2
        const centerY = y ?? window.innerHeight / 3

        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5
            const velocity = 8 + Math.random() * 8

            this.particles.push({
                x: centerX,
                y: centerY,
                vx: Math.cos(angle) * velocity,
                vy: Math.sin(angle) * velocity - 5,
                color: this.colors[Math.floor(Math.random() * this.colors.length)],
                size: 6 + Math.random() * 6,
                rotation: Math.random() * Math.PI * 2,
                rotationSpeed: (Math.random() - 0.5) * 0.3,
                life: 1,
            })
        }

        if (!this.animationId) {
            this.animate()
        }
    }

    // Rain confetti from top
    rain(duration: number = 3000) {
        this.init()

        const startTime = Date.now()
        const interval = setInterval(() => {
            if (Date.now() - startTime > duration) {
                clearInterval(interval)
                return
            }

            for (let i = 0; i < 3; i++) {
                this.particles.push({
                    x: Math.random() * window.innerWidth,
                    y: -20,
                    vx: (Math.random() - 0.5) * 2,
                    vy: 3 + Math.random() * 3,
                    color: this.colors[Math.floor(Math.random() * this.colors.length)],
                    size: 6 + Math.random() * 6,
                    rotation: Math.random() * Math.PI * 2,
                    rotationSpeed: (Math.random() - 0.5) * 0.3,
                    life: 1,
                })
            }
        }, 50)

        if (!this.animationId) {
            this.animate()
        }
    }

    private animate() {
        if (!this.ctx || !this.canvas) return

        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)

        this.particles = this.particles.filter(p => {
            // Update physics
            p.vy += 0.2 // gravity
            p.x += p.vx
            p.y += p.vy
            p.rotation += p.rotationSpeed
            p.life -= 0.01
            p.vx *= 0.99 // air resistance

            // Draw particle
            if (p.life > 0 && p.y < this.canvas!.height + 50) {
                this.ctx!.save()
                this.ctx!.translate(p.x, p.y)
                this.ctx!.rotate(p.rotation)
                this.ctx!.fillStyle = p.color
                this.ctx!.globalAlpha = p.life
                this.ctx!.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6)
                this.ctx!.restore()
                return true
            }
            return false
        })

        if (this.particles.length > 0) {
            this.animationId = requestAnimationFrame(() => this.animate())
        } else {
            this.animationId = null
        }
    }

    clear() {
        this.particles = []
        if (this.ctx && this.canvas) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
        }
    }
}

export const confetti = new ConfettiManager()
