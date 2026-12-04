import { Camera, ThumbsUp, Wrench, CheckCircle } from 'lucide-react'

export default function HowItWorks({ lang }) {
  const t = (en, ne) => lang === 'ne' ? ne : en

  const steps = [
    {
      n: 1,
      icon: Camera,
      title: t('Snap and report', 'फोटो खिच्नुहोस्'),
      body: t(
        'Take a photo, GPS adds the spot, AI identifies the damage type.',
        'फोटो खिच्नुहोस्, GPS ले स्थान थप्छ, AI ले क्षतिको प्रकार पहिचान गर्छ।'
      ),
      dark: false,
    },
    {
      n: 2,
      icon: ThumbsUp,
      title: t('Neighbours back it', 'छिमेकीहरूले समर्थन गर्छन्'),
      body: t(
        'Upvotes from locals push the worst problems to the top.',
        'स्थानीयहरूको अपभोटले सबैभन्दा खराब समस्याहरूलाई माथि पुर्याउँछ।'
      ),
      dark: false,
    },
    {
      n: 3,
      icon: Wrench,
      title: t('Work begins', 'काम सुरु हुन्छ'),
      body: t(
        'The status is set to in-progress, and you get a notification.',
        'स्थिति in-progress मा सेट हुन्छ, र तपाईंलाई सूचना आउँछ।'
      ),
      dark: false,
    },
    {
      n: 4,
      icon: CheckCircle,
      title: t('Fixed, with proof', 'प्रमाणसहित समाधान'),
      body: t(
        'After anyone closes the report, anyone can see the before/after.',
        'कसैले रिपोर्ट बन्द गरेपछि, सबैले पहिले/पछिको फोटो देख्न सक्छन्।'
      ),
      dark: true,
    },
  ]

  return (
    <section id="how" className="py-16 bg-[#F7F6F1]">
      <div className="max-w-6xl mx-auto px-4">
        <p className="text-xs font-semibold text-[#15803D] uppercase tracking-widest text-center mb-2">
          {t('HOW IT WORKS', 'यसरी काम गर्छ')}
        </p>
        <h2 className="text-2xl sm:text-3xl font-bold text-[#14532D] text-center mb-10 font-['Plus_Jakarta_Sans']">
          {t(
            'From pothole to fixed, and you see every step',
            'खाल्डोबाट समाधानसम्म, हर कदम तपाईंसँगै'
          )}
        </h2>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {steps.map(({ n, icon: Icon, title, body, dark }) => (
            <div
              key={n}
              className="relative rounded-2xl p-5 pt-8"
              style={{
                background: dark ? '#14532D' : 'white',
                border: dark ? 'none' : '1px solid #E5E3DA',
              }}
            >
              {/* Step number circle */}
              <div
                className="absolute -top-3.5 left-5 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shadow"
                style={{
                  background: dark ? '#E0A100' : '#15803D',
                  color: 'white',
                }}
              >
                {n}
              </div>

              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center mb-3"
                style={{ background: dark ? 'rgba(255,255,255,0.1)' : '#E3F1E6' }}
              >
                <Icon size={18} style={{ color: dark ? 'white' : '#15803D' }} />
              </div>

              <p
                className="font-semibold text-sm mb-1.5 font-['Plus_Jakarta_Sans']"
                style={{ color: dark ? 'white' : '#14532D' }}
              >
                {title}
              </p>
              <p
                className="text-xs leading-relaxed"
                style={{ color: dark ? 'rgba(255,255,255,0.7)' : '#4B5563' }}
              >
                {body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
