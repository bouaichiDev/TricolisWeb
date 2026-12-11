import { useEffect, useState } from 'react'
import { Keyboard, Platform } from 'react-native'

/** Vrai tant que le clavier logiciel est ouvert. */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const [show, hide] = Platform.OS === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] as const : ['keyboardDidShow', 'keyboardDidHide'] as const
    const shown = Keyboard.addListener(show, () => setVisible(true))
    const hidden = Keyboard.addListener(hide, () => setVisible(false))
    return () => {
      shown.remove()
      hidden.remove()
    }
  }, [])

  return visible
}
