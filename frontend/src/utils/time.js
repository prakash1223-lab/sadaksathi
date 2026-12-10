const NP_TZ = 'Asia/Kathmandu'
const NP_LOCALE = 'ne-NP'
const EN_LOCALE = 'en-US'

function parseDate(d) {
  if (!d) return null
  // If no timezone marker, treat as UTC by appending Z
  if (typeof d === 'string' && !d.includes('Z') && !d.includes('+') && !d.match(/\d{2}:\d{2}:\d{2}[+-]/)) {
    return new Date(d + 'Z')
  }
  return new Date(d)
}

export function timeAgo(d, lang = 'en') {
  if (!d) return ''
  const date = parseDate(d)
  if (!date) return ''
  const s = (Date.now() - date) / 1000
  if (lang === 'ne') {
    const toNe = (n) => String(n).replace(/\d/g, (c) => '०१२३४५६७८९'[c])
    if (s < 0)        return 'भर्खरै'
    if (s < 60)       return 'भर्खरै'
    if (s < 3600)     return `${toNe(Math.floor(s / 60))} मिनेट अघि`
    if (s < 86400)    return `${toNe(Math.floor(s / 3600))} घन्टा अघि`
    if (s < 2592000)  return `${toNe(Math.floor(s / 86400))} दिन अघि`
    return formatDate(date, lang)
  }
  if (s < 0)        return 'just now'
  if (s < 60)       return 'just now'
  if (s < 3600)     return `${Math.floor(s / 60)}m ago`
  if (s < 86400)    return `${Math.floor(s / 3600)}h ago`
  if (s < 2592000)  return `${Math.floor(s / 86400)}d ago`
  return formatDate(date)
}

export function formatDate(d, lang = 'en') {
  if (!d) return ''
  const locale = lang === 'ne' ? NP_LOCALE : EN_LOCALE
  return parseDate(d).toLocaleDateString(locale, {
    timeZone: NP_TZ, year: 'numeric', month: 'short', day: 'numeric',
  })
}

export function formatDateTime(d, lang = 'en') {
  if (!d) return ''
  const locale = lang === 'ne' ? NP_LOCALE : EN_LOCALE
  return parseDate(d).toLocaleString(locale, {
    timeZone: NP_TZ, year: 'numeric', month: 'short',
    day: 'numeric', hour: '2-digit', minute: '2-digit',
  })
}

const NE_MONTHS = [
  'जनवरी','फेब्रुअरी','मार्च','अप्रिल','मे','जुन',
  'जुलाई','अगस्ट','सेप्टेम्बर','अक्टोबर','नोभेम्बर','डिसेम्बर',
]

function toNepaliDigits(n) {
  return String(n).replace(/\d/g, (c) => '०१२३४५६७८९'[c])
}

export function formatMonthYear(d, lang = 'en') {
  if (!d) return ''
  const date = parseDate(d)
  if (!date) return ''
  // getMonth/getFullYear in local time — but we want Kathmandu time.
  // Shift by NPT offset (+5:45 = 20700s) before extracting parts.
  const npt = new Date(date.getTime() + 20700 * 1000)
  const month = npt.getUTCMonth()   // 0-based
  const year  = npt.getUTCFullYear()
  if (lang === 'ne') {
    return `${NE_MONTHS[month]} ${toNepaliDigits(year)}`
  }
  // English: use Intl for the standard name
  return date.toLocaleDateString(EN_LOCALE, {
    timeZone: NP_TZ, month: 'long', year: 'numeric',
  })
}

export function formatTime(d, lang = 'en') {
  if (!d) return ''
  const locale = lang === 'ne' ? NP_LOCALE : EN_LOCALE
  return parseDate(d).toLocaleTimeString(locale, {
    timeZone: NP_TZ, hour: '2-digit', minute: '2-digit',
  })
}
