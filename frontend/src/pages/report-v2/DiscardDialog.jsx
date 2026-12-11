/**
 * "Discard this report?" confirmation — shared by all wizard steps
 * that can be closed with photos already added.
 */
export default function DiscardDialog({ onDiscard, onKeep, t }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-6">
      <div className="bg-sadak-card rounded-3xl p-6 w-full max-w-sm text-center shadow-2xl">
        <h3 className="text-lg font-bold text-sadak-text mb-2">{t('discardReport')}</h3>
        <p className="text-sm text-sadak-muted mb-6">{t('photosWillBeLost')}</p>
        <div className="flex gap-3">
          <button
            onClick={onKeep}
            className="flex-1 min-h-[44px] rounded-2xl border-2 border-sadak-border font-semibold text-sm text-sadak-text active:bg-sadak-bg transition-colors"
          >
            {t('keepEditing')}
          </button>
          <button
            onClick={onDiscard}
            className="flex-1 min-h-[44px] rounded-2xl bg-red-600 text-white font-semibold text-sm active:bg-red-700 transition-colors"
          >
            {t('discard')}
          </button>
        </div>
      </div>
    </div>
  )
}
