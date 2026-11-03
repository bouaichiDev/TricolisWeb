import { MAX_PHOTO_SIDE, resizeFor } from '../photoSize'

describe('réduction des photos', () => {
  it.each([
    ['paysage', 4032, 3024, { width: 2048 }],
    ['portrait', 3024, 4032, { height: 2048 }],
    ['carré', 3000, 3000, { width: 2048 }],
    ['déjà petite', 1600, 1200, null],
    ['pile à la limite', 2048, 1536, null],
  ])('%s', (_label, width, height, expected) => {
    expect(resizeFor(width, height)).toEqual(expected)
  })

  it('environ 2048 px au plus, comme convenu', () => {
    expect(MAX_PHOTO_SIDE).toBe(2048)
  })
})
