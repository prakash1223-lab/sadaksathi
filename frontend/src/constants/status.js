// Shared status color config — single source of truth for Open / In progress / Fixed.
// Status colors must NEVER share a value with brand tokens (see tailwind.config.js).
// Open red #B42318, In progress #E0A100, Fixed #15803D — do not change.

// Pin / legend / strong indicator colors
export const STATUS_COLOR = {
  pending: '#B42318',
  in_progress: '#E0A100',
  fixed: '#15803D',
}

// Badge (pill) styling per status — matches ReportDetail STA values
export const STATUS_BADGE = {
  pending:     { bg: '#FDE7E5', text: '#8A1C12', border: '#fecaca', dot: '#B42318',
                 en: 'Open',        ne: 'खुला' },
  in_progress: { bg: '#FFF1CC', text: '#7A5200', border: '#fde68a', dot: '#E0A100',
                 en: 'In progress', ne: 'प्रगतिमा' },
  fixed:       { bg: '#f0fdf4', text: '#15803d', border: '#86efac', dot: '#16a34a',
                 en: 'Fixed',       ne: 'समाधान' },
}

// Tailwind class equivalents (kept for class-string-based badges)
export const STATUS_CLASS = {
  pending:     'bg-red-50 text-red-700 border-red-200',
  in_progress: 'bg-amber-50 text-amber-700 border-amber-200',
  fixed:       'bg-green-50 text-green-700 border-green-200',
}

