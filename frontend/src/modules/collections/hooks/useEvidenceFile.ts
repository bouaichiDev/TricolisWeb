import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { collectionsApi } from '../api/collections.api'

/**
 * Un justificatif republié en URL d'objet. La route exige le jeton et l'organisation : un `src`
 * nu reviendrait en 401. L'URL est révoquée au démontage.
 */
export function useEvidenceFile(path: string, enabled: boolean) {
  const query = useQuery({
    queryKey: ['collection-evidence', path] as const,
    queryFn: () => collectionsApi.document(path),
    enabled,
    staleTime: 10 * 60 * 1000,
    retry: false,
  })
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (query.data === undefined) {
      setUrl(null)

      return
    }
    const objectUrl = URL.createObjectURL(query.data)
    setUrl(objectUrl)

    return () => URL.revokeObjectURL(objectUrl)
  }, [query.data])

  return { url, isPending: enabled && query.isPending, isError: query.isError }
}
