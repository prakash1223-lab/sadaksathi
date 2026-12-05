import { createContext, useContext, useState, useCallback } from 'react'

/**
 * Report wizard (v2 flow) shared state.
 *
 * Holds the photos chosen in step 1 (compressed File objects, max 3) and
 * the AI analysis result, so steps 2-4 can pre-fill category / description
 * without re-uploading or re-analysing.
 */

const ReportWizardContext = createContext(null)

const MAX_PHOTOS = 3

const EMPTY_AI_RESULT_FIELDS = { category: null, subcategory: null, description: null, confidence: 0 }

export function ReportWizardProvider({ children }) {
  const [photos, setPhotos] = useState([])
  const [aiResult, setAiResult] = useState(null)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState(null)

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

  /** Clear the whole wizard (on discard / after submit in step 4). */
  const resetWizard = useCallback(() => {
    setPhotos([])
    setAiResult(null)
    setAiLoading(false)
    setAiError(null)
  }, [])

  return (
    <ReportWizardContext.Provider
      value={{
        photos,
        aiResult,
        aiLoading,
        aiError,
        addPhotos,
        removePhoto,
        setAiResult,
        setAiLoading,
        setAiError,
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
