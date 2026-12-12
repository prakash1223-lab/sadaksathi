import { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { useAuth } from './AuthContext'
import { getSettings, updateAccount } from '../api/settings'

const SettingsContext = createContext(null)

const LANG_KEY = 'sadak_lang'
const THEME_KEY = 'sadak_theme'

const applyTheme = (theme) => {
  if (theme === 'dark') {
    document.documentElement.classList.add('dark')
  } else if (theme === 'light') {
    document.documentElement.classList.remove('dark')
  } else {
    // system
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    document.documentElement.classList.toggle('dark', dark)
  }
}

// Sensible defaults so components never get null
const DEFAULT_SETTINGS = {
  notifications: { status_updates:true, confirmations:true, nearby:true, nearby_radius:2, municipality:false, reminder:false, fixed_alerts:true },
  map:           { default_view:'pins', default_zoom:13, show_fixed:true, show_labels:true, cluster_pins:true },
  reporting:     { auto_ai:true, save_photos:false, require_photo:true, offline_mode:true, auto_sync:true },
  privacy:       { show_name:true, anonymous:false, leaderboard:false, exact_location:true, blur_location:false, public_profile:true },
  account:       { language:'en', theme:'system' },
}

export function SettingsProvider({ children }) {
  const { isLoggedIn } = useAuth()
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)

  // Single source of truth for language — initialised from localStorage so it
  // survives hard refresh for both logged-in and logged-out users.
  const [lang, setLangState] = useState(
    () => localStorage.getItem(LANG_KEY) || 'en'
  )

  // Single source of truth for theme
  const [theme, setThemeState] = useState(
    () => localStorage.getItem(THEME_KEY) || 'system'
  )

  const loadSettings = useCallback(async () => {
    try {
      const res = await getSettings()
      const s = { ...DEFAULT_SETTINGS, ...res.data }
      setSettings(s)
      
      // Server is authoritative for logged-in users; sync to localStorage.
      const serverLang = s.account?.language
      if (serverLang && serverLang !== localStorage.getItem(LANG_KEY)) {
        localStorage.setItem(LANG_KEY, serverLang)
        setLangState(serverLang)
      }
      
      const serverTheme = s.account?.theme || 'system'
      if (serverTheme !== localStorage.getItem(THEME_KEY)) {
        localStorage.setItem(THEME_KEY, serverTheme)
        setThemeState(serverTheme)
      }
      applyTheme(serverTheme)
    } catch (e) {
      // silently fall back to defaults
      const stored = localStorage.getItem(THEME_KEY) || 'system'
      applyTheme(stored)
    }
  }, [])

  useEffect(() => {
    if (isLoggedIn) {
      loadSettings()
    } else {
      setSettings(DEFAULT_SETTINGS)
      // Restore lang and theme from localStorage for logged-out state
      const storedLang = localStorage.getItem(LANG_KEY) || 'en'
      setLangState(storedLang)
      const storedTheme = localStorage.getItem(THEME_KEY) || 'system'
      setThemeState(storedTheme)
      applyTheme(storedTheme)
    }
  }, [isLoggedIn, loadSettings])

  /**
   * setLang — the one place that changes the active language.
   * Writes to localStorage (all users) and to the account API (logged-in).
   */
  const setLang = useCallback((l) => {
    setLangState(l)
    localStorage.setItem(LANG_KEY, l)
    if (isLoggedIn) {
      updateAccount({ language: l }).catch(() => {})
    }
  }, [isLoggedIn])

  /**
   * setTheme — the one place that changes the active theme.
   * Writes to localStorage (all users) and to the account API (logged-in).
   */
  const setTheme = useCallback((t) => {
    setThemeState(t)
    localStorage.setItem(THEME_KEY, t)
    applyTheme(t)
    if (isLoggedIn) {
      updateAccount({ theme: t }).catch(() => {})
    }
  }, [isLoggedIn])

  const refresh = useCallback(() => loadSettings(), [loadSettings])

  return (
    <SettingsContext.Provider value={{ settings, refresh, applyTheme, lang, setLang, theme, setTheme }}>
      {children}
    </SettingsContext.Provider>
  )
}

export const useSettings = () => useContext(SettingsContext)
