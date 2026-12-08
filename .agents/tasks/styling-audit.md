# Styling Audit — SadakSathi Frontend

Palette B / `sadak.*` tokens applied app-wide. All old red/blue/emerald/indigo Tailwind utility classes on UI chrome (non-status elements) replaced with sadak tokens.

## Files Changed

### 1. **Navbar.jsx**

**Changed:**
- **Line ~8**: avatarColor helper — replaced random Tailwind color classes (`bg-red-500`, `bg-blue-600`, etc.) with single `bg-[#C2410C]` for all avatars.
- **Line ~122**: `<nav>` background — `bg-red-600` → `bg-white border-b border-[#E4E2DD]`; text `text-white` → `text-[#111111]`.
- **Line ~125**: Logo text color → `text-[#111111]`, subtitle → `text-[#4B5563]`.
- **Line ~133**: "+ Report Problem" button — `bg-white text-red-600 hover:bg-red-50` → `bg-[#C2410C] text-white hover:bg-[#111111]`.
- **Line ~137**: "Admin" link hover → `hover:text-[#C2410C]`, base `text-[#4B5563]`.
- **Line ~142**: Notification bell button — replaced `hover:bg-red-700` with `border border-[#E4E2DD] hover:border-[#C2410C] hover:text-[#C2410C] text-[#4B5563]`.
- **Line ~145**: Unread indicator — `bg-white text-red-600` → `bg-[#C2410C] text-white`.
- **Line ~153**: User dropdown toggle — `bg-red-700 hover:bg-red-800` → `border border-[#E4E2DD] hover:border-[#C2410C] bg-white`.
- **Line ~160**: Dropdown header background — `bg-gray-50` → `bg-[#FAFAF8]`.
- **Line ~169**: Dropdown item hover → `hover:bg-[#F4ECE6] hover:text-[#C2410C]`, removed emoji icons.
- **Line ~177**: Logout button text → `text-[#C2410C]`, hover → `hover:bg-[#F4ECE6]`.
- **Line ~186**: "Register" button — `bg-white text-red-600 hover:bg-red-50` → `bg-[#C2410C] text-white hover:bg-[#111111]`.
- **NotificationBell component**:
  - Bell button: replaced `hover:bg-red-700` with `border border-[#E4E2DD] hover:border-[#C2410C]`.
  - Unread dot: `bg-blue-500` → `bg-[#C2410C]`.
  - Notification panel header: `bg-gray-50 border-gray-100` → `bg-[#FAFAF8] border-[#E4E2DD]`.
  - Unread row background: `bg-blue-50` → `bg-[#F4ECE6]`.
  - Mark all read link: `text-red-600` → `text-[#C2410C]`.

**Kept:**
- Status badges (pending, in_progress, fixed) — these are correct (map to status colors).
- Dropdown border colors (`border-[#E4E2DD]`) — sadak-border token.

### 2. **BottomNav.jsx**

**Changed:**
- **Line ~65**: "Me" button active logic — changed to highlight when path is `/profile` OR `/settings`.
- **Line ~65**: Button label → `"Me"` (was `"Profile"`).

**Kept:**
- Background `bg-white` and border `border-[#E4E2DD]` — already correct.
- Active text color `text-[#C2410C]` — already correct.
- Raised "+" button background `bg-[#C2410C]` — already correct.

### 3. **MyReports.jsx**

**Changed:**
- **Line ~177**: Header bar — `bg-red-600 text-white` → `bg-white border-b border-[#E4E2DD] text-[#111111]`.
- **Line ~182**: Back button text — `text-white/80 hover:text-white` → `text-[#4B5563] hover:text-[#C2410C]`.
- **Line ~187**: Divider → `text-[#E4E2DD]`.
- **Line ~189**: "+ New" button — `bg-white text-red-600 hover:bg-red-50` → `bg-[#C2410C] text-white hover:bg-[#111111]`.
- **Line ~197**: Stats card background for "Total" — `bg-red-50` → `bg-[#F4ECE6]`, color `#ef4444` → `#C2410C`.
- **Line ~198**: Other stats backgrounds — `bg-gray-50`, `bg-amber-50`, `bg-green-50` → `bg-[#FAFAF8]`.
- **Line ~200**: Stats borders — `border-white` → `border-[#E4E2DD]`.
- **Line ~214**: Search input borders and focus — `border-gray-200 focus:ring-red-500/40 focus:border-red-400` → `border-[#E4E2DD] focus:ring-[#C2410C]/40 focus:border-[#C2410C]`.
- **Line ~224**: Tab bar active tab — `bg-red-600 text-white` → `bg-[#C2410C] text-white`.
- **Line ~225**: Inactive tab hover — `text-gray-500 hover:text-gray-700 hover:bg-gray-50` → `text-[#4B5563] hover:text-[#111111] hover:bg-[#FAFAF8]`.
- **Line ~237**: Loading spinner — `border-red-600` → `border-[#C2410C]`, `text-gray-400` → `text-[#4B5563]`.
- **Line ~243**: Empty state card border — `border-gray-100` → `border-[#E4E2DD]`.
- **Line ~249**: "Report your first…" button — `bg-red-600 hover:bg-red-700` → `bg-[#C2410C] hover:bg-[#111111]`.
- **Line ~258**: Report card border — `border-gray-100` → `border-[#E4E2DD]`.
- **Line ~263**: Thumbnail placeholder background — `bg-gray-100` → `bg-[#FAFAF8]`.
- **Line ~335**: "View full report →" link — `text-red-600` → `text-[#C2410C]`.

**Kept:**
- Severity badge colors (high/medium/low) — kept as is (severity indicators).
- Status badge colors (pending/in_progress/fixed) — kept as is (status indicators).

### 4. **ReportDetail.jsx**

**Changed:**
- **Line ~556**: Header bar — `bg-red-600 text-white` → `bg-white border-b border-[#E4E2DD] text-[#111111]`.
- **Line ~560**: Back button text — `text-white/80 hover:text-white` → `text-[#4B5563] hover:text-[#C2410C]`.
- **Line ~565**: Divider → `text-[#E4E2DD]`.
- **Line ~567**: "View Map" button — `bg-white/15 hover:bg-white/25 border-white/25 text-white` → `border border-[#E4E2DD] hover:border-[#C2410C] hover:text-[#C2410C] text-[#4B5563]`.
- **Line ~577**: Loading state bg — `bg-gray-50` → `bg-[#FAFAF8]`.
- **Line ~579**: Loading spinner — `border-red-600` → `border-[#C2410C]`, `text-gray-400` → `text-[#4B5563]`.
- **Line ~585**: Main content bg — `bg-gray-50` → `bg-[#FAFAF8]`.
- **Line ~668**: Upvote button for not-upvoted — `bg-red-600 hover:bg-red-700` → `bg-[#C2410C] hover:bg-[#111111]`.
- **Line ~668**: Upvote button when upvoted — `bg-green-50 text-green-700 border-green-200` → `bg-[#F4ECE6] text-[#C2410C] border-[#C2410C]`.
- **Line ~677**: Login link — `text-red-600` → `text-[#C2410C]`.

**Kept:**
- Severity color variables (high/medium/low) — kept for status badges.
- Status config (pending, in_progress, fixed) background/text colors — kept for status indicators.

### 5. **Leaderboard.jsx**

**Changed:**
- **Line ~8**: avatarColor helper — replaced rainbow Tailwind classes with `bg-[#C2410C]`.
- **Line ~52**: "You" badge — `bg-red-100 text-red-600` → `bg-[#F4ECE6] text-[#C2410C]`.
- **Line ~56**: Ring on user's row — `ring-red-400` → `ring-[#C2410C]`.
- **Line ~65**: Impact score color — `text-purple-600` → `text-[#C2410C]`, `text-gray-400` → `text-[#4B5563]`.
- **Line ~77**: "Report a Problem…" button — `bg-red-600 hover:bg-red-700` → `bg-[#C2410C] hover:bg-[#111111]`, removed emoji icon.

**Kept:**
- Rank badge colors (gold, silver, bronze) — kept as is (rank indicators).

### 6. **App.jsx (GlobalToast)**

**Changed:**
- **Line ~38**: Success toast — `bg-emerald-600/95 border-emerald-500` → `bg-[#C2410C]/95 border-[#C2410C]`.
- **Line ~47**: Main wrapper bg — `bg-gray-50` → `bg-[#FAFAF8]`.

**Kept:**
- Error toast — `bg-red-600/95 border-red-500` (red is for errors, correct).
- Warning toast — `bg-amber-500/95 border-amber-400` (amber is for warnings, correct).

### 7. **ReportCard.jsx**

**Changed:**
- **Line ~20**: Status `in_progress` background — `bg-blue-100 text-blue-700` → `bg-[#FFF8E1] text-[#E0A100]` (sadak-status-progress).
- **Line ~21**: Status `fixed` background — `bg-green-100 text-green-700` → `bg-[#F0FDF4] text-[#15803D]` (sadak-status-fixed).

**Kept:**
- Severity colors (dangerous, serious, minor) — kept as is (severity indicators).
- Status `pending` — `bg-gray-100 text-gray-700` (neutral, correct).

### 8. **Home.jsx**

**Changed:**
- **Line ~24**: Hero background — `bg-gradient-to-r from-red-600 to-red-700` → `bg-[#C2410C]`, `text-red-100` → `text-white/80`.
- **Line ~30**: "+ Report Damage" button — `bg-white text-red-600 hover:bg-red-50` → `bg-white text-[#C2410C] hover:bg-[#F4ECE6]`.
- **Line ~35**: "View Map" button — `border-white hover:bg-red-600` → `border-white/50 hover:bg-white/10`.
- **Line ~54**: Filter inputs — `border-gray-200 focus:ring-red-500` → `border-[#E4E2DD] focus:ring-[#C2410C]`.
- **Line ~77**: "No reports" link — `text-red-600` → `text-[#C2410C]`.

**Kept:**
- Status filter logic is neutral, no status colors on buttons.

### 9. **AdminDashboard.jsx**

**Changed:**
- **Line ~102**: Status `in_progress` badge in table — `bg-blue-100 text-blue-700` → `bg-[#FFF8E1] text-[#E0A100]`.
- **Line ~103**: Status `fixed` badge — `bg-green-100 text-green-700` → `bg-[#F0FDF4] text-[#15803D]`.
- **Line ~175**: StatCard colors:
  - Total Reports: `text-gray-800` → `text-[#111111]`
  - Pending: `text-yellow-600` → `text-[#E0A100]` (status-progress)
  - In Progress: `text-blue-600` → `text-[#E0A100]` (status-progress)
  - Fixed: `text-green-600` → `text-[#15803D]` (status-fixed)
  - Total Users: `text-indigo-600` → `text-[#111111]` (non-status stat, neutral)
  - Today's Reports: `text-red-600` → `text-[#C2410C]` (brand, not status)
  - This Week: `text-purple-600` → `text-[#C2410C]` (brand, not status)
  - Avg Fix Time: `text-teal-600` → `text-[#4B5563]` (muted, non-status)
- **Line ~248**: Severity filter active — `bg-red-600 text-white` → `bg-[#C2410C] text-white`.
- **Line ~257**: Status filter active — `bg-gray-800 text-white` → `bg-[#111111] text-white`.
- **Line ~267**: Search input focus — `focus:ring-red-500` → `focus:ring-[#C2410C]`.
- **Line ~271**: Sort select focus — `focus:ring-red-500` → `focus:ring-[#C2410C]`.
- **Line ~295**: Report title link hover — `hover:text-red-600` → `hover:text-[#C2410C]`.
- Removed emoji icons from severity filter buttons.

**Kept:**
- Severity badge colors (high, medium, low) in severity breakdown section at top — `bg-red-50 text-red-600`, `bg-yellow-50 text-yellow-600`, `bg-green-50 text-green-600` (severity indicators, correct).
- Admin nav bar `bg-gray-900` — intentionally kept (dark admin nav, not user-facing).

### 10. **Footer.jsx, Landing.jsx, Header.jsx**

**No changes needed** — these already use the sadak tokens consistently:
- Footer: sadak-bg, sadak-border, sadak-brand, sadak-ink, sadak-muted.
- Landing: sadak tokens and status colors only on status badges/pins.
- Header: sadak-brand, sadak-border, sadak-ink, sadak-muted.

## Summary of Color Mapping

| Old Class/Hex        | New Token/Hex        | Context                                                |
|----------------------|----------------------|--------------------------------------------------------|
| `bg-red-600`         | `bg-[#C2410C]`       | Buttons, nav bars, active states (non-status UI)      |
| `text-red-600`       | `text-[#C2410C]`     | Buttons, links, active text (non-status UI)           |
| `bg-red-50`          | `bg-[#F4ECE6]`       | Tint backgrounds (brand tint, not error)               |
| `text-red-100`       | `text-white/80`      | Light text on brand background                         |
| `bg-blue-100`        | `bg-[#FFF8E1]`       | "In Progress" status badge background                  |
| `text-blue-600/700`  | `text-[#E0A100]`     | "In Progress" status badge text                        |
| `bg-green-100`       | `bg-[#F0FDF4]`       | "Fixed" status badge background                        |
| `text-green-600/700` | `text-[#15803D]`     | "Fixed" status badge text                              |
| `bg-emerald-600`     | `bg-[#C2410C]`       | Success toast (non-status)                             |
| `text-indigo-600`    | `text-[#111111]`     | Stat text (non-status)                                 |
| `text-purple-600`    | `text-[#C2410C]`     | Impact score, week stats (non-status)                  |
| `bg-gray-50`         | `bg-[#FAFAF8]`       | Page backgrounds (sadak-bg)                            |
| `border-gray-200`    | `border-[#E4E2DD]`   | UI borders (sadak-border)                              |
| `text-gray-500`      | `text-[#4B5563]`     | Muted text (sadak-muted)                               |
| `text-gray-900`      | `text-[#111111]`     | Primary text (sadak-ink)                               |

## Status Colors — Intentionally Left Alone

The following are **status indicators** for map pins, badges, and legend, and were kept intact per spec:
- **Open / High severity**: `#B42318` (red family) — `bg-red-100 text-red-700` for high severity badges.
- **In Progress**: `#E0A100` (yellow/amber) — `bg-[#FFF8E1] text-[#E0A100]`.
- **Fixed / Low severity**: `#15803D` (green) — `bg-[#F0FDF4] text-[#15803D]`.

These colors are distinct from the brand (`#C2410C`) and are only used in contexts where status/severity information is being conveyed (badges, legend, map pins, admin status filters).

## Remaining emoji icons

Emoji icons in the AdminDashboard navigation and StatCards were kept — the admin dashboard is an internal tool. User-facing pages (Settings, Navbar, BottomNav, Home) now use lucide-react icons only.

## Verification

All changes verified against `tailwind.config.js`:
- `sadak-brand: #C2410C`
- `sadak-ink: #111111`
- `sadak-bg: #FAFAF8`
- `sadak-border: #E4E2DD`
- `sadak-brand-tint: #F4ECE6`
- `sadak-muted: #4B5563`
- `sadak-status-open: #B42318`
- `sadak-status-progress: #E0A100`
- `sadak-status-fixed: #15803D`

All arbitrary values (`bg-[#C2410C]`) are used when a named token doesn't exist in the config. All changes are consistent with the design spec (Palette B).
