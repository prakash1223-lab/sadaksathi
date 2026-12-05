/**
 * Shared category taxonomy for the report wizard (v2 flow).
 *
 * Mirrors backend/core/categories.py — keep the keys in sync.
 * `icon` is a lucide-react icon name (string) so any component can look
 * it up dynamically once step 2 renders the category picker.
 */

export const CATEGORIES = {
  roads: {
    key: 'roads',
    labelEn: 'Roads',
    labelNp: 'सडक',
    icon: 'Construction',
    subtypes: [
      { key: 'pothole', labelEn: 'Pothole', labelNp: 'खाल्डो' },
      { key: 'crack', labelEn: 'Crack', labelNp: 'चिरा' },
      { key: 'broken_surface', labelEn: 'Broken surface', labelNp: 'भाँचिएको सतह' },
      { key: 'waterlogging', labelEn: 'Waterlogging', labelNp: 'पानी जमेको' },
      { key: 'other', labelEn: 'Other', labelNp: 'अन्य' },
    ],
  },
  streetlights_property: {
    key: 'streetlights_property',
    labelEn: 'Streetlights & Property',
    labelNp: 'सडकबत्ती र सम्पत्ति',
    icon: 'Lightbulb',
    subtypes: [
      { key: 'broken_streetlight', labelEn: 'Broken streetlight', labelNp: 'बिग्रेको बत्ती' },
      { key: 'damaged_bench', labelEn: 'Damaged bench', labelNp: 'बिग्रेको बेञ्च' },
      { key: 'damaged_bus_stop', labelEn: 'Damaged bus stop', labelNp: 'बिग्रेको बसपार्क' },
      { key: 'vandalism', labelEn: 'Vandalism', labelNp: 'भाँडफोड' },
      { key: 'other', labelEn: 'Other', labelNp: 'अन्य' },
    ],
  },
  public_safety: {
    key: 'public_safety',
    labelEn: 'Public Safety',
    labelNp: 'सार्वजनिक सुरक्षा',
    icon: 'ShieldAlert',
    subtypes: [
      { key: 'open_manhole', labelEn: 'Open manhole', labelNp: 'खुला म्यानहोल' },
      { key: 'exposed_wires', labelEn: 'Exposed wires', labelNp: 'खुला तार' },
      { key: 'blocked_footpath', labelEn: 'Blocked footpath', labelNp: 'बाधित फुटपाथ' },
      { key: 'unsafe_construction', labelEn: 'Unsafe construction', labelNp: 'असुरक्षित निर्माण' },
      { key: 'other', labelEn: 'Other', labelNp: 'अन्य' },
    ],
  },
  garbage: {
    key: 'garbage',
    labelEn: 'Garbage',
    labelNp: 'फोहोर',
    icon: 'Trash2',
    subtypes: [
      { key: 'illegal_dumping', labelEn: 'Illegal dumping', labelNp: 'अवैध फोहोर फाल्नु' },
      { key: 'overflowing_bin', labelEn: 'Overflowing bin', labelNp: 'भरिएको फोहोर' },
      { key: 'garbage_pile', labelEn: 'Garbage pile', labelNp: 'फोहोरको थुप्रो' },
      { key: 'other', labelEn: 'Other', labelNp: 'अन्य' },
    ],
  },
  environment: {
    key: 'environment',
    labelEn: 'Environment',
    labelNp: 'वातावरण',
    icon: 'Leaf',
    subtypes: [
      { key: 'polluted_river', labelEn: 'Polluted river', labelNp: 'प्रदूषित नदी' },
      { key: 'illegal_tree_cutting', labelEn: 'Illegal tree cutting', labelNp: 'अवैध रूख काट्नु' },
      { key: 'burning_waste', labelEn: 'Burning waste', labelNp: 'फोहोर जलाउनु' },
      { key: 'other', labelEn: 'Other', labelNp: 'अन्य' },
    ],
  },
}

/**
 * Old reports store a single road-damage damage_type string.
 * Map them onto the new <category, subtype> pairs (frontend mirror of
 * LEGACY_TYPE_MAP in backend/core/categories.py).
 */
export const LEGACY_TYPE_MAP = {
  pothole: ['roads', 'pothole'],
  crack: ['roads', 'crack'],
  broken_surface: ['roads', 'broken_surface'],
  waterlogging: ['roads', 'waterlogging'],
  other: ['roads', 'other'],
}

/** Look up { labelEn, labelNp } for a category key, or null. */
export function getCategory(catKey) {
  return CATEGORIES[catKey] || null
}

/** Look up a subtype object within a category, or null. */
export function getSubtype(catKey, subKey) {
  const cat = CATEGORIES[catKey]
  if (!cat) return null
  return cat.subtypes.find((s) => s.key === subKey) || null
}
