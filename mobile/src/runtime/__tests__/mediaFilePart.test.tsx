import { convertFormDataAsync } from 'expo/src/winter/fetch/convertFormData'

/**
 * Le vrai convertisseur du `fetch` d'Expo, pas un simulacre : sur l'émulateur, la forme React Native faisait échouer
 * tout envoi de photo ou de signature (« Unsupported FormDataPart implementation »), classé à tort « réseau ».
 */
const formWith = (part: unknown) => ({ entries: () => [['file', part]] }) as unknown as FormData

describe('la pièce d’un média dans le formulaire', () => {
  it('la forme { uri, name, type } est refusée par le fetch d’Expo', async () => {
    await expect(convertFormDataAsync(formWith({ uri: 'file:///a.jpg', name: 'a.jpg', type: 'image/jpeg' }))).rejects.toThrow('Unsupported FormDataPart')
  })

  it('un objet qui donne ses octets passe, avec son nom et son type', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const { body } = await convertFormDataAsync(formWith({ name: 'a.png', type: 'image/png', bytes: async () => bytes }), 'B')
    const text = String.fromCharCode(...body)

    expect(text).toContain('filename="a.png"')
    expect(text).toContain('content-type: image/png')
    expect(body.length).toBeGreaterThan(bytes.length)
  })
})
