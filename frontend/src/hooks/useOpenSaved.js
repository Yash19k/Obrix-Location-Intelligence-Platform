import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import useMapStore from '@/store/mapStore'
import { resultOf, savedMeta } from '@/lib/analysis'

/** Show a saved place on the map, with the analysis it was saved with. */
export default function useOpenSaved() {
  const navigate = useNavigate()
  return useCallback((location) => {
    const meta = savedMeta(location)
    const map = useMapStore.getState()
    const id = meta.analysis_id || meta.analysisResult?.id
    map.exitCompareMode()
    if (id) {
      map.openAnalysis(id, { latitude: location.latitude, longitude: location.longitude, business_type: meta.business_type || map.businessType, radius_m: meta.radius_m || 1000 })
    } else {
      map.selectCoordinates(Number(location.latitude), Number(location.longitude))
      if (meta.business_type) map.setBusinessType(meta.business_type)
      if (meta.radius_m) map.setRadius(meta.radius_m)
      if (resultOf(meta.analysisResult)) useMapStore.setState({ analysisResult: meta.analysisResult, showPanel: true })
    }
    navigate('/analyze')
  }, [navigate])
}
