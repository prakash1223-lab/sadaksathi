import { useState, useEffect } from 'react'
import { useSettings } from '../../context/SettingsContext'

/**
 * Wizard (v2) strings — English + Nepali.
 * Follows the app's existing translation pattern (see
 * components/home/*): lang 'en' | 'ne' chosen from localStorage
 * 'sadak_lang' or the user's saved account settings.
 */
export const STRINGS = {
  reportAnIssue: { en: 'Report an issue', np: 'समस्या रिपोर्ट गर्नुहोस्' },
  whatDidYouSee: { en: 'What did you see?', np: 'तपाईंले के देख्नुभयो?' },
  startWithPhoto: {
    en: "Start with a photo. We'll suggest the category for you.",
    np: 'फोटोबाट सुरु गर्नुहोस्। हामी वर्ग सुझाव दिनेछौं।',
  },
  takePhoto: { en: 'Take photo', np: 'फोटो खिच्नुहोस्' },
  chooseFromGallery: { en: 'Choose from gallery', np: 'ग्यालरीबाट रोज्नुहोस्' },
  hiddenLocationRemoved: { en: 'Hidden location data removed', np: 'लुकाइएको लोकेशन डेटा हटाइयो' },
  addPhoto: { en: 'Add photo', np: 'फोटो थप्नुहोस्' },
  upTo3Photos: { en: 'Up to 3 photos', np: '३ वटासम्म फोटो' },
  checkingYourPhoto: { en: 'Checking your photo…', np: 'तपाईंको फोटो जाँचिँदै…' },
  aiSuggests: { en: 'AI suggests (you can change it)', np: 'एआईको सुझाव (तपाईं बदल्न सक्नुहुन्छ)' },
  couldNotRecognise: {
    en: "We couldn't recognise an issue. You'll pick the category next.",
    np: 'हामीले समस्या चिन्न सकेनौं। अर्को चरणमा वर्ग छान्नुहोस्।',
  },
  aiUnavailable: {
    en: "AI help isn't available right now. Please pick the category next.",
    np: 'अहिले एआई सहायता उपलब्ध छैन। अर्को चरणमा वर्ग छान्नुहोस्।',
  },
  analysisFailed: {
    en: "We couldn't analyse your photo. Check your connection and try again.",
    np: 'तपाईंको फोटो विश्लेषण गर्न सकिएन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।',
  },
  tryAgain: { en: 'Try again', np: 'फेरि प्रयास गर्नुहोस्' },
  useSuggestion: { en: 'Use suggestion →', np: 'सुझाव प्रयोग गर्नुहोस् →' },
  next: { en: 'Next →', np: 'अर्को →' },
  discardReport: { en: 'Discard this report?', np: 'यो रिपोर्ट छाड्ने?' },
  photosWillBeLost: {
    en: 'If you go back, your photos will be lost.',
    np: 'फर्किनुहुन्छ भने तपाईंका फोटोहरू हराउनेछन्।',
  },
  discard: { en: 'Discard', np: 'छाड्नुहोस्' },
  keepEditing: { en: 'Keep editing', np: 'सम्पादन जारी राख्नुहोस्' },
  step2ComingNext: { en: 'Step 2 coming next', np: 'अर्को चरण चाँडै आउँदैछ' },
  tooManyTries: { en: 'Too many tries, please wait a few minutes.', np: 'धेरै प्रयास भयो, केही मिनेट प्रतीक्षा गर्नुहोस्।' },
  // Step 2 strings
  category: { en: 'Category', np: 'वर्ग' },
  whatExactly: { en: 'What exactly?', np: 'के ठ्याक्कै?' },
  howSerious: { en: 'How serious is it?', np: 'कति गम्भीर छ?' },
  descriptionOptional: { en: 'Description (optional)', np: 'विवरण (ऐच्छिक)' },
  whoAffected: { en: 'Who is affected? (optional)', np: 'को प्रभावित छ? (ऐच्छिक)' },
  severityMinor: { en: 'Minor', np: 'सानो' },
  severitySerious: { en: 'Serious', np: 'गम्भीर' },
  severityDangerous: { en: 'Dangerous', np: 'खतरनाक' },
  dangerousWarning: { en: 'If someone is in danger now, call Police 100 / Fire 101 / Ambulance 102 first.', np: 'यदि कोही अहिले खतरामा छ भने, पहिले प्रहरी १०० / दमकल १०१ / एम्बुलेन्स १०२ लाई फोन गर्नुहोस्।' },
  descriptionPlaceholder: { en: 'Describe what you see...', np: 'तपाईंले के देख्नुभयो वर्णन गर्नुहोस्...' },
  helpMeWrite: { en: 'Help me write', np: 'लेख्न मद्दत गर्नुहोस्' },
  nextLocation: { en: 'Next: location →', np: 'अर्को: स्थान →' },
  describeError: { en: 'Could not generate description. Please try again.', np: 'विवरण उत्पन्न गर्न सकिएन। पुनः प्रयास गर्नुहोस्।' },
  affectedMotorbikes: { en: 'Motorbikes', np: 'मोटरबाइक' },
  affectedPedestrians: { en: 'Pedestrians', np: 'पैदलयात्री' },
  affectedVehicles: { en: 'Vehicles', np: 'सवारीसाधन' },
  affectedCyclists: { en: 'Cyclists', np: 'साइकलचालक' },
  affectedSchoolArea: { en: 'School area', np: 'विद्यालय क्षेत्र' },
  affectedPublicTransport: { en: 'Public transport', np: 'सार्वजनिक यातायात' },
  step3ComingNext: { en: 'Step 3 coming next', np: 'चरण ३ चाँडै आउँदैछ' },
  helpMeWriteDisabledTitle: { en: 'Choose a category first', np: 'पहिले श्रेणी छान्नुहोस्' },
  hintChooseExactly: { en: 'Choose what exactly', np: 'के भयो छान्नुहोस्' },
  hintChooseSeverity: { en: 'Choose how serious it is', np: 'कति गम्भीर छ छान्नुहोस्' },
  // Step 3 strings
  dragMapHint: { en: 'Drag the map to move the pin', np: 'पिन सार्न नक्सा तान्नुहोस्' },
  findingPlace: { en: 'Finding place…', np: 'ठाउँ खोज्दै…' },
  gpsAccuracy: { en: 'GPS accuracy ±{n} m', np: 'GPS सटीकता ±{n} मि' },
  landmark: { en: 'Landmark', np: 'ल्यान्डमार्क' },
  landmarkOptional: { en: '(optional, helps workers find it)', np: '(ऐच्छिक, कामदारहरूलाई ठाउँ फेला पार्न मद्दत गर्दछ)' },
  landmarkPlaceholder: { en: 'e.g. In front of Chabahil Chowk bus stop', np: 'जस्तै: चाबहिल चोक बस स्टपको अगाडि' },
  alreadyReported: { en: 'Already reported {n} m away?', np: '{n} मि टाढा पहिले रिपोर्ट भयो?' },
  sameIssueUpvote: { en: 'Same issue: upvote', np: 'उही समस्या: अपभोट गर्नुहोस्' },
  itsDifferent: { en: "It's different", np: 'यो फरक छ' },
  viewReport: { en: 'View report', np: 'रिपोर्ट हेर्नुहोस्' },
  seeMoreNearby: { en: 'See {n} more nearby', np: '{n} थप नजिक हेर्नुहोस्' },
  nextReview: { en: 'Next: review →', np: 'अर्को: समीक्षा →' },
  couldNotGetLocation: { en: "Couldn't get your location. Move the map to the right place.", np: 'तपाईंको स्थान प्राप्त गर्न सकिएन। नक्सालाई सही ठाउँमा सार्नुहोस्।' },
  moveMapToChoose: { en: 'Move the map to choose the place', np: 'ठाउँ छान्न नक्सा सार्नुहोस्' },
  gpsRetrying: { en: 'Finding location…', np: 'स्थान खोज्दै…' },
  valleyWarning: { en: 'Tole Sathi currently covers Kathmandu Valley.', np: 'Tole Sathi हाल काठमाडौं उपत्यका कभर गर्दछ।' },
  step4ComingNext: { en: 'Step 4 coming next', np: 'चरण ४ चाँडै आउँदैछ' },
  upvoteAdded: { en: 'Thanks! Your upvote was added.', np: 'धन्यवाद! तपाईंको अपभोट थपियो।' },
  // Step 4 strings
  checkAndSend:        { en: 'Check and send', np: 'जाँच गरेर पठाउनुहोस्' },
  summaryTitle:        { en: 'Your report summary', np: 'तपाईंको रिपोर्ट सारांश' },
  edit:                { en: 'Edit', np: 'सम्पादन' },
  howNameAppear:       { en: 'How should your name appear?', np: 'तपाईंको नाम कसरी देखाउने?' },
  showMyName:          { en: 'Show my name', np: 'मेरो नाम देखाउनुहोस्' },
  showMyNameSub:       { en: 'Earns points and badges on your profile', np: 'तपाईंको प्रोफाइलमा पोइन्ट र ब्याज कमाउनुहोस्' },
  anonymousCitizen:    { en: 'Anonymous citizen', np: 'अज्ञात नागरिक' },
  anonymousCitizenSub: { en: "Hidden from the public. Moderators can still see it's you.", np: 'सार्वजनिकबाट लुकाइएको। मध्यस्थकर्ताले अझै देख्न सक्छन्।' },
  emergencyBanner:     { en: "Someone in danger right now? Call Police 100, Fire 101 or Ambulance 102 first. Tole Sathi isn't an emergency service.", np: 'कोही अहिले खतरामा छ? पहिले प्रहरी १००, दमकल १०१ वा एम्बुलेन्स १०२ लाई फोन गर्नुहोस्। Tole Sathi आपतकालीन सेवा होइन।' },
  submitDisclaimer:    { en: 'By sending, you confirm you saw this yourself. Reports are reviewed, and false reports are removed.', np: 'पठाएर तपाईं पुष्टि गर्नुहुन्छ कि यो तपाईंले आफैं देख्नुभयो। रिपोर्टहरू समीक्षा गरिन्छन् र झूटा रिपोर्टहरू हटाइन्छन्।' },
  sendReport:          { en: 'Send report', np: 'रिपोर्ट पठाउनुहोस्' },
  uploadingPhotos:     { en: 'Uploading photos…', np: 'फोटोहरू अपलोड हुँदैछन्…' },
  reportSent:          { en: 'Report sent! धन्यवाद', np: 'रिपोर्ट पठाइयो! धन्यवाद' },
  notifyWhenChanged:   { en: "We'll notify you when its status changes.", np: 'स्थिति परिवर्तन भएमा हामी तपाईंलाई सूचित गर्नेछौं।' },
  viewMyReport:        { en: 'View my report', np: 'मेरो रिपोर्ट हेर्नुहोस्' },
  backToHome:          { en: 'Back to home', np: 'गृहपृष्ठमा फर्कनुहोस्' },
  rateLimitMsg:        { en: "You've submitted too many reports. Please wait a few minutes and try again.", np: 'तपाईंले धेरै रिपोर्टहरू पठाउनुभयो। केही मिनेट प्रतीक्षा गरेर पुनः प्रयास गर्नुहोस्।' },
  submitError:         { en: 'Could not submit report. Please try again.', np: 'रिपोर्ट पठाउन सकिएन। पुनः प्रयास गर्नुहोस्।' },
  accuracyWarning:     { en: 'Location may be approximate. Check the pin is in the right place.', np: 'स्थान अनुमानित हुन सक्छ। पिन सही ठाउँमा छ कि जाँच्नुहोस्।' },
  // Municipality / ward selects in Step 3
  municipalityLabel:   { en: 'Municipality', np: 'नगरपालिका' },
  wardLabel:           { en: 'Ward', np: 'वडा' },
  municipalityPlaceholder: { en: 'Select municipality', np: 'नगरपालिका छान्नुहोस्' },
  wardPlaceholder:     { en: 'Select ward', np: 'वडा छान्नुहोस्' },
  wardFillHint:        { en: 'Filled from the map. Change it if it is wrong.', np: 'नक्साबाट भरिएको। गलत भए बदल्नुहोस्।' },
  wardNotFoundHint:    { en: 'We could not find your ward. You can choose it, or leave it empty.', np: 'हामीले तपाईंको वडा फेला पार्न सकेनौं। छान्न सक्नुहुन्छ, वा खाली छाड्न सक्नुहुन्छ।' },
}

/** Current language ('en' | 'ne'), kept in sync with localStorage + settings. */
export function useLang() {
  const { settings } = useSettings()
  const [lang, setLang] = useState(
    () => localStorage.getItem('sadak_lang') || settings?.account?.language || 'en'
  )
  useEffect(() => {
    const next = localStorage.getItem('sadak_lang') || settings?.account?.language || 'en'
    setLang(next)
  }, [settings?.account?.language])
  return lang
}

/** Translate a STRINGS key for the given language. */
export const tr = (key, lang) => {
  const entry = STRINGS[key]
  if (!entry) return key
  return lang === 'ne' ? entry.np : entry.en
}
