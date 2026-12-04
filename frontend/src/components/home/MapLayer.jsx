import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import L from 'leaflet'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const KATHMANDU = [27.7172, 85.324]

function mkDotIcon(color) {
  return L.divIcon({
    html: `<span style="display:block;width:12px;height:12px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.35);"></span>`,
    className: '',
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  })
}

export default function MapLayer({ pins, statusColors }) {
  return (
    <MapContainer
      center={KATHMANDU}
      zoom={13}
      style={{ height: '100%', width: '100%' }}
      scrollWheelZoom={false}
      dragging={false}
      zoomControl={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {pins.map(r => (
        r.latitude && r.longitude ? (
          <Marker
            key={r.id}
            position={[r.latitude, r.longitude]}
            icon={mkDotIcon(statusColors[r.status] || statusColors.pending)}
          >
            <Popup>
              <p className="font-semibold text-sm">{r.damage_type}</p>
              {r.address && <p className="text-xs text-gray-500">{r.address}</p>}
            </Popup>
          </Marker>
        ) : null
      ))}
    </MapContainer>
  )
}
