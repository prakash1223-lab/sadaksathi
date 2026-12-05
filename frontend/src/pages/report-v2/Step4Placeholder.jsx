import { useNavigate } from 'react-router-dom'
import WizardHeader from './WizardHeader'
import WizardLayout from './WizardLayout'
import { useLang, tr } from './i18n'

export default function Step4Placeholder() {
  const navigate = useNavigate()
  const lang = useLang()
  return (
    <WizardLayout
      header={
        <WizardHeader
          step={4}
          title="Review"
          onBack={() => navigate('/report/v2/location')}
          onClose={() => navigate('/report/v2')}
          ariaLabel="Step 4 of 4"
        />
      }
      footer={null}
    >
      <div className="flex items-center justify-center py-12">
        <p className="text-sadak-muted text-sm">{tr('step4ComingNext', lang)}</p>
      </div>
    </WizardLayout>
  )
}
