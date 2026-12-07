import { useEffect, useState, useRef, useCallback } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet.heat'
import 'leaflet.markercluster'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import 'leaflet.markercluster/dist/MarkerCluster.Default.css'
import {
  Search, Layers, MapPin as MapPinIcon, Thermometer, Plus,
  Navigation, ChevronDown, SlidersHorizontal, X,
  Construction, Lightbulb, ShieldAlert, Trash2, Leaf, ThumbsUp,
} from 'lucide-react'
import { useSettings } from '../context/SettingsContext'
import { useAuth } from '../context/AuthContext'
import { getReports, getHeatmap, upvoteReport, normalizeSeverity, getReportsByBbox } from '../api/reports'
import { searchPlace } from '../api/geo'
import { timeAgo } from '../utils/time'
import { getPhotoUrl } from '../utils/photo'
import { CATEGORIES, getCategory, getSubtype, LEGACY_TYPE_MAP } from '../constants/categories'
import Header from '../components/home/Header'

// ── Constants ────────────────────────────────────────────────────────────────
const KATHMANDU = [27.7172, 85.324]

const STATUS_COLOR = {
  pending:     '#B42318',
  in_progress: '#E0A100',
  fixed:       '#15803D',
}
const SEV_COL = {
  dangerous: '#8A1C12',
  serious:   '#7A5200',
  minor:     '#4B5563',
  // legacy fallbacks
  high:   '#8A1C12',
  medium: '#7A5200',
  low:    '#4B5563',
}
const STA_STYLE = {
  pending:     'bg-red-50 text-red-700 border-red-200',
  in_progress: 'bg-amber-50 text-amber-700 border-amber-200',
  fixed:       'bg-green-50 text-green-700 border-green-200',
}
const STA_LBL = { pending: 'Open', in_progress: 'In progress', fixed: 'Fixed' }
const STA_LBL_NP = { pending: 'खुला', in_progress: 'प्रगतिमा', fixed: 'समाधान' }
const SEV_LBL = { dangerous: 'Dangerous', serious: 'Serious', minor: 'Minor' }
const SEV_LBL_NP = { dangerous: 'खतरनाक', serious: 'गम्भीर', minor: 'सामान्य' }

// Lucide icon map for categories
const ICON_MAP = {
  roads: Construction,
  streetlights_property: Lightbulb,
  public_safety: ShieldAlert,
  garbage: Trash2,
  environment: Leaf,
}

// ── Pin SVG helper ────────────────────────────────────────────────────────────
function categoryIconSvg(catKey, fillColor = 'white') {
  // Each entry is an array of path `d` strings — lucide icons often need multiple paths.
  const paths = {
    roads: [
      'M2 20h20',
      'M6 20V10l6-8 6 8v10',
      'M9 20v-5h6v5',
    ],
    streetlights_property: [
      'M9 18h6',
      'M10 22h4',
      'M12 2a7 7 0 017 7c0 2.38-1.19 4.47-3 5.74V17a1 1 0 01-1 1H9a1 1 0 01-1-1v-2.26A7 7 0 0112 2z',
    ],
    public_safety: [
      'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
      'M12 8v4',
      'M12 16h.01',
    ],
    garbage: [
      'M3 6h18',
      'M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6',
      'M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2',
      'M10 11v6',
      'M14 11v6',
    ],
    environment: [
      'M17 8C8 10 5.9 16.17 3.82 20.09',
      'M4.14 19.75A6 6 0 0012 13.5',
      'M2.14 10.5A6 6 0 0012 13.5',
      'M12 2a9 9 0 019 9',
    ],
  }
  const dArr = paths[catKey]
  if (!dArr) return ''
  const pathEls = dArr.map(d => `<path d="${d}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="${fillColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${pathEls}</svg>`
}

// ── Custom map pins ───────────────────────────────────────────────────────────
function makeMapPin(r, isSelected = false, isHovered = false) {
  // Legacy reports without category: use a simple circle pin
  if (!r.category) {
    const bg = r.status === 'fixed' ? STATUS_COLOR.fixed
      : r.status === 'in_progress' ? STATUS_COLOR.in_progress
      : STATUS_COLOR.pending
    const ring = isSelected ? `box-shadow:0 0 0 6px rgba(21,128,61,0.25),0 3px 10px rgba(0,0,0,.3)` :
                 isHovered  ? `box-shadow:0 0 0 4px rgba(21,128,61,0.15),0 3px 10px rgba(0,0,0,.25)` :
                 `box-shadow:0 3px 10px rgba(0,0,0,.25)`
    return L.divIcon({
      className: '',
      iconAnchor: [18, 18],
      popupAnchor: [0, -22],
      html: `<div style="width:36px;height:36px;border-radius:50%;background:${bg};border:2px solid white;${ring};display:flex;align-items:center;justify-content:center;cursor:pointer">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
      </div>`,
    })
  }

  const bg = r.status === 'fixed' ? STATUS_COLOR.fixed
    : r.status === 'in_progress' ? STATUS_COLOR.in_progress
    : STATUS_COLOR.pending
  const iconColor = r.status === 'in_progress' ? '#17231C' : 'white'
  const iconSvg = categoryIconSvg(r.category, iconColor)
  const outerSize = isSelected || isHovered ? 44 : 36
  const outerPad = isSelected || isHovered ? 4 : 0
  const outerBg = isSelected ? 'rgba(21,128,61,0.25)' : isHovered ? 'rgba(21,128,61,0.15)' : 'transparent'

  return L.divIcon({
    className: '',
    iconAnchor: [outerSize / 2, outerSize / 2],
    popupAnchor: [0, -(outerSize / 2 + 4)],
    html: `<div style="width:${outerSize}px;height:${outerSize}px;border-radius:50%;background:${outerBg};display:flex;align-items:center;justify-content:center;padding:${outerPad}px">
      <div style="width:36px;height:36px;border-radius:50%;background:${bg};border:2px solid white;box-shadow:0 3px 10px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center;cursor:pointer">
        ${iconSvg || `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${iconColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>`}
      </div>
    </div>`,
  })
}

// ── Heat layer ────────────────────────────────────────────────────────────────
function HeatLayer({ points, visible }) {
  const map = useMap()
  const ref = useRef(null)
  useEffect(() => {
    if (!visible || !points.length) {
      ref.current?.remove()
      ref.current = null
      return
    }
    ref.current = L.heatLayer(
      points.map(p => [p.lat, p.lng, p.intensity]),
      { radius: 35, blur: 20, maxZoom: 17,
        gradient: { 0.2: '#00ff00', 0.5: '#ffff00', 0.8: '#ff6600', 1.0: '#ff0000' } }
    ).addTo(map)
    return () => { ref.current?.remove(); ref.current = null }
  }, [visible, points, map])
  return null
}

// ── Cluster + markers layer ───────────────────────────────────────────────────
function PinLayer({ reports, visible, onSelect, clusterPins = true, selectedId, hoveredId, isLoggedIn, onUpvote }) {
  const map = useMap()
  const gRef = useRef(null)
  const markersRef = useRef({})

  useEffect(() => {
    if (!visible) {
      if (gRef.current) { map.removeLayer(gRef.current); gRef.current = null }
      return
    }
    if (gRef.current) { map.removeLayer(gRef.current); gRef.current = null }
    markersRef.current = {}

    const grp = L.markerClusterGroup({
      maxClusterRadius: clusterPins ? 45 : 1,
      iconCreateFunction(c) {
        return L.divIcon({
          className: '',
          iconSize: [38, 38],
          iconAnchor: [19, 19],
          html: `<div style="width:38px;height:38px;border-radius:50%;background:#14532D;border:2px solid white;box-shadow:0 2px 8px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:13px">${c.getChildCount()}</div>`,
        })
      },
    })

    reports.forEach(r => {
      const isSel = r.id === selectedId
      const isHov = r.id === hoveredId
      const icon = makeMapPin(r, isSel, isHov)
      const m = L.marker([r.latitude, r.longitude], { icon, _rid: r.id })

      // Build popup HTML
      const badgeClass = r.status === 'fixed' ? 'background:#dcfce7;color:#15803d'
        : r.status === 'in_progress' ? 'background:#fef3c7;color:#92400e'
        : 'background:#fee2e2;color:#b42318'
      const sevCol = SEV_COL[r.severity] || '#9ca3af'
      const sevLbl = SEV_LBL[r.severity] || r.severity || ''
      const catObj = r.category ? getCategory(r.category) : null
      const subObj = r.category && r.subcategory ? getSubtype(r.category, r.subcategory) : null
      const catLabel = catObj ? catObj.labelEn : (r.damage_type ? r.damage_type.replace(/_/g, ' ') : 'Report')
      const subLabel = subObj ? subObj.labelEn : ''
      const areaName = r.area_name || r.address || ''
      const photoHtml = r.photo_url
        ? `<img src="${getPhotoUrl(r.photo_url)}" alt="photo" style="width:100%;max-height:160px;object-fit:cover;border-radius:8px;margin-bottom:8px" onerror="this.style.display='none'"/>`
        : ''
      // Anonymous guard: only show reporter line when not anonymous
      const reporterLine = (!r.is_anonymous && r.reporter?.name
        && r.reporter.name !== 'Anonymous citizen'
        && r.reporter.name !== 'You (anonymous)')
        ? `<p style="font-size:11px;color:#6b7280;margin:0 0 6px">by ${r.reporter.name}</p>`
        : ''
      const upvoteLabel = isLoggedIn
        ? `Upvote · ${r.upvotes}`
        : `Upvote · ${r.upvotes}`

      m.bindPopup(`
        <div style="min-width:220px;max-width:260px;font-family:system-ui,sans-serif">
          ${photoHtml}
          <p style="font-weight:700;font-size:13px;margin:0 0 4px;color:#111827">${catLabel}${subLabel ? ' · ' + subLabel : ''}</p>
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;flex-wrap:wrap">
            <span style="font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;${badgeClass}">${STA_LBL[r.status] || r.status}</span>
            <span style="font-size:11px;font-weight:600;color:${sevCol}">${sevLbl}</span>
          </div>
          ${areaName ? `<p style="font-size:11px;color:#6b7280;margin:0 0 4px;display:flex;align-items:center;gap:3px"><svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#6b7280" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>${areaName}</p>` : ''}
          <p style="font-size:11px;color:#9ca3af;margin:0 0 2px">${timeAgo(r.created_at)}</p>
          ${reporterLine}
          <hr style="border:none;border-top:1px solid #f3f4f6;margin:8px 0"/>
          <div style="display:flex;gap:8px">
            <button data-action="upvote" data-id="${r.id}"
              style="flex:1;background:#15803D;color:white;border:none;padding:8px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:4px">
              <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 00-6 0v4H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2v-9a2 2 0 00-2-2h-3z"/></svg>${upvoteLabel}
            </button>
            <a href="/reports/${r.id}"
              style="flex:1;display:flex;align-items:center;justify-content:center;background:#f9fafb;border:1.5px solid #e5e7eb;color:#374151;padding:8px;border-radius:8px;font-size:11px;font-weight:700;text-decoration:none">
              View report
            </a>
          </div>
          <div id="upvote-msg-${r.id}" style="margin-top:6px;font-size:11px;text-align:center;color:#6b7280"></div>
        </div>`, { maxWidth: 280 })

      m.on('click', () => onSelect(r))
      grp.addLayer(m)
      markersRef.current[r.id] = m
    })

    // Handle upvote button clicks inside popups
    map.on('popupopen', (e) => {
      const container = e.popup.getElement()
      if (!container) return
      const btn = container.querySelector('[data-action="upvote"]')
      if (!btn) return
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.getAttribute('data-id'))
        const msgEl = container.querySelector(`#upvote-msg-${id}`)
        if (!isLoggedIn) {
          if (msgEl) msgEl.textContent = 'Please log in to upvote.'
          return
        }
        try {
          btn.disabled = true
          const res = await onUpvote(id)
          if (res) btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 00-6 0v4H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2v-9a2 2 0 00-2-2h-3z"/></svg>Upvote · ${res.upvotes}`
          if (msgEl) msgEl.textContent = 'Upvoted!'
        } catch (err) {
          if (msgEl) msgEl.textContent = err?.response?.data?.detail || 'Could not upvote.'
          btn.disabled = false
        }
      })
    })

    map.addLayer(grp)
    gRef.current = grp
    return () => {
      map.off('popupopen')
      if (gRef.current) { map.removeLayer(gRef.current); gRef.current = null }
    }
  }, [visible, reports, map, clusterPins, selectedId, hoveredId, isLoggedIn, onUpvote])

  return null
}

// ── FlyTo ─────────────────────────────────────────────────────────────────────
function FlyTo({ target }) {
  const map = useMap()
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], 16, { duration: 1.2 })
  }, [target, map])
  return null
}

// ── Map bounds tracker (debounced 400ms) ──────────────────────────────────────
function MapBoundsTracker({ onBoundsChange }) {
  const map = useMap()
  const timerRef = useRef(null)
  useEffect(() => {
    const handler = () => {
      clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => {
        onBoundsChange(map.getBounds())
      }, 400)
    }
    map.on('moveend', handler)
    return () => {
      map.off('moveend', handler)
      clearTimeout(timerRef.current)
    }
  }, [map, onBoundsChange])
  return null
}

// ── Map zoom controller ───────────────────────────────────────────────────────
function MapController({ mapRef }) {
  const map = useMap()
  useEffect(() => { mapRef.current = map }, [map, mapRef])
  return null
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function reporterLine(r) {
  if (r.is_anonymous || !r.reporter?.name
    || r.reporter.name === 'Anonymous citizen'
    || r.reporter.name === 'You (anonymous)') return null
  return `by ${r.reporter.name}`
}

function categoryLabel(r) {
  if (r.category) {
    const cat = getCategory(r.category)
    const sub = r.subcategory ? getSubtype(r.category, r.subcategory) : null
    if (cat && sub) return `${cat.labelEn} · ${sub.labelEn}`
    if (cat) return cat.labelEn
  }
  if (r.damage_type) return r.damage_type.replace(/_/g, ' ')
  return 'Report'
}

// ── Main ──────────────────────────────────────────────────────────────────────
export default function MapView() {
  const { user, isLoggedIn } = useAuth()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  const mp   = settings?.map     || {}
  const priv = settings?.privacy || {}
  const lang = settings?.language || 'en'

  // Filter state — read from URL on mount
  const [catF,  setCat]  = useState(() => searchParams.get('category') || 'all')
  const [sevF,  setSev]  = useState(() => searchParams.get('severity') || 'all')
  const [staF,  setSta]  = useState(() => searchParams.get('status')   || 'all')
  const [sortBy, setSort] = useState(() => 'newest') // updated to 'nearest' once userLoc known

  const [allReports, setAll]       = useState([])
  const [heatPts,    setHeat]      = useState([])
  const [loading,    setLoading]   = useState(true)
  const [view,       setView]      = useState(() => mp.default_view || localStorage.getItem('ss_view') || 'pins')
  const [switching,  setSwitching] = useState(false)
  const [selected,   setSelected]  = useState(null)
  const [flyTarget,  setFly]       = useState(null)
  const [hoveredId,  setHovered]   = useState(null)
  const [mapBounds,  setBounds]    = useState(null)
  const [userLoc,    setUserLoc]   = useState(null)

  // Search
  const [searchQ,      setSearchQ]      = useState('')
  const [geoResults,   setGeoResults]   = useState([])
  const [searchOpen,   setSearchOpen]   = useState(false)
  const searchTimer = useRef(null)

  // Mobile
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const [sheetHeight, setSheetHeight] = useState('peek') // peek | half | full
  const sheetRef = useRef(null)
  const dragStartY = useRef(null)

  const mapRef = useRef(null)
  const cardRefs = useRef({})
  const mobileScrollRef = useRef(null)

  // Sync URL when filters change
  useEffect(() => {
    const p = {}
    if (catF !== 'all') p.category = catF
    if (staF !== 'all') p.status   = staF
    if (sevF !== 'all') p.severity = sevF
    setSearchParams(p, { replace: true })
  }, [catF, staF, sevF])

  // Apply saved default view when settings load
  useEffect(() => { if (mp.default_view) setView(mp.default_view) }, [mp.default_view])

  // Initial report fetch
  useEffect(() => {
    getReports({ limit: 100 })
      .then(r => setAll(r.data.map(normalizeSeverity)))
      .finally(() => setLoading(false))
  }, [])

  // Heatmap fetch
  useEffect(() => {
    if (view === 'heat' && !heatPts.length)
      getHeatmap().then(r => setHeat(r.data)).catch(() => {})
  }, [view])

  // Bbox fetch when map moves
  const handleBoundsChange = useCallback((bounds) => {
    if (!bounds) return
    setBounds(bounds)
    const ne = bounds.getNorthEast()
    const sw = bounds.getSouthWest()
    getReportsByBbox(
      { min_lat: sw.lat, max_lat: ne.lat, min_lng: sw.lng, max_lng: ne.lng },
      { limit: 100 }
    ).then(r => setAll(r.data.map(normalizeSeverity))).catch(() => {})
  }, [])

  // Search debounce
  const handleSearchChange = (q) => {
    setSearchQ(q)
    clearTimeout(searchTimer.current)
    if (!q.trim()) { setGeoResults([]); setSearchOpen(false); return }
    searchTimer.current = setTimeout(async () => {
      try {
        const res = await searchPlace(q)
        setGeoResults(res.data || [])
        setSearchOpen(true)
      } catch { setGeoResults([]) }
    }, 300)
  }

  const pickGeoResult = (r) => {
    setSearchQ(r.display_name)
    setGeoResults([])
    setSearchOpen(false)
    setFly({ lat: parseFloat(r.lat), lng: parseFloat(r.lon) })
  }

  const switchView = (m) => {
    if (m === view) return
    setSwitching(true)
    setTimeout(() => { setView(m); localStorage.setItem('ss_view', m); setSwitching(false) }, 350)
  }

  const locateMe = () => {
    navigator.geolocation?.getCurrentPosition(
      pos => {
        setUserLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setFly({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        // Auto-switch to nearest sort when location first becomes known
        setSort(prev => prev === 'newest' ? 'nearest' : prev)
      },
      () => {}
    )
  }

  const handleUpvote = async (id) => {
    const res = await upvoteReport(id)
    setAll(prev => prev.map(x => x.id === id ? normalizeSeverity(res.data) : x))
    return res.data
  }

  // Sort
  const sorted = [...allReports].sort((a, b) => {
    if (sortBy === 'newest')  return new Date(b.created_at) - new Date(a.created_at)
    if (sortBy === 'upvotes') return b.upvotes - a.upvotes
    if (sortBy === 'nearest' && userLoc) {
      return haversineKm(userLoc.lat, userLoc.lng, a.latitude, a.longitude)
        - haversineKm(userLoc.lat, userLoc.lng, b.latitude, b.longitude)
    }
    return new Date(b.created_at) - new Date(a.created_at)
  })

  // Filter (also apply bounds filter for sidebar list)
  const filtered = sorted.filter(r => {
    if (mp.show_fixed === false && r.status === 'fixed') return false
    if (sevF !== 'all' && r.severity !== sevF) return false
    if (staF !== 'all' && r.status !== staF)   return false
    if (catF !== 'all') {
      if (r.category) {
        if (r.category !== catF) return false
      } else {
        // Legacy: check damage_type -> LEGACY_TYPE_MAP
        const mapped = r.damage_type ? LEGACY_TYPE_MAP[r.damage_type] : null
        if (!mapped || mapped[0] !== catF) return false
      }
    }
    return true
  })

  // For the sidebar: only show reports in current map bounds
  const visibleFiltered = filtered.filter(r => {
    if (!mapBounds) return true
    return mapBounds.contains([r.latitude, r.longitude])
  })

  // Counts
  const C = {
    all:       allReports.length,
    dangerous: allReports.filter(r => r.severity === 'dangerous').length,
    serious:   allReports.filter(r => r.severity === 'serious').length,
    minor:     allReports.filter(r => r.severity === 'minor').length,
    pending:   allReports.filter(r => r.status === 'pending').length,
    in_progress: allReports.filter(r => r.status === 'in_progress').length,
    fixed:     allReports.filter(r => r.status === 'fixed').length,
  }

  // Category counts for chips
  const catCounts = { all: allReports.length }
  Object.keys(CATEGORIES).forEach(k => {
    catCounts[k] = allReports.filter(r => {
      if (r.category) return r.category === k
      const mapped = r.damage_type ? LEGACY_TYPE_MAP[r.damage_type] : null
      return mapped && mapped[0] === k
    }).length
  })

  const selectReport = (r) => {
    setSelected(r.id)
    setFly({ lat: r.latitude, lng: r.longitude })
    // Scroll desktop sidebar card into view
    setTimeout(() => {
      cardRefs.current[r.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      // Scroll mobile card into view
      const mobileCard = cardRefs.current[`mob_${r.id}`]
      if (mobileCard && mobileScrollRef.current) {
        mobileScrollRef.current.scrollTo({
          left: mobileCard.offsetLeft - 16,
          behavior: 'smooth',
        })
      }
    }, 100)
  }

  // Active filter count (for mobile badge)
  const activeFilterCount = (catF !== 'all' ? 1 : 0) + (staF !== 'all' ? 1 : 0) + (sevF !== 'all' ? 1 : 0)

  // Mobile sheet drag handlers
  const handleSheetDragStart = (e) => {
    dragStartY.current = e.type === 'touchstart' ? e.touches[0].clientY : e.clientY
  }
  const handleSheetDragEnd = (e) => {
    if (dragStartY.current === null) return
    const endY = e.type === 'touchend' ? e.changedTouches[0].clientY : e.clientY
    const delta = dragStartY.current - endY
    if (delta > 60) setSheetHeight(h => h === 'peek' ? 'half' : 'full')
    else if (delta < -60) setSheetHeight(h => h === 'full' ? 'half' : 'peek')
    dragStartY.current = null
  }

  // Bottom nav height — kept in sync with BottomNav.jsx via the CSS var --nav-h
  // which includes env(safe-area-inset-bottom). Fallback 64px for JS calculations.
  const BOTTOM_NAV_H = 64
  const NAV_H_CSS = 'var(--nav-h, 64px)'

  const sheetHeightPx = { peek: 200, half: '50vh', full: '90vh' }[sheetHeight]

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col bg-[#F7F6F1]" style={{ height: '100vh', fontFamily: "'Inter',system-ui,sans-serif" }}>
      <style>{`
        @keyframes slideUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
        @keyframes ddFade{from{opacity:0;transform:translateY(-6px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}
        .dd-anim{animation:ddFade .14s ease-out forwards}
        .chip-btn{transition:all .15s ease}
        .sidebar-card:hover{background:#fafafa}
        .sheet-transition{transition:height .25s ease}
        ::-webkit-scrollbar{width:4px;height:4px}
        ::-webkit-scrollbar-track{background:transparent}
        ::-webkit-scrollbar-thumb{background:#d1d5db;border-radius:2px}
      `}</style>

      {/* ═══ DESKTOP HEADER (md+) ═══ */}
      <div className="hidden md:block shrink-0 z-30">
        <Header activeNav="map" />
      </div>

      {/* ═══ MOBILE TOP BAR (< md) ═══ */}
      <div className="md:hidden fixed top-0 left-0 right-0 z-[500] bg-white/95 backdrop-blur-sm shadow-sm">
        <div className="flex items-center gap-2 px-3 py-2">
          {/* Search */}
          <div className="flex-1 relative flex items-center bg-[#F7F6F1] border border-[#E5E3DA] rounded-xl px-3 gap-2">
            <Search size={14} className="text-[#4B5563] shrink-0" />
            <input
              value={searchQ}
              onChange={e => handleSearchChange(e.target.value)}
              placeholder={lang === 'np' ? 'ठाउँ खोज्नुस्…' : 'Search place…'}
              className="flex-1 bg-transparent text-sm py-2 text-[#17231C] placeholder-[#4B5563]/60 focus:outline-none"
            />
          </div>
          {/* Filters button */}
          <button
            onClick={() => setMobileFiltersOpen(true)}
            className="relative flex items-center gap-1.5 bg-white border border-[#E5E3DA] rounded-xl px-3 py-2 text-xs font-semibold text-[#17231C]"
          >
            <SlidersHorizontal size={14} />
            Filters
            {activeFilterCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#B42318] text-white text-[9px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
          {/* Layers button */}
          <button
            onClick={() => switchView(view === 'pins' ? 'heat' : 'pins')}
            className={`flex items-center justify-center w-9 h-9 rounded-xl border border-[#E5E3DA] ${view === 'heat' ? 'bg-[#15803D] text-white' : 'bg-white text-[#4B5563]'}`}
          >
            <Layers size={16} />
          </button>
        </div>
        {/* Category chips strip */}
        <div className="overflow-x-auto flex gap-2 px-3 pb-2 no-scrollbar" style={{ scrollbarWidth: 'none' }}>
          <button
            onClick={() => setCat('all')}
            className={`chip-btn flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border ${catF === 'all' ? 'bg-[#14532D] text-white border-[#14532D]' : 'bg-white text-[#4B5563] border-[#E5E3DA]'}`}
          >
            All · {catCounts.all}
          </button>
          {Object.values(CATEGORIES).map(cat => {
            const Icon = ICON_MAP[cat.key]
            return (
              <button
                key={cat.key}
                onClick={() => setCat(cat.key)}
                className={`chip-btn flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${catF === cat.key ? 'bg-[#14532D] text-white border-[#14532D]' : 'bg-white text-[#4B5563] border-[#E5E3DA]'}`}
              >
                {Icon && <Icon size={12} />}
                {cat.labelEn} · {catCounts[cat.key] || 0}
              </button>
            )
          })}
        </div>
      </div>

      {/* ═══ BODY ═══ */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── DESKTOP LEFT PANEL (md+) ── */}
        <aside className="hidden md:flex flex-col bg-white border-r border-[#E5E3DA] shrink-0 overflow-hidden" style={{ width: 400 }}>

          {/* Search box */}
          <div className="px-4 pt-4 pb-2 relative">
            <div className="flex items-center bg-[#F7F6F1] border border-[#E5E3DA] rounded-xl px-3 gap-2">
              <Search size={15} className="text-[#4B5563] shrink-0" />
              <input
                value={searchQ}
                onChange={e => handleSearchChange(e.target.value)}
                placeholder={lang === 'np' ? 'ठाउँ खोज्नुस्…' : 'Search place…'}
                className="flex-1 bg-transparent text-sm py-2.5 text-[#17231C] placeholder-[#4B5563]/60 focus:outline-none"
              />
              {searchQ && (
                <button onClick={() => { setSearchQ(''); setGeoResults([]); setSearchOpen(false) }}>
                  <X size={14} className="text-[#4B5563]" />
                </button>
              )}
            </div>
            {searchOpen && geoResults.length > 0 && (
              <div className="absolute left-4 right-4 top-full mt-1 bg-white border border-[#E5E3DA] rounded-xl shadow-lg z-10 overflow-hidden">
                {geoResults.map((r, i) => (
                  <button key={i} onClick={() => pickGeoResult(r)}
                    className="w-full text-left px-4 py-2.5 text-xs text-[#17231C] hover:bg-[#F7F6F1] border-b border-[#E5E3DA] last:border-0 truncate">
                    <MapPinIcon size={11} className="inline mr-1 text-[#4B5563]" />
                    {r.display_name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Category chips */}
          <div className="px-4 py-2 flex flex-wrap gap-2">
            <button
              onClick={() => setCat('all')}
              className={`chip-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${catF === 'all' ? 'bg-[#14532D] text-white border-[#14532D]' : 'bg-[#F7F6F1] text-[#4B5563] border-[#E5E3DA] hover:border-[#15803D]'}`}
            >
              All · {catCounts.all}
            </button>
            {Object.values(CATEGORIES).map(cat => {
              const Icon = ICON_MAP[cat.key]
              return (
                <button
                  key={cat.key}
                  onClick={() => setCat(cat.key)}
                  className={`chip-btn flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${catF === cat.key ? 'bg-[#14532D] text-white border-[#14532D]' : 'bg-[#F7F6F1] text-[#4B5563] border-[#E5E3DA] hover:border-[#15803D]'}`}
                >
                  {Icon && <Icon size={12} />}
                  {cat.labelEn} · {catCounts[cat.key] || 0}
                </button>
              )
            })}
          </div>

          {/* Status segmented control */}
          <div className="px-4 py-2">
            <p className="text-xs font-semibold text-[#4B5563] mb-2">{lang === 'np' ? 'स्थिति' : 'Status'}</p>
            <div className="flex bg-[#F7F6F1] rounded-xl p-1 gap-0.5">
              {[
                { v: 'all', l: 'All' },
                { v: 'pending', l: 'Open' },
                { v: 'in_progress', l: 'In progress' },
                { v: 'fixed', l: 'Fixed' },
              ].map(({ v, l }) => (
                <button
                  key={v}
                  onClick={() => setSta(v)}
                  className={`flex-1 text-xs py-1.5 rounded-lg font-medium transition-all ${staF === v ? 'bg-white shadow-sm text-[#17231C] font-semibold' : 'text-[#4B5563]'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Severity chips */}
          <div className="px-4 py-2">
            <p className="text-xs font-semibold text-[#4B5563] mb-2">{lang === 'np' ? 'गम्भीरता' : 'Severity'}</p>
            <div className="flex gap-2">
              {[
                { v: 'all',       l: 'All',       active: 'bg-[#14532D] text-white border-[#14532D]' },
                { v: 'dangerous', l: 'Dangerous',  active: 'bg-red-100 text-red-700 border-red-300' },
                { v: 'serious',   l: 'Serious',    active: 'bg-amber-100 text-amber-700 border-amber-300' },
                { v: 'minor',     l: 'Minor',      active: 'bg-green-100 text-green-700 border-green-300' },
              ].map(({ v, l, active }) => (
                <button
                  key={v}
                  onClick={() => setSev(v)}
                  className={`chip-btn flex-1 px-2 py-1.5 rounded-full text-xs font-semibold border ${sevF === v ? active : 'bg-[#F7F6F1] text-[#4B5563] border-[#E5E3DA] hover:border-[#15803D]'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Count + sort */}
          <div className="px-4 py-2 flex items-center justify-between">
            <p className="text-xs text-[#4B5563]">
              <span className="font-bold text-[#17231C]">{visibleFiltered.length}</span> reports in this area
            </p>
            <div className="flex items-center gap-1">
              <select
                value={sortBy}
                onChange={e => setSort(e.target.value)}
                className="border border-[#E5E3DA] rounded-lg px-2 py-1 text-xs bg-white text-[#4B5563] focus:outline-none"
              >
                <option value="nearest">Nearest</option>
                <option value="upvotes">Most upvoted</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>

          {/* Report card list */}
          <div className="flex-1 overflow-y-auto">
            {loading && <div className="text-center py-10 text-[#4B5563] text-xs">{lang === 'np' ? 'लोड हुँदैछ…' : 'Loading…'}</div>}
            {visibleFiltered.map(r => {
              const isSel = selected === r.id
              const badgeClass = STA_STYLE[r.status] || STA_STYLE.pending
              const sevColor = SEV_COL[r.severity] || '#9ca3af'

              return (
                <button
                  key={r.id}
                  ref={el => { cardRefs.current[r.id] = el }}
                  onClick={() => selectReport(r)}
                  onMouseEnter={() => setHovered(r.id)}
                  onMouseLeave={() => setHovered(null)}
                  className={`w-full text-left px-4 py-3 border-b border-[#E5E3DA] transition-colors sidebar-card ${isSel ? 'bg-green-50' : ''}`}
                  style={isSel ? { borderLeft: '3px solid #15803D' } : { borderLeft: '3px solid transparent' }}
                >
                  <div className="flex gap-3">
                    {/* Photo thumbnail */}
                    {r.photo_url && (
                      <img
                        src={getPhotoUrl(r.photo_url)}
                        alt=""
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
                        onError={e => { e.target.style.display = 'none' }}
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-[#17231C] truncate">{categoryLabel(r)}</p>
                      {(r.area_name || r.address) && (
                        <p className="text-xs text-[#4B5563] truncate mt-0.5">
                          <MapPinIcon size={10} className="inline mr-0.5" />
                          {r.area_name || r.address}
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${badgeClass}`}>
                          {STA_LBL[r.status] || r.status}
                        </span>
                        <span className="text-xs font-medium" style={{ color: sevColor }}>
                          {SEV_LBL[r.severity] || r.severity}
                        </span>
                        <span className="text-xs text-[#4B5563]"><ThumbsUp size={10} className="inline mr-0.5" /> {r.upvotes}</span>
                        <span className="text-xs text-[#4B5563]">{timeAgo(r.created_at)}</span>
                      </div>
                    </div>
                  </div>
                </button>
              )
            })}
            {!loading && visibleFiltered.length === 0 && (
              <div className="text-center py-12">
                <p className="text-[#4B5563] text-xs">No reports match the current filters</p>
              </div>
            )}
          </div>
        </aside>

        {/* ── MAP AREA ── */}
        <div className="relative flex-1" style={{ paddingBottom: 0 }}>
          {/* On mobile, the bottom sheet (200px peek) + nav (64px) cover the map.
              We don't pad the MapContainer itself — Leaflet handles that via its
              own bounds, but we adjust the initial view center offset instead.
              The sheet is transparent to touch events on the map portion above it. */}
          {switching && (
            <div className="absolute inset-0 z-[1500] bg-white/70 backdrop-blur-sm flex items-center justify-center">
              <div className="bg-white rounded-2xl shadow-lg px-5 py-3 text-sm font-medium text-[#17231C] flex items-center gap-2">
                <svg className="animate-spin h-4 w-4 text-[#15803D]" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>
                Switching view…
              </div>
            </div>
          )}

          <MapContainer
            center={KATHMANDU}
            zoom={mp.default_zoom || 12}
            style={{ height: '100%', width: '100%' }}
            zoomControl={false}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {flyTarget && <FlyTo target={flyTarget} />}
            <MapController mapRef={mapRef} />
            <MapBoundsTracker onBoundsChange={handleBoundsChange} />
            <PinLayer
              reports={filtered}
              visible={view === 'pins' && !switching}
              onSelect={selectReport}
              clusterPins={mp.cluster_pins !== false}
              selectedId={selected}
              hoveredId={hoveredId}
              isLoggedIn={isLoggedIn}
              onUpvote={handleUpvote}
            />
            <HeatLayer points={heatPts} visible={view === 'heat' && !switching} />
          </MapContainer>

          {/* ── Desktop map controls top-right ── */}
          <div className="hidden md:flex absolute top-3 right-3 z-[400] flex-col gap-2">
            {/* Pins / Heatmap toggle */}
            <div className="flex bg-white rounded-xl shadow-md border border-[#E5E3DA] overflow-hidden">
              <button
                onClick={() => switchView('pins')}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-all ${view === 'pins' ? 'bg-[#15803D] text-white' : 'text-[#4B5563] hover:bg-[#F7F6F1]'}`}
              >
                <MapPinIcon size={14} /> Pins
              </button>
              <button
                onClick={() => switchView('heat')}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold transition-all ${view === 'heat' ? 'bg-[#15803D] text-white' : 'text-[#4B5563] hover:bg-[#F7F6F1]'}`}
              >
                <Thermometer size={14} /> Heatmap
              </button>
            </div>
            {/* Zoom +/− */}
            <div className="flex flex-col bg-white rounded-xl shadow-md border border-[#E5E3DA] overflow-hidden">
              <button
                onClick={() => mapRef.current?.zoomIn()}
                className="px-3 py-2 text-lg font-bold text-[#4B5563] hover:bg-[#F7F6F1] leading-none border-b border-[#E5E3DA]"
              >+</button>
              <button
                onClick={() => mapRef.current?.zoomOut()}
                className="px-3 py-2 text-lg font-bold text-[#4B5563] hover:bg-[#F7F6F1] leading-none"
              >−</button>
            </div>
            {/* My location */}
            <button
              onClick={locateMe}
              className="flex items-center justify-center w-10 h-10 bg-white rounded-xl shadow-md border border-[#E5E3DA] text-[#4B5563] hover:text-[#15803D] hover:bg-[#F7F6F1] transition-colors"
              title="My location"
            >
              <Navigation size={16} />
            </button>
          </div>

          {/* ── Legend bottom-left (desktop) ── */}
          <div className="hidden md:block absolute bottom-6 left-3 z-[400] bg-white rounded-xl shadow-md border border-[#E5E3DA] px-3 py-2.5">
            {[
              ['#B42318', lang === 'np' ? 'खुला' : 'Open'],
              ['#E0A100', lang === 'np' ? 'प्रगतिमा' : 'In progress'],
              ['#15803D', lang === 'np' ? 'समाधान' : 'Fixed'],
            ].map(([c, l]) => (
              <div key={l} className="flex items-center gap-2 text-xs text-[#17231C] mb-1 last:mb-0">
                <span className="w-3 h-3 rounded-full shrink-0" style={{ background: c }} />
                {l}
              </div>
            ))}
            <p className="text-xs text-[#4B5563] mt-1.5 border-t border-[#E5E3DA] pt-1.5">
              {lang === 'np' ? 'आइकनले श्रेणी देखाउँछ' : 'Icon shows category'}
            </p>
          </div>

          {/* ── Report an issue button bottom-right (desktop) ── */}
          <button
            onClick={() => navigate(isLoggedIn ? '/report/new' : '/login')}
            className="hidden md:flex absolute bottom-6 right-3 z-[400] items-center gap-2 bg-[#15803D] hover:bg-[#14532D] text-white font-bold px-5 py-3 rounded-full shadow-xl text-sm transition-all active:scale-95 whitespace-nowrap"
          >
            <Plus size={16} /> {lang === 'np' ? 'समस्या रिपोर्ट गर्नुस्' : 'Report an issue'}
          </button>

          {/* ── Mobile My Location button — above sheet, above bottom nav ── */}
          <button
            onClick={locateMe}
            className="md:hidden absolute z-[1060] right-3 w-10 h-10 flex items-center justify-center bg-white border border-[#E5E3DA] shadow-md text-[#4B5563] rounded-xl transition-all"
            style={{ bottom: `calc(${typeof sheetHeightPx === 'number' ? sheetHeightPx + 'px' : sheetHeightPx} + ${NAV_H_CSS} + 12px)` }}
            title="My location"
          >
            <Navigation size={16} />
          </button>
        </div>
      </div>

      {/* ═══ MOBILE FILTERS BOTTOM SHEET ═══ */}
      {mobileFiltersOpen && (
        <div className="md:hidden fixed inset-0 z-[3000] flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileFiltersOpen(false)} />
          <div className="relative bg-white rounded-t-3xl px-4 pb-8 pt-5" style={{ marginBottom: NAV_H_CSS }}>
            <div className="flex items-center justify-between mb-4">
              <p className="font-bold text-[#17231C]">{lang === 'np' ? 'फिल्टर' : 'Filters'}</p>
              <button onClick={() => setMobileFiltersOpen(false)}>
                <X size={20} className="text-[#4B5563]" />
              </button>
            </div>
            {/* Status */}
            <p className="text-xs font-semibold text-[#4B5563] mb-2">Status / स्थिति</p>
            <div className="flex bg-[#F7F6F1] rounded-xl p-1 gap-0.5 mb-4">
              {[
                { v: 'all', l: 'All' },
                { v: 'pending', l: 'Open' },
                { v: 'in_progress', l: 'In progress' },
                { v: 'fixed', l: 'Fixed' },
              ].map(({ v, l }) => (
                <button
                  key={v}
                  onClick={() => setSta(v)}
                  className={`flex-1 text-xs py-2 rounded-lg font-medium transition-all ${staF === v ? 'bg-white shadow-sm text-[#17231C] font-semibold' : 'text-[#4B5563]'}`}
                >
                  {l}
                </button>
              ))}
            </div>
            {/* Severity */}
            <p className="text-xs font-semibold text-[#4B5563] mb-2">{lang === 'np' ? 'गम्भीरता' : 'Severity'}</p>
            <div className="flex gap-2 mb-6">
              {[
                { v: 'all', l: 'All', active: 'bg-[#14532D] text-white border-[#14532D]' },
                { v: 'dangerous', l: 'Dangerous', active: 'bg-red-100 text-red-700 border-red-300' },
                { v: 'serious',   l: 'Serious',   active: 'bg-amber-100 text-amber-700 border-amber-300' },
                { v: 'minor',     l: 'Minor',     active: 'bg-green-100 text-green-700 border-green-300' },
              ].map(({ v, l, active }) => (
                <button
                  key={v}
                  onClick={() => setSev(v)}
                  className={`chip-btn flex-1 px-2 py-2 rounded-full text-xs font-semibold border ${sevF === v ? active : 'bg-[#F7F6F1] text-[#4B5563] border-[#E5E3DA]'}`}
                >
                  {l}
                </button>
              ))}
            </div>
            <button
              onClick={() => setMobileFiltersOpen(false)}
              className="w-full bg-[#15803D] text-white font-bold py-3 rounded-xl text-sm"
            >
              {lang === 'np' ? 'भयो' : 'Done'}
            </button>
          </div>
        </div>
      )}

      {/* ═══ MOBILE REPORT-LIST BOTTOM SHEET ═══ */}
      <div
        ref={sheetRef}
        className="md:hidden fixed left-0 right-0 z-[1050] bg-white rounded-t-2xl shadow-2xl sheet-transition"
        style={{
          bottom: NAV_H_CSS,
          height: typeof sheetHeightPx === 'number' ? `${sheetHeightPx}px` : sheetHeightPx,
        }}
      >
        {/* Drag handle */}
        <div
          className="flex items-center justify-center pt-2 pb-1 cursor-grab"
          onMouseDown={handleSheetDragStart}
          onMouseUp={handleSheetDragEnd}
          onTouchStart={handleSheetDragStart}
          onTouchEnd={handleSheetDragEnd}
        >
          <div className="w-10 h-1 rounded-full bg-[#E5E3DA]" />
        </div>
        {/* Header row */}
        <div className="flex items-center justify-between px-4 py-1.5">
          <p className="text-sm font-bold text-[#17231C]">
            <span>{visibleFiltered.length}</span>{' '}
            {lang === 'np' ? 'नजिकका रिपोर्टहरू' : 'reports nearby'}
          </p>
          <select
            value={sortBy}
            onChange={e => setSort(e.target.value)}
            className="border border-[#E5E3DA] rounded-lg px-2 py-1 text-xs bg-white text-[#4B5563] focus:outline-none"
          >
            <option value="nearest">Nearest</option>
            <option value="upvotes">Most upvoted</option>
            <option value="newest">Newest</option>
          </select>
        </div>
        {/* Swipeable card row — horizontal layout matching design */}
        <div
          ref={mobileScrollRef}
          className="overflow-x-auto flex gap-3 px-4 pb-3"
          style={{ scrollSnapType: 'x mandatory', WebkitOverflowScrolling: 'touch' }}
        >
          {visibleFiltered.map(r => {
            const badgeClass = STA_STYLE[r.status] || STA_STYLE.pending
            const sevColor = SEV_COL[r.severity] || '#9ca3af'
            const dist = userLoc
              ? haversineKm(userLoc.lat, userLoc.lng, r.latitude, r.longitude)
              : null
            const distStr = dist !== null
              ? (dist < 1 ? `${Math.round(dist * 1000)} m` : `${dist.toFixed(1)} km`)
              : null
            const area = r.area_name || r.address || ''
            const catObj = r.category ? getCategory(r.category) : null
            const subObj = r.category && r.subcategory ? getSubtype(r.category, r.subcategory) : null
            const catLine = catObj
              ? `${catObj.labelEn}${subObj ? ' · ' + subObj.labelEn : ''}`
              : (r.damage_type ? r.damage_type.replace(/_/g, ' ') : 'Report')
            const isSel = selected === r.id

            return (
              <button
                key={r.id}
                ref={el => { cardRefs.current[`mob_${r.id}`] = el }}
                onClick={() => selectReport(r)}
                className="shrink-0 bg-white border rounded-2xl overflow-hidden shadow-sm text-left flex transition-all"
                style={{
                  width: 280,
                  scrollSnapAlign: 'start',
                  borderColor: isSel ? '#15803D' : '#E5E3DA',
                  boxShadow: isSel ? '0 0 0 2px #15803D33' : undefined,
                  minHeight: 100,
                }}
              >
                {/* Photo — 84×100 */}
                <div
                  className="shrink-0 bg-[#F7F6F1] relative overflow-hidden rounded-l-2xl"
                  style={{ width: 84, height: 100 }}
                >
                  {r.photo_url ? (
                    <img
                      src={getPhotoUrl(r.photo_url)}
                      alt=""
                      className="w-full h-full object-cover"
                      onError={e => { e.target.style.display = 'none' }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <MapPinIcon size={20} className="text-[#9CA3AF]" />
                    </div>
                  )}
                </div>
                {/* Content */}
                <div className="flex-1 min-w-0 p-2.5 flex flex-col justify-between">
                  {/* Top: status pill */}
                  <span className={`self-start text-[10px] px-2 py-0.5 rounded-full border font-semibold ${badgeClass}`}>
                    {STA_LBL[r.status] || r.status}
                  </span>
                  {/* Category · Subcategory */}
                  <p className="text-xs font-semibold text-[#17231C] mt-1 leading-tight line-clamp-2">{catLine}</p>
                  {/* Area · distance */}
                  <p className="text-[10px] text-[#4B5563] mt-0.5 truncate">
                    {area}{distStr ? ` · ${distStr}` : ''}
                  </p>
                  {/* Severity + upvotes */}
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-[10px] font-semibold" style={{ color: sevColor }}>
                      {SEV_LBL[r.severity] || r.severity}
                    </span>
                    <span className="text-[10px] text-[#4B5563]">
                      <ThumbsUp size={9} className="inline mr-0.5" />{r.upvotes}
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
          {visibleFiltered.length === 0 && (
            <p className="text-xs text-[#4B5563] py-4 px-2 shrink-0">
              {lang === 'np' ? 'फिल्टर मिल्ने रिपोर्ट छैन' : 'No reports match current filters'}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
