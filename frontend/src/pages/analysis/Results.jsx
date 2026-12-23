/** /analyze/:requestId/results — a link to one analysis; it opens on the map. */

import { useEffect } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import useMapStore from '@/store/mapStore'

export default function Results() {
  const { requestId } = useParams()
  const openAnalysis = useMapStore((s) => s.openAnalysis)

  useEffect(() => {
    openAnalysis(requestId)
  }, [requestId, openAnalysis])

  return <Navigate to="/analyze" replace />
}
