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
