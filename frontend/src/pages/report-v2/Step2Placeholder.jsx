import { useNavigate } from 'react-router-dom'
import { useReportWizard } from '../../contexts/ReportWizardContext'
import { useLang, tr } from './i18n'
import WizardHeader from './WizardHeader'

/**
 * Report wizard (v2) — Step 2 placeholder (details / category picker
 * is built in the next task). Shows the same wizard chrome so the
 * step 1 "Next" button has somewhere to land.
 */
export default function Step2Placeholder() {
  const navigate = useNavigate()
  const lang = useLang()
  const t = (key) => tr(key, lang)
  const { photos, resetWizard } = useReportWizard()

  const onClose = () => {
    if (photos.length > 0) {
      resetWizard()
    }
    navigate('/')
  }

  return (
    <div
      className="min-h-screen bg-sadak-bg flex flex-col"
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <WizardHeader step={2} title={t('reportAnIssue')} onClose={onClose} />

      <main className="flex-1 flex items-center justify-center px-6">
        <div className="text-center">
          <div className="w-16 h-16 rounded-3xl bg-sadak-green/10 flex items-center justify-center mx-auto mb-4">
            <span className="text-2xl">🛠️</span>
          </div>
          <h1 className="text-xl font-bold text-sadak-text">{t('step2ComingNext')}</h1>
        </div>
      </main>
    </div>
  )
}
