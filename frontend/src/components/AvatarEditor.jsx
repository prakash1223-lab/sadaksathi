/**
 * AvatarEditor.jsx — Pick, crop, and upload a profile photo.
 *
 * Props:
 *   hasPhoto  bool      — whether the user currently has a photo
 *   lang      string    — 'en' | 'ne'
 *   onClose   ()=>void
 *   onUploaded (url)=>void
 *   onRemoved ()=>void
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import { Camera, Image as ImageIcon, Trash2, Loader2 } from 'lucide-react'
import { uploadAvatar, removeAvatar } from '../api/auth'
import { showGlobalToast } from '../utils/toast'

// ── i18n ──────────────────────────────────────────────────────────────────────
const AE_STRINGS = {
  profilePhoto:         { en: 'Profile photo',                 ne: 'प्रोफाइल फोटो' },
  takePhoto:            { en: 'Take a photo',                  ne: 'फोटो खिच्नुहोस्' },
  chooseGallery:        { en: 'Choose from gallery',           ne: 'ग्यालरीबाट छान्नुहोस्' },
  removePhoto:          { en: 'Remove photo',                  ne: 'फोटो हटाउनुहोस्' },
  cancel:               { en: 'Cancel',                        ne: 'रद्द गर्नुहोस्' },
  moveAndZoom:          { en: 'Move and zoom',                 ne: 'सार्नुहोस् र जुम गर्नुहोस्' },
  usePhoto:             { en: 'Use photo',                     ne: 'फोटो प्रयोग गर्नुहोस्' },
  chooseAnother:        { en: 'Choose another photo',          ne: 'अर्को फोटो छान्नुहोस्' },
  zoom:                 { en: 'Zoom',                          ne: 'जुम' },
  cropArea:             { en: 'Crop area',                     ne: 'क्रप गर्ने क्षेत्र' },
  cropHint:             { en: 'Drag the photo and use the slider. The circle is what people will see.',
                          ne: 'फोटो तान्नुहोस् र स्लाइडर प्रयोग गर्नुहोस्। सर्कलभित्रको भाग मान्छेहरूले देख्नेछन्।' },
  invalidType:          { en: 'Only JPG, PNG or WebP photos are allowed.',
                          ne: 'JPG, PNG वा WebP फोटो मात्र अनुमति छ।' },
  tooLarge:             { en: 'Photo is too large (max 20 MB).',
                          ne: 'फोटो धेरै ठूलो छ (अधिकतम २० MB)।' },
  cannotOpen:           { en: 'This photo could not be opened.',
                          ne: 'यो फोटो खोल्न सकिएन।' },
  removeFailed:         { en: 'Could not remove photo. Please try again.',
                          ne: 'फोटो हटाउन सकिएन। फेरि प्रयास गर्नुहोस्।' },
  uploadFailed:         { en: 'Could not upload photo. Please try again.',
                          ne: 'फोटो अपलोड गर्न सकिएन। फेरि प्रयास गर्नुहोस्।' },
}

function ae(key, lang) {
  const entry = AE_STRINGS[key]
  if (!entry) return key
  return entry[lang] ?? entry.en ?? key
}

// ── Constants ─────────────────────────────────────────────────────────────────
const MAX_BYTES = 20 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const OUTPUT_SIZE = 512

// ── Main component ─────────────────────────────────────────────────────────────
export default function AvatarEditor({ hasPhoto, lang, onClose, onUploaded, onRemoved }) {
  const [step, setStep] = useState('options') // 'options' | 'crop'

  // ── Options step state ────────────────────────────────────────────────────
  const cameraInputRef  = useRef(null)
  const galleryInputRef = useRef(null)
  const sheetRef        = useRef(null)

  // ── Crop step state ───────────────────────────────────────────────────────
  const [imgBitmap, setImgBitmap] = useState(null)   // ImageBitmap or null
  const [imgElement, setImgElement] = useState(null) // HTMLImageElement fallback
  const [objUrl, setObjUrl]  = useState(null)        // object URL to revoke
  const [pickedFile, setPickedFile] = useState(null) // original File for "choose another"

  const [boxSide, setBoxSide] = useState(
    () => Math.min(358, (typeof window !== 'undefined' ? window.innerWidth : 390) - 32)
  )
  const circleDiam = Math.round(boxSide * 0.72)

  // Update boxSide on orientation change / resize
  useEffect(() => {
    const onResize = () => {
      const next = Math.min(358, window.innerWidth - 32)
      setBoxSide((prev) => {
        if (prev !== next) {
          // Re-clamp offset to new geometry after state update
          return next
        }
        return prev
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const [zoom, setZoom]   = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [uploading, setUploading] = useState(false)

  // Pointer drag state (refs to avoid re-renders mid-drag)
  const dragRef = useRef(null)
  const canvasRef = useRef(null)
  const cropBoxRef = useRef(null)

  // ── Focus trap: shift focus into sheet on open ────────────────────────────
  useEffect(() => {
    if (step === 'options' && sheetRef.current) {
      const first = sheetRef.current.querySelector(
        'button, [href], input, [tabindex]:not([tabindex="-1"])'
      )
      first?.focus()
    }
  }, [step])

  // ── Escape closes ────────────────────────────────────────────────────────
  useEffect(() => {
    const handler = (e) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  // ── Clean up object URLs / bitmaps when leaving crop ─────────────────────
  const releaseCrop = useCallback(() => {
    if (imgBitmap) { imgBitmap.close(); setImgBitmap(null) }
    if (objUrl) { URL.revokeObjectURL(objUrl); setObjUrl(null) }
    setImgElement(null)
  }, [imgBitmap, objUrl])

  useEffect(() => {
    return () => {
      // Clean up on unmount
      if (imgBitmap) imgBitmap.close()
      if (objUrl) URL.revokeObjectURL(objUrl)
    }
  }, [imgBitmap, objUrl])

  // ── File picked handler ───────────────────────────────────────────────────
  const handleFile = async (file) => {
    if (!file) return

    // Validation
    if (!ALLOWED_TYPES.includes(file.type)) {
      showGlobalToast(ae('invalidType', lang), 'error')
      return
    }
    if (file.size > MAX_BYTES) {
      showGlobalToast(ae('tooLarge', lang), 'error')
      return
    }

    // Release any previous crop resources
    releaseCrop()
    setPickedFile(file)
    setZoom(1)
    setOffset({ x: 0, y: 0 })

    // Decode image — try ImageBitmap first, fall back to HTMLImageElement
    const tryFallback = async () => {
      const url = URL.createObjectURL(file)
      setObjUrl(url)
      const img = new window.Image()
      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
        img.src = url
      })
      setImgElement(img)
      setImgBitmap(null)
    }

    try {
      if (typeof createImageBitmap === 'function') {
        try {
          const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
          setImgBitmap(bmp)
          setImgElement(null)
        } catch {
          // ImageBitmap failed (e.g. imageOrientation unsupported) — use fallback
          await tryFallback()
        }
      } else {
        await tryFallback()
      }
      setStep('crop')
    } catch {
      showGlobalToast(ae('cannotOpen', lang), 'error')
      // Stay on options
    }
  }

  // ── Remove photo ─────────────────────────────────────────────────────────
  const handleRemove = async () => {
    try {
      await removeAvatar()
      onRemoved()
      onClose()
    } catch (err) {
      const msg = err.response?.data?.detail || ae('removeFailed', lang)
      showGlobalToast(msg, 'error')
    }
  }

  // ── Upload ────────────────────────────────────────────────────────────────
  const handleUsePhoto = async () => {
    if (!canvasRef.current) return
    setUploading(true)

    try {
      // Draw onto 512×512 canvas
      const canvas = canvasRef.current
      const ctx = canvas.getContext('2d')
      canvas.width  = OUTPUT_SIZE
      canvas.height = OUTPUT_SIZE

      const src = imgBitmap || imgElement
      if (!src) return

      const srcW = imgBitmap ? imgBitmap.width  : imgElement.naturalWidth
      const srcH = imgBitmap ? imgBitmap.height : imgElement.naturalHeight

      // object-fit cover logic: scale so shorter side = boxSide at zoom 1
      const scale = (zoom * boxSide) / Math.min(srcW, srcH)
      const dw = srcW * scale
      const dh = srcH * scale

      // The circle square in display coords (relative to boxSide)
      const circleLeft = (boxSide - circleDiam) / 2
      const circleTop  = (boxSide - circleDiam) / 2

      // We draw the full image into the circle's bounding square
      // offset.x/y move the image so the drawn region = what the user sees
      const imgX = (boxSide - dw) / 2 + offset.x
      const imgY = (boxSide - dh) / 2 + offset.y

      // Source coords corresponding to the circle bounding box
      const srcCropX = (circleLeft - imgX) / scale
      const srcCropY = (circleTop  - imgY) / scale
      const srcCropS = circleDiam / scale

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
      ctx.drawImage(src, srcCropX, srcCropY, srcCropS, srcCropS, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE)

      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.9))
      const avatarFile = new File([blob], 'avatar.jpg', { type: 'image/jpeg' })

      const res = await uploadAvatar(avatarFile)
      onUploaded(res.data.avatar_url)
      onClose()
    } catch (err) {
      if (err.response?.status !== 429) {
        const msg = err.response?.data?.detail || ae('uploadFailed', lang)
        showGlobalToast(msg, 'error')
      }
    } finally {
      setUploading(false)
    }
  }

  // ── Pointer drag handlers ─────────────────────────────────────────────────
  const getImageDimensions = useCallback(() => {
    const src = imgBitmap || imgElement
    if (!src) return { srcW: 1, srcH: 1 }
    const srcW = imgBitmap ? imgBitmap.width  : imgElement.naturalWidth
    const srcH = imgBitmap ? imgBitmap.height : imgElement.naturalHeight
    return { srcW, srcH }
  }, [imgBitmap, imgElement])

  const clampOffset = useCallback((x, y, z) => {
    const { srcW, srcH } = getImageDimensions()
    const scale = (z * boxSide) / Math.min(srcW, srcH)
    const dw = srcW * scale
    const dh = srcH * scale

    // The image must cover the full circle bounding box
    // Circle bounding box in boxSide coords: [circleLeft, circleTop, circleDiam, circleDiam]
    const circleLeft = (boxSide - circleDiam) / 2
    const circleTop  = (boxSide - circleDiam) / 2

    // Image top-left in display coords: (boxSide - dw)/2 + x
    const imgX = (boxSide - dw) / 2 + x
    const imgY = (boxSide - dh) / 2 + y

    // imgX must be <= circleLeft and imgX + dw must be >= circleLeft + circleDiam
    const minX = circleLeft + circleDiam - dw - (boxSide - dw) / 2  // simplifies to: circleLeft + circleDiam - (boxSide + dw)/2
    const maxX = circleLeft - (boxSide - dw) / 2                     // simplifies to: circleLeft - (boxSide - dw)/2

    const minY = circleTop + circleDiam - dh - (boxSide - dh) / 2
    const maxY = circleTop - (boxSide - dh) / 2

    return {
      x: Math.max(minX, Math.min(maxX, x)),
      y: Math.max(minY, Math.min(maxY, y)),
    }
  }, [getImageDimensions, boxSide, circleDiam])

  const handlePointerDown = (e) => {
    cropBoxRef.current?.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startY: e.clientY, ox: offset.x, oy: offset.y }
  }

  const handlePointerMove = (e) => {
    if (!dragRef.current) return
    const dx = e.clientX - dragRef.current.startX
    const dy = e.clientY - dragRef.current.startY
    const clamped = clampOffset(dragRef.current.ox + dx, dragRef.current.oy + dy, zoom)
    setOffset(clamped)
  }

  const handlePointerUp = () => {
    dragRef.current = null
  }

  // Arrow key movement
  const handleCropKeyDown = (e) => {
    const moves = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }
    if (moves[e.key]) {
      e.preventDefault()
      const [dx, dy] = moves[e.key]
      setOffset((prev) => clampOffset(prev.x + dx, prev.y + dy, zoom))
    }
  }

  // Re-clamp offset when boxSide changes (orientation flip)
  useEffect(() => {
    if (step === 'crop') {
      setOffset((prev) => clampOffset(prev.x, prev.y, zoom))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxSide])

  // Re-clamp offset when zoom changes
  const handleZoomChange = (newZoom) => {
    setZoom(newZoom)
    setOffset((prev) => clampOffset(prev.x, prev.y, newZoom))
  }

  // ── Draw crop preview canvas (always dark) ────────────────────────────────
  // For the ImageBitmap path: redraw the preview canvas whenever zoom/offset/boxSide
  // change so the visual always matches what handleUsePhoto will export.
  const previewCanvasRef = useRef(null)
  useEffect(() => {
    const canvas = previewCanvasRef.current
    if (!canvas || !imgBitmap) return
    const ctx = canvas.getContext('2d')
    const srcW = imgBitmap.width
    const srcH = imgBitmap.height
    const scale = (zoom * boxSide) / Math.min(srcW, srcH)
    const dw = srcW * scale
    const dh = srcH * scale
    const imgX = (boxSide - dw) / 2 + offset.x
    const imgY = (boxSide - dh) / 2 + offset.y
    canvas.width = boxSide
    canvas.height = boxSide
    ctx.clearRect(0, 0, boxSide, boxSide)
    ctx.drawImage(imgBitmap, imgX, imgY, dw, dh)
  }, [imgBitmap, zoom, offset, boxSide])

  // For the img-fallback path, use CSS position/size (same as before)
  const src = imgBitmap || imgElement
  let imgStyle = {}
  if (imgElement && !imgBitmap) {
    const srcW = imgElement.naturalWidth
    const srcH = imgElement.naturalHeight
    const scale = (zoom * boxSide) / Math.min(srcW, srcH)
    const dw = srcW * scale
    const dh = srcH * scale
    const imgX = (boxSide - dw) / 2 + offset.x
    const imgY = (boxSide - dh) / 2 + offset.y
    imgStyle = {
      position: 'absolute',
      left: imgX,
      top: imgY,
      width: dw,
      height: dh,
      userSelect: 'none',
      pointerEvents: 'none',
    }
  }

  // ── Hidden file inputs — always mounted so refs are stable ──────────────
  const fileInputs = (
    <>
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; handleFile(f) }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; handleFile(f) }}
      />
    </>
  )

  // ── Render: options step ──────────────────────────────────────────────────
  if (step === 'options') {
    return (
      /* Dim overlay */
      <div
        className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
        style={{ background: 'rgba(0,0,0,0.55)' }}
        onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
      >
        {fileInputs}

        {/* Sheet / card */}
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-label={ae('profilePhoto', lang)}
          className="w-full md:w-auto md:min-w-[320px] md:max-w-sm
            bg-sadak-card text-sadak-text border border-sadak-border
            rounded-t-2xl md:rounded-2xl shadow-2xl
            focus:outline-none"
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drag handle (mobile only) */}
          <div className="flex justify-center pt-3 pb-1 md:hidden">
            <div className="w-10 h-1 rounded-full bg-sadak-border" />
          </div>

          {/* Title */}
          <div className="px-6 pt-3 pb-4 border-b border-sadak-border">
            <p className="font-bold text-base text-sadak-text">
              {ae('profilePhoto', lang)}
            </p>
          </div>

          {/* Rows */}
          <div className="py-2">
            {/* Take a photo */}
            <button
              className="w-full flex items-center gap-4 px-6 text-sadak-text hover:bg-sadak-tint transition-colors"
              style={{ minHeight: 56 }}
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera size={20} strokeWidth={1.8} />
              <span className="text-[15px] font-medium">{ae('takePhoto', lang)}</span>
            </button>

            {/* Choose from gallery */}
            <button
              className="w-full flex items-center gap-4 px-6 text-sadak-text hover:bg-sadak-tint transition-colors"
              style={{ minHeight: 56 }}
              onClick={() => galleryInputRef.current?.click()}
            >
              <ImageIcon size={20} strokeWidth={1.8} />
              <span className="text-[15px] font-medium">{ae('chooseGallery', lang)}</span>
            </button>

            {/* Remove photo — only if hasPhoto */}
            {hasPhoto && (
              <button
                className="w-full flex items-center gap-4 px-6 text-sadak-muted hover:bg-sadak-tint transition-colors"
                style={{ minHeight: 56 }}
                onClick={handleRemove}
              >
                <Trash2 size={20} strokeWidth={1.8} />
                <span className="text-[15px] font-medium">{ae('removePhoto', lang)}</span>
              </button>
            )}
          </div>

          {/* Cancel button */}
          <div className="px-4 pb-4 pt-2 border-t border-sadak-border">
            <button
              className="w-full text-sadak-text font-semibold py-3 rounded-xl border border-sadak-border hover:bg-sadak-tint transition-colors"
              style={{ minHeight: 44 }}
              onClick={onClose}
            >
              {ae('cancel', lang)}
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── Render: crop step ─────────────────────────────────────────────────────
  return (
    <div
      className="fixed inset-0 z-50 flex items-start md:items-center justify-center md:p-4"
      style={{ background: '#111111' }}
    >
      {fileInputs}

      {/* Inner container: full screen on phone, card on wide */}
      <div
        className="w-full h-full md:h-auto md:w-full md:max-w-md md:rounded-2xl flex flex-col overflow-hidden"
        style={{ background: '#111111', color: '#ffffff' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 shrink-0">
          <button
            className="text-white/80 hover:text-white font-medium text-sm py-1 px-2 rounded-lg -ml-2"
            style={{ minHeight: 44 }}
            onClick={() => { releaseCrop(); setStep('options') }}
          >
            {ae('cancel', lang)}
          </button>
          <p className="font-semibold text-sm">{ae('moveAndZoom', lang)}</p>
          {/* Spacer to balance Cancel */}
          <span className="w-16" />
        </div>

        {/* Crop area */}
        <div className="flex-1 flex flex-col items-center justify-center gap-5 px-4 pb-4 overflow-hidden">
          {/* Square crop box */}
          <div
            ref={cropBoxRef}
            role="img"
            aria-label={ae('cropArea', lang)}
            tabIndex={0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={handleCropKeyDown}
            className="relative overflow-hidden rounded-sm cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-white/50 shrink-0"
            style={{
              width: boxSide,
              height: boxSide,
              touchAction: 'none',
              background: '#222222',
              userSelect: 'none',
            }}
          >
            {/* Image */}
            {src && (
              imgBitmap ? (
                /* Canvas redraws via useEffect on zoom/offset/boxSide change */
                <canvas
                  ref={previewCanvasRef}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: boxSide,
                    height: boxSide,
                    userSelect: 'none',
                    pointerEvents: 'none',
                  }}
                />
              ) : imgElement ? (
                <img
                  src={imgElement.src}
                  alt=""
                  draggable={false}
                  style={imgStyle}
                />
              ) : null
            )}

            {/* Circle overlay via box-shadow */}
            <div
              style={{
                position: 'absolute',
                left: (boxSide - circleDiam) / 2,
                top:  (boxSide - circleDiam) / 2,
                width: circleDiam,
                height: circleDiam,
                borderRadius: '50%',
                border: '2px solid rgba(255,255,255,0.85)',
                boxShadow: `0 0 0 ${boxSide}px rgba(0,0,0,0.55)`,
                pointerEvents: 'none',
              }}
            />
          </div>

          {/* Hint */}
          <p className="text-xs text-white/60 text-center leading-relaxed" style={{ maxWidth: boxSide }}>
            {ae('cropHint', lang)}
          </p>

          {/* Zoom slider */}
          <div className="w-full flex flex-col gap-1" style={{ maxWidth: boxSide }}>
            <label className="text-xs text-white/60 font-medium">{ae('zoom', lang)}</label>
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              className="w-full accent-white"
              style={{ minHeight: 44 }}
              aria-label={ae('zoom', lang)}
            />
          </div>

          {/* Buttons */}
          <div className="flex flex-col gap-3 w-full" style={{ maxWidth: boxSide }}>
            <button
              onClick={handleUsePhoto}
              disabled={uploading}
              className="w-full flex items-center justify-center gap-2 font-bold rounded-xl text-white transition-colors disabled:opacity-60"
              style={{
                minHeight: 52,
                background: '#C2410C',
              }}
            >
              {uploading ? (
                <Loader2 size={18} className="animate-spin" />
              ) : null}
              {ae('usePhoto', lang)}
            </button>

            <button
              onClick={() => galleryInputRef.current?.click()}
              disabled={uploading}
              className="w-full font-semibold rounded-xl border border-white/40 text-white hover:bg-white/10 transition-colors disabled:opacity-60"
              style={{ minHeight: 48 }}
            >
              {ae('chooseAnother', lang)}
            </button>
          </div>
        </div>
      </div>

      {/* Hidden canvas used at upload time */}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  )
}
