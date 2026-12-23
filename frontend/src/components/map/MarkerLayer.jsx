import { useMemo } from 'react'
import L from 'leaflet'
import { Circle, CircleMarker, Marker, Tooltip, useMapEvents } from 'react-leaflet'
import useMapStore from '@/store/mapStore'
import { placeGroup, PLACE_GROUPS } from '@/constants'
import { formatDistance } from '@/lib/format'

function pinIcon(color, label = '') {
  const svg = `
  <svg width="36" height="46" viewBox="0 0 32 42" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M16 2C9.373 2 4 7.373 4 14c0 8.5 12 26 12 26s12-17.5 12-26C28 7.373 22.627 2 16 2z"
      fill="${color}" stroke="#FFFFFF" stroke-width="2"/>
    <circle cx="16" cy="14" r="7" fill="white" opacity="0.95"/>
    <text x="16" y="17.5" font-size="10" font-weight="bold" fill="${color}" text-anchor="middle">${label}</text>
  </svg>`
  return L.divIcon({
    className: '',
    html: `<div style="filter:drop-shadow(0 4px 8px rgba(8,17,31,0.35))">${svg}</div>`,
    iconSize: [36, 46],
    iconAnchor: [18, 46],
  })
}

const ICONS = {
  site: pinIcon('#315CF5'),
  a: pinIcon('#315CF5', 'A'),
  b: pinIcon('#7C3AED', 'B'),
  pending: pinIcon('#8A94A3', '…'),
}

const round = (value) => Number(value.toFixed(6))
const position = (site) => [Number(site.latitude), Number(site.longitude)]

/** The mapped places behind the score, coloured by what they mean for the business. */
function Places({ analysis }) {
  const places = useMemo(
    () => (analysis.result?.nearby || []).filter((p) => p.lat != null && p.lon != null),
    [analysis],
  )
  return places.map((p, i) => {
    const group = placeGroup(p.category, analysis.business_type)
    const { color } = PLACE_GROUPS[group]
    return (
      <CircleMarker
        key={`${p.category}-${i}`}
        center={[p.lat, p.lon]}
        radius={group === 'competitors' ? 7 : 5}
        pathOptions={{ color: '#FFFFFF', weight: 1.5, fillColor: color, fillOpacity: 0.9 }}
      >
        <Tooltip direction="top" offset={[0, -4]}>
          <strong>{p.name || 'Unnamed'}</strong><br />
          {p.category.replace(/_/g, ' ')} · {formatDistance(p.distance_m)}
        </Tooltip>
      </CircleMarker>
    )
  })
}

export default function MarkerLayer() {
  const {
    selectedLat, selectedLon, selectCoordinates, radius, analysisResult, showPlaces,
    compareMode, compareStep, comparePin, locationA, locationB, compareAt,
  } = useMapStore()

  useMapEvents({
    click(e) {
      // Clicks stay valid when the world is shown more than once side by side.
      const point = e.latlng.wrap()
      const lat = round(point.lat)
      const lon = round(point.lng)
      if (compareMode) {
        if (compareStep !== 'complete') compareAt(lat, lon)
      } else {
        selectCoordinates(lat, lon)
      }
    },
  })

  if (compareMode) {
    return (
      <>
        {locationA && <Marker position={position(locationA)} icon={ICONS.a} />}
        {locationB && <Marker position={position(locationB)} icon={ICONS.b} />}
        {comparePin && <Marker position={comparePin} icon={ICONS.pending} />}
      </>
    )
  }

  if (selectedLat === null || selectedLon === null) return null
  return (
    <>
      <Circle
        center={[selectedLat, selectedLon]}
        radius={radius}
        interactive={false}
        pathOptions={{ color: '#315CF5', fillColor: '#315CF5', fillOpacity: 0.08, weight: 1.5, dashArray: '4, 4' }}
      />
      {analysisResult && showPlaces && <Places analysis={analysisResult} />}
      <Marker
        position={[selectedLat, selectedLon]}
        icon={ICONS.site}
        draggable
        eventHandlers={{
          dragend(e) {
            const { lat, lng } = e.target.getLatLng().wrap()
            selectCoordinates(round(lat), round(lng))
          },
        }}
      />
    </>
  )
}
