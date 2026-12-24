import 'leaflet/dist/leaflet.css'
import { useEffect, useRef } from 'react'
import { MapContainer, TileLayer, Circle, useMap, useMapEvents } from 'react-leaflet'

function MapInvalidator() {
  const map = useMap()
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 100)
    return () => clearTimeout(t)
  }, [map])
  return null
}
import L from 'leaflet'
import { Locate } from 'lucide-react'

// Fix Leaflet default icon paths for Vite
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconUrl: new URL('leaflet/dist/images/marker-icon.png', import.meta.url).href,
  iconRetinaUrl: new URL('leaflet/dist/images/marker-icon-2x.png', import.meta.url).href,
  shadowUrl: new URL('leaflet/dist/images/marker-shadow.png', import.meta.url).href,
})

function MapEventHandler({ onMoveEnd, onUserDrag }) {
  const map = useMap()
  useMapEvents({
    moveend: () => {
      const { lat, lng } = map.getCenter()
      onMoveEnd([lat, lng])
    },
    dragend: () => {
      const { lat, lng } = map.getCenter()
      onUserDrag([lat, lng])
    },
  })
  return null
}

function RecenterMap({ center }) {
  const map = useMap()
  const prevCenter = useRef(null)
  useEffect(() => {
    if (!prevCenter.current ||
        prevCenter.current[0] !== center[0] ||
        prevCenter.current[1] !== center[1]) {
      map.setView(center, map.getZoom())
      prevCenter.current = center
    }
  }, [center, map])
  return null
}

export default function MapPanel({ center, accuracy, onMoveEnd, onUserDrag, onLocate, dragHint }) {
  return (
    <div className="relative w-full h-full">
      <MapContainer
        center={center}
        zoom={17}
        style={{width: '100%', height: '100%'}}
        zoomControl={false}
        attributionControl={true}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="© OpenStreetMap contributors"
        />
        {accuracy != null && (
          <Circle
            center={center}
            radius={accuracy}
            pathOptions={{color: '#C2410C', fillColor: '#C2410C', fillOpacity: 0.1, weight: 1}}
          />
        )}
        <MapEventHandler onMoveEnd={onMoveEnd} onUserDrag={onUserDrag} />
        <RecenterMap center={center} />
        <MapInvalidator />
      </MapContainer>

      {/* Fixed center pin */}
      <div
        className="absolute top-1/2 left-1/2 z-[1000] pointer-events-none"
        style={{transform: 'translate(-50%, -100%)'}}
      >
        <svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 0C7.163 0 0 7.163 0 16c0 10 16 24 16 24s16-14 16-24C32 7.163 24.837 0 16 0z" fill="#C2410C"/>
          <circle cx="16" cy="16" r="6" fill="white"/>
        </svg>
      </div>

      {/* Drag hint chip */}
      <div className="absolute top-3 left-1/2 z-[1000] pointer-events-none" style={{transform: 'translateX(-50%)'}}>
        <span className="bg-gray-900/80 text-white text-xs px-3 py-1.5 rounded-full whitespace-nowrap">
          {dragHint}
        </span>
      </div>

      {/* Use my location button */}
      <button
        onClick={onLocate}
        className="absolute bottom-4 right-4 z-[1000] w-11 h-11 rounded-full bg-white shadow-md flex items-center justify-center"
        style={{minWidth: 44, minHeight: 44}}
        aria-label="Use my location"
      >
        <Locate size={20} className="text-sadak-brand" />
      </button>
    </div>
  )
}
