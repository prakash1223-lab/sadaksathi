import { useNavigate } from 'react-router-dom'
import WizardHeader from './WizardHeader'
import { useLang, tr } from './i18n'

export default function Step4Placeholder() {
  const navigate = useNavigate()
  const lang = useLang()
  return (
    <div className="min-h-screen bg-sadak-bg flex flex-col">
      <WizardHeader
        step={4}
        title="Review"
        onBack={() => navigate('/report/v2/location')}
        onClose={() => navigate('/report/v2')}
        ariaLabel="Step 4 of 4"
      />
      <div className="flex-1 flex items-center justify-center">
        <p className="text-sadak-muted text-sm">{tr('step4ComingNext', lang)}</p>
      </div>
    </div>
  )
}
