/**
 * Textures dessinées sur canvas (étiquettes de colis, panneaux, codes
 * d'emplacement) : aucune police ni image distante n'est chargée.
 */
import { CanvasTexture, SRGBColorSpace } from 'three'

const cache = new Map<string, CanvasTexture>()
const FONT = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif'

function make(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasTexture {
  const hit = cache.get(key)
  if (hit) return hit
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  cache.set(key, tex)
  return tex
}

function barcode(c: CanvasRenderingContext2D, seed: string, x: number, y: number, w: number, h: number) {
  let cursor = x
  let i = 0
  while (cursor < x + w) {
    const code = seed.charCodeAt(i % seed.length) + i
    const bar = 1 + (code % 3)
    c.fillRect(cursor, y, bar * 2, h)
    cursor += bar * 2 + 2 + (code % 2) * 2
    i++
  }
}

export type LabelKind = 'tricolis' | 'external' | 'provisional'

/** Étiquette de colis : référence lisible, code-barres et bandeau. */
export function packageLabel(text: string, kind: LabelKind): CanvasTexture {
  return make(`pkg:${kind}:${text}`, 256, 160, (c) => {
    c.fillStyle = kind === 'external' ? '#fff7d6' : '#ffffff'
    c.fillRect(0, 0, 256, 160)
    c.fillStyle = kind === 'tricolis' ? '#1e3a8a' : kind === 'provisional' ? '#ea580c' : '#78716c'
    c.fillRect(0, 0, 256, 34)
    c.fillStyle = '#ffffff'
    c.font = `bold 20px ${FONT}`
    c.fillText(kind === 'tricolis' ? 'TRICOLIS' : kind === 'provisional' ? 'PROVISOIRE' : 'TRANSPORTEUR AMONT', 10, 24)
    c.fillStyle = '#0f172a'
    c.font = `bold ${text.length > 13 ? 22 : 27}px ${FONT}`
    c.fillText(text, 10, 66)
    barcode(c, text, 10, 80, 236, 56)
    c.strokeStyle = '#0f172a'
    c.lineWidth = 3
    c.strokeRect(1.5, 1.5, 253, 157)
  })
}

/** Plaque de code d'emplacement (A-01, R-02…) posée sur le rayonnage. */
export function locationSign(code: string, tone: 'stock' | 'returns'): CanvasTexture {
  return make(`loc:${code}`, 128, 64, (c) => {
    c.fillStyle = tone === 'returns' ? '#f59e0b' : '#facc15'
    c.fillRect(0, 0, 128, 64)
    c.fillStyle = '#111827'
    c.font = `bold 34px ${FONT}`
    c.textAlign = 'center'
    c.fillText(code, 64, 44)
  })
}

/** Panneau d'enseigne (bâtiment, quai). */
export function signBoard(title: string, subtitle: string, bg = '#0f1d3a', accent = '#f59e0b'): CanvasTexture {
  return make(`sign:${title}:${subtitle}`, 512, 128, (c) => {
    c.fillStyle = bg
    c.fillRect(0, 0, 512, 128)
    c.fillStyle = accent
    c.fillRect(0, 108, 512, 20)
    c.fillStyle = '#ffffff'
    c.font = `bold 44px ${FONT}`
    c.fillText(title, 24, 58)
    c.font = `26px ${FONT}`
    c.fillStyle = '#cbd5e1'
    c.fillText(subtitle, 24, 94)
  })
}

/** Étiquette de palette (référence PAL-…). */
export function palletLabel(reference: string): CanvasTexture {
  return make(`pal:${reference}`, 256, 64, (c) => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, 256, 64)
    c.fillStyle = '#0f172a'
    c.font = `bold 30px ${FONT}`
    c.fillText(reference, 10, 42)
  })
}

/** Marquage au sol d'une zone (texte couché sur le sol). */
export function floorText(text: string, color: string): CanvasTexture {
  return make(`floor:${text}:${color}`, 512, 64, (c) => {
    c.clearRect(0, 0, 512, 64)
    c.fillStyle = color
    c.font = `bold 34px ${FONT}`
    c.textAlign = 'center'
    c.fillText(text.toUpperCase(), 256, 44)
  })
}
