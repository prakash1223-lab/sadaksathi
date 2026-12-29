export const MUNICIPALITIES = [
  { en: 'Kathmandu',           ne: 'काठमाडौँ',          wards: 32 },
  { en: 'Lalitpur',            ne: 'ललितपुर',           wards: 29 },
  { en: 'Bhaktapur',           ne: 'भक्तपुर',           wards: 10 },
  { en: 'Budhanilkantha',      ne: 'बुढानीलकण्ठ',       wards: 13 },
  { en: 'Chandragiri',         ne: 'चन्द्रागिरि',        wards: 15 },
  { en: 'Changunarayan',       ne: 'चाँगुनारायण',        wards:  9 },
  { en: 'Dakshinkali',         ne: 'दक्षिणकाली',         wards:  9 },
  { en: 'Godawari',            ne: 'गोदावरी',            wards: 14 },
  { en: 'Gokarneshwar',        ne: 'गोकर्णेश्वर',        wards:  9 },
  { en: 'Kageshwori Manohara', ne: 'कागेश्वरी मनोहरा',   wards:  9 },
  { en: 'Kirtipur',            ne: 'कीर्तिपुर',          wards: 10 },
  { en: 'Madhyapur Thimi',     ne: 'मध्यपुर थिमि',       wards:  9 },
  { en: 'Mahalaxmi',           ne: 'महालक्ष्मी',          wards: 10 },
  { en: 'Nagarjun',            ne: 'नागार्जुन',           wards: 10 },
  { en: 'Shankharapur',        ne: 'शङ्खरापुर',           wards:  9 },
  { en: 'Suryabinayak',        ne: 'सूर्यविनायक',         wards: 10 },
  { en: 'Tarakeshwar',         ne: 'तारकेश्वर',           wards: 11 },
  { en: 'Tokha',               ne: 'टोखा',               wards: 11 },
]

/**
 * Ray-casting point-in-polygon test.
 * @param {number} lat
 * @param {number} lng
 * @param {Array<[number, number]>} ring  - array of [lng, lat] pairs
 * @returns {boolean}
 */
function pointInRing(lat, lng, ring) {
  let inside = false
  const n = ring.length
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i][0], yi = ring[i][1]
    const xj = ring[j][0], yj = ring[j][1]
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/**
 * Test whether a point is inside a GeoJSON Polygon (array of rings).
 * First ring is the outer boundary; remaining rings are holes.
 */
function pointInPolygon(lat, lng, rings) {
  if (!pointInRing(lat, lng, rings[0])) return false
  for (let h = 1; h < rings.length; h++) {
    if (pointInRing(lat, lng, rings[h])) return false
  }
  return true
}

/**
 * Find the ward that contains the given coordinates.
 * @param {number} lat
 * @param {number} lng
 * @param {object} geojson  - GeoJSON FeatureCollection
 * @returns {{ municipality: string, ward: number } | null}
 */
export function findWard(lat, lng, geojson) {
  if (!geojson || !Array.isArray(geojson.features)) return null
  for (const feature of geojson.features) {
    const { geometry, properties } = feature
    if (!geometry) continue
    let hit = false
    if (geometry.type === 'Polygon') {
      hit = pointInPolygon(lat, lng, geometry.coordinates)
    } else if (geometry.type === 'MultiPolygon') {
      for (const poly of geometry.coordinates) {
        if (pointInPolygon(lat, lng, poly)) {
          hit = true
          break
        }
      }
    }
    if (hit) {
      return { municipality: properties.m, ward: properties.w }
    }
  }
  return null
}

/**
 * Build a human-readable ward label.
 *
 * Examples:
 *   wardLabel('Kathmandu', 7, 'en')  → 'Kathmandu, Ward 7'
 *   wardLabel('Kathmandu', 7, 'ne')  → 'काठमाडौँ, वडा 7'
 *   wardLabel('Kathmandu', null, 'en') → 'Kathmandu'
 *   wardLabel('Kathmandu', 0, 'ne')  → 'काठमाडौँ'
 *
 * @param {string} municipality  - English municipality name (key in MUNICIPALITIES)
 * @param {number|null|undefined} ward
 * @param {'en'|'ne'} [lang]
 * @returns {string}
 */
export function wardLabel(municipality, ward, lang = 'en') {
  if (!municipality) return ''
  const entry = MUNICIPALITIES.find(m => m.en === municipality)
  const muniName = entry
    ? (lang === 'ne' ? entry.ne : entry.en)
    : municipality
  if (!ward) return muniName
  if (lang === 'ne') return `${muniName}, वडा ${ward}`
  return `${muniName}, Ward ${ward}`
}
