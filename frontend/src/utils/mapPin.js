/**
 * Shared map pin helpers — used by MapView and ReportDetail.
 *
 * Extracted from MapView.jsx so ReportDetail can render the same
 * category-coloured pin without importing the entire map page.
 */

import L from 'leaflet'
import { STATUS_COLOR } from '../constants/status'

// ── Category icon SVG strings ─────────────────────────────────────────────────
export function categoryIconSvg(catKey, fillColor = 'white') {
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

// ── Custom map pin factory ────────────────────────────────────────────────────
export function makeMapPin(r, isSelected = false, isHovered = false) {
  // Legacy reports without category: simple circle pin
  if (!r.category) {
    const bg = r.status === 'fixed' ? STATUS_COLOR.fixed
      : r.status === 'in_progress' ? STATUS_COLOR.in_progress
      : STATUS_COLOR.pending
    const ring = isSelected ? `box-shadow:0 0 0 6px rgba(194,65,12,0.25),0 3px 10px rgba(0,0,0,.3)` :
                 isHovered  ? `box-shadow:0 0 0 4px rgba(194,65,12,0.15),0 3px 10px rgba(0,0,0,.25)` :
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
  const iconColor = r.status === 'in_progress' ? '#111111' : 'white'
  const iconSvg = categoryIconSvg(r.category, iconColor)
  const outerSize = isSelected || isHovered ? 44 : 36
  const outerPad = isSelected || isHovered ? 4 : 0
  const outerBg = isSelected ? 'rgba(194,65,12,0.25)' : isHovered ? 'rgba(194,65,12,0.15)' : 'transparent'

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
