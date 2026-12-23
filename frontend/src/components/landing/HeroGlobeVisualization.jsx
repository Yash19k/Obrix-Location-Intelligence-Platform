import { Component, useMemo } from 'react'
import { Globe3D } from '@/components/ui/3d-globe'

const heroGlobeMarkers = [
  {
    lat: 23.0225,
    lng: 72.5714,
    label: 'Ahmedabad',
  },
  {
    lat: 40.7128,
    lng: -74.006,
    label: 'New York',
  },
  {
    lat: 51.5074,
    lng: -0.1278,
    label: 'London',
  },
  {
    lat: 35.6762,
    lng: 139.6503,
    label: 'Tokyo',
  },
  {
    lat: 25.2048,
    lng: 55.2708,
    label: 'Dubai',
  },
  {
    lat: 1.3521,
    lng: 103.8198,
    label: 'Singapore',
  },
  {
    lat: -33.8688,
    lng: 151.2093,
    label: 'Sydney',
  },
  {
    lat: 48.8566,
    lng: 2.3522,
    label: 'Paris',
  },
]

/** Decoration only: without WebGL the page works, just without the globe. */
class GlobeBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

export default function HeroGlobeVisualization() {
  const globeConfig = useMemo(
    () => ({
      radius: 2,
      showAtmosphere: false,
      bumpScale: 1.2,
      autoRotateSpeed: 0.3,
      enableZoom: false, // the wheel must scroll the page
      enablePan: false,
      minDistance: 3.8,
      maxDistance: 10,
      showWireframe: false,
      ambientIntensity: 0.95,
      pointLightIntensity: 1.7,
      backgroundColor: null, // transparent to blend with Obrix grid
    }),
    []
  )

  return (
    <div className="relative w-full max-w-2xl mx-auto flex items-center justify-center select-none">
      <GlobeBoundary>
        <Globe3D
          markers={heroGlobeMarkers}
          config={globeConfig}
          className="w-full h-[360px] sm:h-[460px] lg:h-[560px]"
        />
      </GlobeBoundary>
    </div>
  )
}
