import { createContext, useContext, useState, useCallback } from 'react'

/**
 * Report wizard (v2 flow) shared state.
 *
 * Holds the photos chosen in step 1 (compressed File objects, max 3) and
 * the AI analysis result, so steps 2-4 can pre-fill category / description
 * without re-uploading or re-analysing.
 *
 * Step 2 adds: selectedCategory, selectedSubcategory, severity,
 * description, affected.
 *
 * Step 3 adds: lat, lng, accuracy, area_name, area_name_ne, landmark.
 */

const ReportWizardContext = createContext(null)

const MAX_PHOTOS = 3

export function ReportWizardProvider({ children }) {
  // Step 1
  const [photos, setPhotos] = useState([])
  const [aiResult, setAiResult] = useState(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState(null)

  // Step 2
  const [selectedCategory, setSelectedCategoryState] = useState(null)
  const [selectedSubcategory, setSelectedSubcategoryState] = useState(null)
  const [severity, setSeverityState] = useState(null)
  const [description, setDescriptionState] = useState('')
  const [affected, setAffectedState] = useState([])

  // Step 3
  const [lat, setLatState] = useState(null)
  const [lng, setLngState] = useState(null)
  const [accuracy, setAccuracyState] = useState(null)
  const [area_name, setAreaNameState] = useState(null)
  const [area_name_ne, setAreaNameNeState] = useState(null)
  const [landmark, setLandmarkState] = useState('')
  const [municipality, setMunicipalityState] = useState(null)
  const [ward, setWardState] = useState(null)

  /** Append photo File objects (already compressed by the caller), capped at MAX_PHOTOS. */
  const addPhotos = useCallback((files) => {
    const incoming = Array.isArray(files) ? files : [files]
    if (!incoming.length) return
    setPhotos((prev) => [...prev, ...incoming].slice(0, MAX_PHOTOS))
  }, [])

  /** Remove one photo by index. */
  const removePhoto = useCallback((index) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index))
  }, [])

  /** Set category and clear subcategory. */
  const setCategory = useCallback((cat) => {
    setSelectedCategoryState(cat)
    setSelectedSubcategoryState(null)
  }, [])

  const setSubcategory = useCallback((sub) => {
    setSelectedSubcategoryState(sub)
  }, [])

  const setSeverity = useCallback((sev) => {
    setSeverityState(sev)
  }, [])

  const setDescription = useCallback((desc) => {
    setDescriptionState(desc)
  }, [])

  const setAffected = useCallback((aff) => {
    setAffectedState(aff)
  }, [])

  const setLocation = useCallback(({ lat: la, lng: ln, accuracy: acc, area_name: an, area_name_ne: ane }) => {
    setLatState(la)
    setLngState(ln)
    setAccuracyState(acc ?? null)
    setAreaNameState(an ?? null)
    setAreaNameNeState(ane ?? null)
  }, [])

  const setMunicipality = useCallback((m) => {
    setMunicipalityState(m)
  }, [])

  const setWard = useCallback((w) => {
    setWardState(w)
  }, [])

  const setLandmark = useCallback((str) => {
    setLandmarkState(str)
  }, [])

  /** Clear the whole wizard (on discard / after submit in step 4). */
  const resetWizard = useCallback(() => {
    setPhotos([])
    setAiResult(null)
    setAiLoading(false)
    setAiError(null)
    setSelectedCategoryState(null)
    setSelectedSubcategoryState(null)
    setSeverityState(null)
    setDescriptionState('')
    setAffectedState([])
    setLatState(null)
    setLngState(null)
    setAccuracyState(null)
    setAreaNameState(null)
    setAreaNameNeState(null)
    setLandmarkState('')
    setMunicipalityState(null)
    setWardState(null)
  }, [])

  return (
    <ReportWizardContext.Provider
      value={{
        // Step 1
        photos,
        aiResult,
        aiLoading,
        aiError,
        addPhotos,
        removePhoto,
        setAiResult,
        setAiLoading,
        setAiError,
        // Step 2
        selectedCategory,
        selectedSubcategory,
        severity,
        description,
        affected,
        setCategory,
        setSubcategory,
        setSeverity,
        setDescription,
        setAffected,
        // Step 3
        lat,
        lng,
        accuracy,
        area_name,
        area_name_ne,
        landmark,
        municipality,
        ward,
        setLocation,
        setLandmark,
        setMunicipality,
        setWard,
        // Shared
        resetWizard,
      }}
    >
      {children}
    </ReportWizardContext.Provider>
  )
}

export const useReportWizard = () => {
  const ctx = useContext(ReportWizardContext)
  if (!ctx) throw new Error('useReportWizard must be used inside ReportWizardProvider')
  return ctx
}
