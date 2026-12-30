/**
 * src/i18n.js — Tole Sathi shared translation strings
 *
 * Format: flat object keyed by string ID, value is { en, ne }.
 * Usage:  import { t } from '../i18n'
 *         t('open', lang)         → 'Open' or 'खुला'
 *         t('open', 'ne')         → 'खुला'
 */

export const STRINGS = {
  // ── Status labels ──────────────────────────────────────────────────────────
  open:          { en: 'Open',        ne: 'खुला' },
  inProgress:    { en: 'In progress', ne: 'प्रक्रियामा' },
  fixed:         { en: 'Fixed',       ne: 'समाधान' },

  // ── Severity labels ────────────────────────────────────────────────────────
  sevMinor:      { en: 'Minor',     ne: 'सामान्य' },
  sevSerious:    { en: 'Serious',   ne: 'गम्भीर' },
  sevDangerous:  { en: 'Dangerous', ne: 'खतरनाक' },

  // ── Progress steps ─────────────────────────────────────────────────────────
  stepReported:  { en: 'Reported',    ne: 'रिपोर्ट गरियो' },
  stepInProgress:{ en: 'In progress', ne: 'प्रक्रियामा' },
  stepFixed:     { en: 'Fixed',       ne: 'समाधान' },
  currentBadge:  { en: 'Current',     ne: 'हालको' },
  notYet:        { en: 'Not yet',     ne: 'अझै भएको छैन' },

  // ── Section headings ───────────────────────────────────────────────────────
  progress:      { en: 'Progress', ne: 'प्रगति' },
  location:      { en: 'Location', ne: 'स्थान' },
  discussion:    { en: 'Discussion', ne: 'छलफल' },
  reportDetails: { en: 'Report details', ne: 'रिपोर्ट विवरण' },

  // ── Discussion tabs ────────────────────────────────────────────────────────
  comments:      { en: 'Comments', ne: 'टिप्पणी' },
  reviews:       { en: 'Reviews',  ne: 'समीक्षा' },

  // ── Report details fields ──────────────────────────────────────────────────
  reportNumber:  { en: 'Report number', ne: 'रिपोर्ट नम्बर' },
  reportedDate:  { en: 'Reported date', ne: 'रिपोर्ट मिति' },
  lastUpdate:    { en: 'Last update',   ne: 'अन्तिम अपडेट' },

  // ── Buttons ────────────────────────────────────────────────────────────────
  iSeeToo:       { en: 'I see this too',      ne: 'मैले पनि देखेँ' },
  youReported:   { en: 'You reported this',   ne: 'तपाईंले रिपोर्ट गर्नुभयो' },
  share:         { en: 'Share',               ne: 'साझा गर्नुस्' },
  follow:        { en: 'Follow',              ne: 'फलो गर्नुस्' },
  deleteReport:  { en: 'Delete this report',  ne: 'यो रिपोर्ट मेटाउनुस्' },
  back:          { en: 'Back',                ne: 'फर्कनुस्' },

  // ── Location actions ───────────────────────────────────────────────────────
  openGoogleMaps:{ en: 'Open in Google Maps', ne: 'गुगल म्यापमा खोल्नुस्' },
  copy:          { en: 'Copy',               ne: 'प्रतिलिपि' },
  copied:        { en: 'Copied!',            ne: 'प्रतिलिपि गरियो!' },

  // ── Comment box ────────────────────────────────────────────────────────────
  commentPlaceholder: { en: 'Add a comment',  ne: 'टिप्पणी थप्नुस्' },
  post:               { en: 'Post',           ne: 'पठाउनुस्' },

  // ── Photo labels ───────────────────────────────────────────────────────────
  before:        { en: 'Before',     ne: 'पहिले' },
  after:         { en: 'After',      ne: 'पछि' },
  beforeAfter:   { en: 'Before & After', ne: 'पहिले र पछि' },

  // ── Map popup ──────────────────────────────────────────────────────────────
  viewDetails:   { en: 'View details', ne: 'विवरण हेर्नुस्' },

  // ── Status note ────────────────────────────────────────────────────────────
  statusNote:    {
    en: 'Status changes are made by moderators. This is not an official government record.',
    ne: 'स्थिति परिवर्तन मोडेरेटरहरूद्वारा गरिन्छ। यो कुनै सरकारी आधिकारिक अभिलेख होइन।',
  },

  // ── Error / empty states ───────────────────────────────────────────────────
  loading:              { en: 'Loading…',                 ne: 'लोड हुँदैछ…' },
  retry:                { en: 'Retry',                    ne: 'फेरि प्रयास गर्नुस्' },
  notAvailable:         { en: "This report isn't available", ne: 'यो रिपोर्ट उपलब्ध छैन' },
  notAvailableDesc:     { en: 'It may have been removed or the link may be incorrect.', ne: 'यो रिपोर्ट उपलब्ध छैन। लिङ्क गलत हुन सक्छ।' },
  connectionError:      { en: 'Connection error',         ne: 'सम्पर्क त्रुटि' },
  connectionErrorDesc:  { en: 'Could not load this report. Please check your connection.', ne: 'रिपोर्ट लोड गर्न सकिएन। आफ्नो इन्टरनेट जाँच गर्नुस्।' },
  tryAgain:             { en: 'Try again',                ne: 'फेरि प्रयास गर्नुस्' },
  goToMap:              { en: 'Go to map',                ne: 'नक्सामा जानुस्' },
  goToHome:             { en: 'Go to home',               ne: 'गृहपृष्ठमा जानुस्' },
  noComments:           { en: 'No comments yet',          ne: 'अझै कुनै टिप्पणी छैन' },
  beFirstComment:       { en: 'Be the first to comment!', ne: 'पहिलो टिप्पणी गर्नुस्!' },
  noReviews:            { en: 'No reviews yet',           ne: 'अझै कुनै समीक्षा छैन' },
  beFirstReview:        { en: 'Be the first to review this repair!', ne: 'यो मर्मतको पहिलो समीक्षा गर्नुस्!' },

  // ── Toast messages ─────────────────────────────────────────────────────────
  linkCopied:        { en: 'Link copied',               ne: 'लिङ्क कपी भयो' },
  coordsCopied:      { en: 'Coordinates copied',        ne: 'निर्देशांक कपी भयो' },
  thankYou:          { en: 'Thanks for confirming!',    ne: 'पुष्टि गर्नुभएकोमा धन्यवाद!' },
  alreadyConfirmed:  { en: 'Already confirmed',         ne: 'पहिलेनै पुष्टि भएको' },
  upvoteFailed:      { en: 'Could not upvote. Try again.', ne: 'अपभोट गर्न सकिएन।' },
  reviewSelectStar:  { en: 'Please select a star rating', ne: 'कृपया स्टार छान्नुस्' },
  reviewSubmitted:   { en: 'Review submitted!',         ne: 'समीक्षा पठाइयो!' },

  // ── Delete confirmation ────────────────────────────────────────────────────
  deleteConfirmTitle:  { en: 'Delete this report?',  ne: 'रिपोर्ट मेटाउने?' },
  deleteConfirmBody:   { en: 'This will permanently delete the report and all its comments. Cannot be undone.', ne: 'यो रिपोर्ट र सबै टिप्पणी स्थायी रूपमा मेटिनेछ। पूर्ववत् हुँदैन।' },
  yesDelete:           { en: 'Yes, delete',          ne: 'हो, मेटाउनुस्' },
  cancel:              { en: 'Cancel',                ne: 'रद्द गर्नुस्' },

  // ── Top bar / navigation ──────────────────────────────────────────────────
  navHome:         { en: 'Home',           ne: 'गृहपृष्ठ' },
  navExplore:      { en: 'Explore',        ne: 'अन्वेषण' },
  navMap:          { en: 'Map',            ne: 'नक्सा' },
  navMe:           { en: 'Me',             ne: 'प्रोफाइल' },
  navLeaderboard:  { en: 'Leaderboard',    ne: 'लिडरबोर्ड' },
  reportAnIssue:   { en: 'Report an issue', ne: 'समस्या रिपोर्ट गर्नुस्' },
  myProfile:       { en: 'My Profile',     ne: 'मेरो प्रोफाइल' },
  menuOpen:        { en: 'Open menu',      ne: 'मेनु खोल्नुस्' },
  notifications:   { en: 'Notifications',  ne: 'सूचनाहरू' },
  markAllRead:     { en: 'Mark all read',  ne: 'सबै पढिएको चिन्ह लगाउनुस्' },
  noNotifications: { en: 'No notifications yet', ne: 'अहिलेसम्म कुनै सूचना छैन' },
  logIn:           { en: 'Log in',         ne: 'लगइन' },
  signUp:          { en: 'Sign up',        ne: 'दर्ता गर्नुस्' },
  logOut:          { en: 'Log out',        ne: 'लगआउट' },
  adminLink:       { en: 'Admin',          ne: 'एडमिन' },
  newNotifications:{ en: 'You have {n} new notification(s)!', ne: 'तपाईंसँग {n} नयाँ सूचना छ!' },
  // ── Misc ───────────────────────────────────────────────────────────────────
  close:         { en: 'Close',  ne: 'बन्द गर्नुस्' },
  hide:          { en: 'Hide',   ne: 'लुकाउनुस्' },
  show:          { en: 'Show',   ne: 'देखाउनुस्' },
  rateThisRepair:{ en: 'Rate this repair', ne: 'यो मर्मत मूल्याङ्कन गर्नुस्' },
  alreadyReviewed:{ en: "You've already reviewed this repair.", ne: 'तपाईंले पहिलेनै यो मर्मतको समीक्षा गर्नुभयो।' },
  loginToComment:{ en: 'to join the conversation', ne: 'छलफलमा भाग लिन' },
  loginToReview: { en: 'to leave a review', ne: 'समीक्षा छाड्न' },
  login:         { en: 'Login', ne: 'लगइन' },
  reportedBy:    { en: 'by', ne: 'द्वारा' },
  citizensConfirmed: { en: 'citizens confirmed this problem', ne: 'नागरिकले यो समस्या पुष्टि गर्नुभयो' },
  reportDeletedToast: { en: 'Report deleted!', ne: 'रिपोर्ट मेटाइयो!' },
  deleteFailed:  { en: 'Delete failed', ne: 'मेटाउन सकिएन' },
  failedCopyLink: { en: 'Could not copy link', ne: 'लिङ्क कपी गर्न सकिएन' },
  failedCopyCoords: { en: 'Could not copy coordinates', ne: 'निर्देशांक कपी गर्न सकिएन' },
  failedComment: { en: 'Failed to post comment', ne: 'टिप्पणी पठाउन सकिएन' },
  submitReview:   { en: 'Submit review',        ne: 'समीक्षा पठाउनुस्' },
  reviewQualityPlaceholder: { en: 'How was the repair quality? (optional)', ne: 'मर्मतको गुणस्तर कस्तो थियो? (वैकल्पिक)' },
  failedReview:  { en: 'Failed to submit review', ne: 'समीक्षा पठाउन सकिएन' },
  ratingLabels:  { en: ['', 'Very bad', 'Bad', 'Okay', 'Good', 'Excellent!'],
                   ne: ['', 'धेरै खराब', 'खराब', 'ठीकै', 'राम्रो', 'उत्कृष्ट!'] },
  reportPrefix:  { en: 'Report', ne: 'रिपोर्ट' },
  approx:        { en: '(approx)', ne: '(लगभग)' },
  deleteComment: { en: 'Delete this comment?', ne: 'यो टिप्पणी मेटाउने?' },
  aCitizen:      { en: 'A citizen', ne: 'एक नागरिक' },

  // ── Explore page ────────────────────────────────────────────────────────────
  exploreTitle:          { en: 'Explore',                                      ne: 'अन्वेषण' },
  exploreSubtitle:       { en: 'Ask your neighbours. Share what you see.',      ne: 'छिमेकीहरूलाई सोध्नुस्। आफूले देखेको कुरा साझा गर्नुस्।' },
  exploreSearch:         { en: 'Search by area, road or category',             ne: 'क्षेत्र, सडक वा श्रेणी खोज्नुस्' },
  exploreSearchPlaceholder: { en: 'Search',                                    ne: 'खोज्नुहोस्' },
  exploreReportBtn:      { en: 'Report an issue',                              ne: 'समस्या रिपोर्ट गर्नुस्' },
  tabLatest:             { en: 'Latest',                                       ne: 'नयाँ' },
  tabNearby:             { en: 'Nearby',                                       ne: 'नजिकैको' },
  tabPopular:            { en: 'Popular',                                      ne: 'लोकप्रिय' },
  catAll:                { en: 'All',                                          ne: 'सबै' },
  catRoads:              { en: 'Roads',                                        ne: 'सडक' },
  catStreetlights:       { en: 'Streetlights',                                 ne: 'सडकबत्ती' },
  catSafety:             { en: 'Safety',                                       ne: 'सुरक्षा' },
  catGarbage:            { en: 'Garbage',                                      ne: 'फोहोर' },
  catEnvironment:        { en: 'Environment',                                  ne: 'वातावरण' },
  loadMore:              { en: 'Load more',                                    ne: 'थप लोड गर्नुस्' },
  noReportsExplore:      { en: 'No reports found.',                            ne: 'कुनै रिपोर्ट फेला परेन।' },
  locationDenied:        { en: 'Location access denied. Enable it to see nearby reports.', ne: 'स्थान अनुमति अस्वीकार गरियो। नजिकैका रिपोर्ट हेर्न अनुमति दिनुस्।' },
  reportedThisWeek:      { en: 'Reported this week',                          ne: 'यस साताका रिपोर्ट' },
  disclaimerText:        { en: 'Reports here are not official government complaints.', ne: 'यहाँका रिपोर्टहरू सरकारी आधिकारिक उजुरी होइनन्।' },
  whatDidYouNotice:      { en: 'What did you notice today?',                  ne: 'आज तपाईंले के देख्नुभयो?' },
  upvoteCount:           { en: '{n} upvotes',                                  ne: '{n} अपभोट' },
  commentCount:          { en: '{n} comments',                                 ne: '{n} टिप्पणी' },
  commentCountOne:       { en: '1 comment',                                    ne: '{n} टिप्पणी' },

  // ── Profile page ──────────────────────────────────────────────────────────
  profileTitle:       { en: 'Profile',                  ne: 'प्रोफाइल' },
  memberSince:        { en: 'Member since',              ne: 'सदस्य भएको' },
  editProfile:        { en: 'Edit profile',              ne: 'प्रोफाइल सम्पादन' },
  settings:           { en: 'Settings',                  ne: 'सेटिङ' },
  saving:             { en: 'Saving…',                   ne: 'सेभ हुँदैछ…' },
  saveChanges:        { en: 'Save changes',              ne: 'परिवर्तन सेभ गर्नुस्' },
  profileUpdated:     { en: 'Profile updated',           ne: 'प्रोफाइल अपडेट भयो' },
  updateFailed:       { en: 'Update failed',             ne: 'अपडेट असफल भयो' },
  fullNameLabel:      { en: 'Name',                      ne: 'नाम' },
  emailLabel:         { en: 'Email',                     ne: 'इमेल' },

  myNumbers:          { en: 'My numbers',                ne: 'मेरो तथ्याङ्क' },
  totalReports:       { en: 'Total reports',             ne: 'कुल रिपोर्ट' },
  upvotesReceived:    { en: 'Upvotes received',          ne: 'प्राप्त अपभोट' },

  myReports:          { en: 'My reports',                ne: 'मेरा रिपोर्टहरू' },
  seeAllReports:      { en: 'See all {n} reports',       ne: 'सबै {n} रिपोर्ट हेर्नुस्' },
  noReportsYet:       { en: 'You haven\'t reported any issues yet.',
                        ne: 'तपाईंले अहिलेसम्म कुनै समस्या रिपोर्ट गर्नुभएको छैन।' },
  reportNow:          { en: 'Report an issue',           ne: 'समस्या रिपोर्ट गर्नुस्' },
  anonymousNote:      { en: 'Only you and admins can see this',
                        ne: 'तपाईं र एडमिनले मात्र यो देख्न सक्छन्' },

  levelTitle:         { en: 'Level',                     ne: 'स्तर' },
  points:             { en: 'points',                    ne: 'अंक' },
  pointsToNextLevel:  { en: '{n} points to reach {level}',
                        ne: '{level} पुग्न {n} अंक चाहिन्छ' },
  legendComplete:     { en: 'You\'ve reached the top level!',
                        ne: 'तपाईं सर्वोच्च स्तरमा पुग्नुभयो!' },
  leaderboardRank:    { en: 'Leaderboard rank: #{n}',    ne: 'लिडरबोर्ड स्थान: #{n}' },
  levelNewReporter:   { en: 'New Reporter',              ne: 'नयाँ रिपोर्टर' },
  levelActiveCitizen: { en: 'Active Citizen',            ne: 'सक्रिय नागरिक' },
  levelRoadWarrior:   { en: 'Road Warrior',              ne: 'सडक योद्धा' },
  levelCommunityHero: { en: 'Community Hero',            ne: 'सामुदायिक नायक' },
  levelLegend:        { en: 'Legend',                    ne: 'किंवदन्ती' },

  accountTitle:       { en: 'Account',                   ne: 'खाता' },
  myReportsLink:      { en: 'My reports',                ne: 'मेरा रिपोर्टहरू' },
  settingsPassword:   { en: 'Settings and password',     ne: 'सेटिङ र पासवर्ड' },
  logOut:             { en: 'Log out',                   ne: 'लगआउट' },

  // ── Flag / report a problem ────────────────────────────────────────────────
  flag_title:               { en: 'Report a problem with this post', ne: 'यो पोस्टमा भएको समस्या रिपोर्ट गर्नुस्' },
  flag_reason_spam:         { en: 'Spam',                            ne: 'स्प्याम' },
  flag_reason_abuse:        { en: 'Abuse or harassment',              ne: 'दुर्व्यवहार वा उत्पीडन' },
  flag_reason_personal_info:{ en: 'Personal information',             ne: 'व्यक्तिगत जानकारी' },
  flag_reason_false_info:   { en: 'False information',                ne: 'गलत जानकारी' },
  flag_reason_other:        { en: 'Other',                            ne: 'अन्य' },
  flag_details_label:       { en: 'Details (optional)',               ne: 'विवरण (वैकल्पिक)' },
  flag_details_placeholder: { en: 'Tell us more about the problem',    ne: 'समस्याबारे थप जानकारी दिनुस्' },
  flag_cancel:              { en: 'Cancel',                           ne: 'रद्द गर्नुस्' },
  flag_submit:              { en: 'Send report',                      ne: 'रिपोर्ट पठाउनुस्' },
  flag_menu_item:           { en: 'Report a problem',                ne: 'समस्या रिपोर्ट गर्नुस्' },
  flag_success:             { en: 'Thanks. A moderator will check this.', ne: 'धन्यवाद। मोडेरेटरले यो जाँच गर्नेछन्।' },
  flag_already:             { en: 'You already reported this.',       ne: 'तपाईंले पहिले नै यो रिपोर्ट गर्नुभयो।' },
  flag_not_found:           { en: 'This post is no longer available.', ne: 'यो पोस्ट अब उपलब्ध छैन।' },
  flag_error:               { en: 'Could not send. Try again.',       ne: 'पठाउन सकिएन। फेरि प्रयास गर्नुस्।' },

  // ── Explore v3 — Composer ─────────────────────────────────────────────────
  composerPlaceholder:      { en: 'What is the problem in your area?', ne: 'तपाईंको क्षेत्रमा के समस्या छ?' },
  composerPlaceholderShort: { en: 'What is the problem?',              ne: 'के समस्या छ?' },
  sortByLabel:              { en: 'Sort by',                           ne: 'क्रमबद्ध गर्नुहोस्' },
  addPhotoLabel:            { en: 'Add photo',                         ne: 'फोटो थप्नुहोस्' },
  composerPhoto:       { en: 'Photo',                                                  ne: 'फोटो' },
  composerArea:        { en: 'Area',                                                   ne: 'क्षेत्र' },
  composerPost:        { en: 'Post',                                                   ne: 'पोस्ट गर्नुस्' },
  composerHint:        { en: 'Is it a broken road, light or a garbage pile?',           ne: 'टुटेको सडक, बत्ती वा फोहोर थुप्रो हो?' },
  composerMakeReport:  { en: 'Make a report',                                          ne: 'रिपोर्ट गर्नुस्' },
  composerHintSuffix:  { en: 'so it shows on the map.',                                ne: 'ताकि नक्सामा देखियोस्।' },

  // ── Explore v3 — Type filter chips ────────────────────────────────────────
  filterAll:      { en: 'All',      ne: 'सबै' },
  filterPosts:    { en: 'Posts',    ne: 'पोस्टहरू' },
  filterReports:  { en: 'Reports',  ne: 'रिपोर्टहरू' },
  filterUnsolved: { en: 'Unsolved', ne: 'अनसुलझिएका' },
  filterSolved:   { en: 'Solved',   ne: 'समाधान भएका' },

  // ── Explore v3 — Topic chips ───────────────────────────────────────────────
  topicAll:         { en: 'All',         ne: 'सबै' },
  topicWater:       { en: 'Water',       ne: 'पानी' },
  topicGarbage:     { en: 'Garbage',     ne: 'फोहोर' },
  topicRoads:       { en: 'Roads',       ne: 'सडक' },
  topicElectricity: { en: 'Electricity', ne: 'बिजुली' },
  topicNoise:       { en: 'Noise',       ne: 'ध्वनि प्रदूषण' },
  topicSafety:      { en: 'Safety',      ne: 'सुरक्षा' },
  topicOther:       { en: 'Other',       ne: 'अन्य' },

  // ── Explore v3 — PostCard ──────────────────────────────────────────────────
  postSolved:        { en: 'Solved',                                                                              ne: 'समाधान' },
  bestSuggestion:    { en: 'Best suggestion',                                                                     ne: 'सर्वोत्तम सुझाव' },
  bestLabel:         { en: 'Best',                                                                                ne: 'उत्कृष्ट' },
  topSuggestion:     { en: 'Top suggestion',                                                                      ne: 'शीर्ष सुझाव' },
  latestSuggestion:  { en: 'Latest suggestion',                                                                   ne: 'नवीनतम सुझाव' },
  suggestionHelpful: { en: 'Helpful',                                                                             ne: 'उपयोगी' },
  suggestionCount:    { en: '{n} suggestions',                                                                    ne: '{n} सुझावहरू' },
  suggestionCountOne: { en: '{n} suggestion',                                                                     ne: '{n} सुझाव' },
  suggestButton:     { en: 'Suggest',                                                                             ne: 'सुझाव दिनुस्' },
  noSuggestionsYet:  { en: 'No suggestions yet. Be the first to help.',                                          ne: 'अहिलेसम्म कुनै सुझाव छैन। पहिलो भएर मद्दत गर्नुस्।' },
  postHiddenNotice:  { en: 'Hidden by a moderator. Only you and moderators can see it.',                         ne: 'मोडेरेटरले लुकाएका छन्। तपाईं र मोडेरेटरहरूले मात्र यो देख्न सक्छन्।' },
  exploreEmptyPosts: { en: 'Nothing here yet. Be the first to write a problem.',                                 ne: 'अहिलेसम्म केही छैन। पहिलो भएर समस्या लेख्नुस्।' },

  // ── Hidden (moderated) items ────────────────────────────────────────────────
  hidden_report_notice: { en: 'This report is hidden by a moderator. Only you and moderators can see it.',
                         ne: 'यो रिपोर्ट मोडेरेटरले लुकाएका छन्। तपाईं र मोडेरेटरहरूले मात्र यो देख्न सक्छन्।' },
  hidden_comment_label: { en: 'Hidden by a moderator', ne: 'मोडेरेटरले लुकाएको' },

  // ── Explore v3 — ExploreNew (write form) ────────────────────────────────────
  kindnessNote:           { en: 'Be kind. Do not post phone numbers, links or personal details. Anyone can flag a post for a moderator to check.', ne: 'दयालु हुनुस्। फोन नम्बर, लिङ्क वा व्यक्तिगत विवरण नलेख्नुस्। जो कोहीले पनि मोडेरेटरको लागि पोस्ट रिपोर्ट गर्न सक्छ।' },
  areaPlaceholder:        { en: 'Neighbourhood, street or landmark',      ne: 'टोल, सडक वा चिनारी ठाउँ' },
  newPost:                { en: 'New post',                               ne: 'नयाँ पोस्ट' },
  whatIsTheProblem:       { en: 'What is the problem?',                   ne: 'के समस्या छ?' },
  problemPlaceholder:     { en: 'Write it simply. For example: there is no water in our area for three days. What can we do?', ne: 'सरल भाषामा लेख्नुस्। उदाहरण: हाम्रो क्षेत्रमा तीन दिनदेखि पानी छैन। के गर्ने?' },
  everyoneCanSee:         { en: 'Everyone can see this post',              ne: 'सबैले यो पोस्ट देख्न सक्छन्' },
  topicRequired:          { en: 'Topic (required)',                        ne: 'विषय (आवश्यक)' },
  areaRequired:           { en: 'Area (required)',                         ne: 'क्षेत्र (आवश्यक)' },
  useMyLocation:          { en: 'Use my location',                        ne: 'मेरो स्थान प्रयोग गर्नुस्' },
  locationDeniedPost:     { en: 'Could not get location. Please type the area name.', ne: 'स्थान पाउन सकिएन। क्षेत्रको नाम टाइप गर्नुस्।' },
  photosOptional:         { en: 'Photos (optional, up to 3)',              ne: 'फोटो (वैकल्पिक, अधिकतम ३)' },
  addPhoto:               { en: 'Add',                                    ne: 'थप्नुस्' },
  maxThreePhotos:         { en: 'Only 3 photos allowed.',                 ne: 'अधिकतम ३ फोटो मात्र थप्न सकिन्छ।' },
  makeReportInstead:      { en: 'Is it a broken road, light or a garbage pile?', ne: 'टुटेको सडक, बत्ती वा फोहोर थुप्रो हो?' },
  makeReportLink:         { en: 'Make a report',                          ne: 'रिपोर्ट गर्नुस्' },
  makeReportSuffix:       { en: 'instead, so it shows on the map.',       ne: 'सट्टामा, ताकि नक्सामा देखियोस्।' },
  postButton:             { en: 'Post',                                   ne: 'पोस्ट गर्नुस्' },
  postedToast:            { en: 'Posted.',                                ne: 'पोस्ट भयो।' },
  discardConfirm:         { en: 'Discard this post?',                     ne: 'यो पोस्ट हटाउने?' },
  couldNotPost:           { en: 'Could not post. Please try again.',      ne: 'पोस्ट गर्न सकिएन। फेरि प्रयास गर्नुस्।' },

  // ── ExploreNew — map pin, municipality, ward ──────────────────────────────
  mapPinLabel:         { en: 'Pin location on map',                                       ne: 'नक्सामा स्थान पिन गर्नुस्' },
  dragMapHint:         { en: 'Drag the map to move the pin',                              ne: 'पिन सार्न नक्सा तान्नुहोस्' },
  mapFillHint:         { en: 'Filled from the map. Change it if it is wrong.',             ne: 'नक्साबाट भरिएको। गलत भए सच्याउनुहोस्।' },
  municipalityRequired:{ en: 'Municipality (required)',                                    ne: 'नगरपालिका (आवश्यक)' },
  municipalityPlaceholder: { en: 'Select municipality',                                   ne: 'नगरपालिका छान्नुहोस्' },
  wardRequired:        { en: 'Ward (required)',                                            ne: 'वडा (आवश्यक)' },
  wardPlaceholder:     { en: 'Select ward',                                               ne: 'वडा छान्नुहोस्' },
  wardNotFound:        { en: 'This place is not in our ward list. Choose below.',          ne: 'यो ठाउँ हाम्रो वडा सूचीमा छैन। तल छान्नुहोस्।' },
  findingLocation:     { en: 'Finding your location...',                                  ne: 'तपाईंको स्थान खोज्दै...' },

  // ── Explore v3 — PostDetail ──────────────────────────────────────────────────
  postPageTitle:          { en: 'Post',                                   ne: 'पोस्ट' },
  postNotAvailable:       { en: 'This post is not available.',            ne: 'यो पोस्ट उपलब्ध छैन।' },
  suggestionsHeading:     { en: 'Suggestions',                            ne: 'सुझावहरू' },
  mostHelpful:            { en: 'Most helpful',                           ne: 'सबैभन्दा उपयोगी' },
  newest:                 { en: 'Newest',                                 ne: 'नयाँ' },
  chosenByPoster:         { en: 'chosen by the poster',                   ne: 'पोस्टरले छानेको' },
  markAsSolved:           { en: 'Mark as solved',                         ne: 'समाधान भयो भनी चिन्ह लगाउनुस्' },
  markAsNotSolved:        { en: 'Mark as not solved',                     ne: 'अनसुलझिएको भनी चिन्ह लगाउनुस्' },
  onlyYouNote:            { en: 'Only you see this button, because this is your post.', ne: 'यो बटन केवल तपाईंले देख्नुहुन्छ, किनभने यो तपाईंको पोस्ट हो।' },
  markAsBest:             { en: 'Mark as best',                           ne: 'सर्वोत्तम भनी चिन्ह लगाउनुस्' },
  removeBest:             { en: 'Remove best',                            ne: 'सर्वोत्तम हटाउनुस्' },
  deletePost:             { en: 'Delete post',                            ne: 'पोस्ट मेटाउनुस्' },
  deleteSuggestion:       { en: 'Delete',                                 ne: 'मेटाउनुस्' },
  deletePostConfirm:      { en: 'Delete this post?',                      ne: 'यो पोस्ट मेटाउने?' },
  deleteSuggestionConfirm:{ en: 'Delete this suggestion?',               ne: 'यो सुझाव मेटाउने?' },
  postDeleted:            { en: 'Post deleted.',                          ne: 'पोस्ट मेटाइयो।' },
  suggestionDeleted:      { en: 'Suggestion deleted.',                    ne: 'सुझाव मेटाइयो।' },
  writeSuggestion:        { en: 'Write a suggestion…',                   ne: 'सुझाव लेख्नुस्…' },
  logInToSuggest:         { en: 'Log in to write a suggestion',           ne: 'सुझाव लेख्न लगइन गर्नुस्' },
  couldNotSend:           { en: 'Could not send. Please try again.',      ne: 'पठाउन सकिएन। फेरि प्रयास गर्नुस्।' },
  postGone:               { en: 'This post is no longer available.',      ne: 'यो पोस्ट अब उपलब्ध छैन।' },
  replyButton:            { en: 'Reply',                                  ne: 'जवाफ दिनुहोस्' },
  replyingTo:             { en: 'Replying to {name}',                     ne: '{name} लाई जवाफ' },
  writeReply:             { en: 'Write a reply',                          ne: 'जवाफ लेख्नुहोस्' },
  cancelReply:            { en: 'Cancel',                                 ne: 'रद्द गर्नुहोस्' },
  showMoreReplies:        { en: 'Show {n} more replies',                  ne: 'थप {n} जवाफ हेर्नुहोस्' },
  showOneMoreReply:       { en: 'Show 1 more reply',                       ne: '१ थप जवाफ देखाउनुहोस्' },
  deleteReply:            { en: 'Delete reply',                           ne: 'जवाफ मेटाउनुहोस्' },
  notifReplied:           { en: '{name} replied to your suggestion',      ne: '{name} ले तपाईंको सुझावमा जवाफ दियो' },
  notifSuggested:         { en: '{name} suggested a fix on your post',    ne: '{name} ले तपाईंको पोस्टमा सुझाव दियो' },
  notifAvatarRemoved:     { en: 'Your profile photo was removed by a moderator.', ne: 'तपाईंको प्रोफाइल फोटो मोडरेटरले हटाएको छ।' },

  // ── Ward filter (Explore) ─────────────────────────────────────────────────
  chooseWard:              { en: 'Choose your ward',                      ne: 'आफ्नो वडा छान्नुहोस्' },
  findWardByLocation:      { en: 'Find my ward from my location',         ne: 'मेरो स्थानबाट वडा खोज्नुहोस्' },
  findingWard:             { en: 'Finding your ward…',                    ne: 'वडा खोज्दैछ…' },
  wardSheet:               { en: 'Ward filter',                           ne: 'वडा फिल्टर' },
  selectMunicipality:      { en: 'Select municipality',                   ne: 'नगरपालिका छान्नुहोस्' },
  allWards:                { en: 'All wards',                             ne: 'सबै वडा' },
  selectWard:              { en: 'Select ward',                           ne: 'वडा छान्नुहोस्' },
  showProblems:            { en: 'Show problems',                         ne: 'समस्याहरू देखाउनुहोस्' },
  wardNotInList:           { en: 'Your location is outside our ward list. Choose manually below.', ne: 'तपाईंको स्थान हाम्रो वडा सूचीमा छैन। तल म्यानुअल रूपमा छान्नुहोस्।' },
  wardLocationFailed:      { en: 'Could not get your location. Please choose manually.', ne: 'तपाईंको स्थान पाउन सकिएन। कृपया म्यानुअल रूपमा छान्नुहोस्।' },
  noPostsInWard:           { en: 'No posts in this ward yet.',            ne: 'यस वडामा अहिलेसम्म कुनै पोस्ट छैन।' },
  wardFilterPostsOnly:     { en: 'Ward filter shows posts only. Reports do not have wards yet.', ne: 'वडा फिल्टरले पोस्टहरू मात्र देखाउँछ। रिपोर्टहरूमा अहिलेसम्म वडा छैन।' },

  // ── Brand tagline ──────────────────────────────────────────────────────────
  taglineBrand:           { en: 'Our tole, our voice',                   ne: 'हाम्रो टोल, हाम्रो आवाज' },

  // ── Public profile page ────────────────────────────────────────────────────
  publicProfileTitle:     { en: 'Profile',                               ne: 'प्रोफाइल' },
  publicProfileJoined:    { en: 'Joined {date}',                         ne: '{date} मा सामेल भएको' },
  publicProfileReportsPosted: { en: 'Reports posted',                   ne: 'पोस्ट गरिएका रिपोर्ट' },
  publicProfileReportsFixed:  { en: 'Reports fixed',                    ne: 'समाधान भएका रिपोर्ट' },
  publicProfileHelpfulVotes:  { en: 'Helpful votes',                    ne: 'उपयोगी भोट' },
  publicProfileTabReports:    { en: 'Reports',                          ne: 'रिपोर्टहरू' },
  publicProfileTabPosts:      { en: 'Posts',                            ne: 'पोस्टहरू' },
  publicProfileTabSuggestions:{ en: 'Suggestions',                      ne: 'सुझावहरू' },
  publicProfilePrivateTitle:  { en: 'This profile is private',          ne: 'यो प्रोफाइल निजी छ' },
  publicProfilePrivateDesc:   { en: 'This person has chosen not to show their profile. You can still read their public posts in Explore.', ne: 'यो व्यक्तिले आफ्नो प्रोफाइल नदेखाउने छनौट गर्नुभएको छ। तपाईं अझै पनि एक्सप्लोरमा उनीहरूका सार्वजनिक पोस्टहरू पढ्न सक्नुहुन्छ।' },
  publicProfileNotFound:      { en: 'Profile not found',                ne: 'प्रोफाइल फेला परेन' },
  publicProfileError:         { en: 'Could not load this profile',       ne: 'यो प्रोफाइल लोड गर्न सकिएन' },
  publicProfileBackExplore:   { en: 'Back to Explore',                  ne: 'एक्सप्लोरमा फर्कनुहोस्' },
  publicProfileLoadMore:      { en: 'Load more',                        ne: 'थप हेर्नुहोस्' },
  publicProfileNoReports:     { en: 'No reports yet.',                  ne: 'अहिलेसम्म कुनै रिपोर्ट छैन।' },
  publicProfileNoPosts:       { en: 'No posts yet.',                    ne: 'अहिलेसम्म कुनै पोस्ट छैन।' },
  publicProfileNoSuggestions: { en: 'No suggestions yet.',              ne: 'अहिलेसम्म कुनै सुझाव छैन।' },
  publicProfileAnonNote:      { en: 'Only public reports are shown. Anonymous reports never appear here.', ne: 'केवल सार्वजनिक रिपोर्टहरू देखाइन्छन्। गुमनाम रिपोर्टहरू यहाँ कहिल्यै देखिँदैन।' },
  publicProfileWakingUp:      { en: 'Waking up the server, please wait…', ne: 'सर्भर सुरु हुँदैछ, कृपया प्रतीक्षा गर्नुहोस्…' },
  publicProfileSeeAsOthers:   { en: 'See how others see you',           ne: 'अरूले तपाईंलाई कसरी देख्छन्' },
  publicProfileSolvedLabel:   { en: 'Solved',                           ne: 'समाधान' },
  publicProfileOnPost:        { en: 'On: {text}',                       ne: 'पोस्टमा: {text}' },
  publicProfileHelpful:       { en: 'Helpful · {n}',                    ne: 'उपयोगी · {n}' },

  // ── Explore FB-style card actions ─────────────────────────────────────────
  seeMore:            { en: 'See more',          ne: 'थप हेर्नुहोस्' },
  sharePost:          { en: 'Share',             ne: 'साझा गर्नुस्' },
  helpfulButton:      { en: 'Helpful',           ne: 'उपयोगी' },
  commentButton:      { en: 'Comment',           ne: 'टिप्पणी' },
  helpfulCount:       { en: '{n} helpful',       ne: '{n} उपयोगी' },
  helpfulCountOne:    { en: '{n} helpful',       ne: '{n} उपयोगी' },

  // ── CommentsSheet ──────────────────────────────────────────────────────────
  commentsHeading:         { en: 'Comments',                             ne: 'टिप्पणीहरू' },
  noCommentsYetSheet:      { en: 'No comments yet. Be the first!',       ne: 'अहिलेसम्म कुनै टिप्पणी छैन। पहिलो हुनुस्!' },
  writeComment:            { en: 'Write a comment…',                    ne: 'टिप्पणी लेख्नुस्…' },
  logInToComment:          { en: 'Log in to write a comment',            ne: 'टिप्पणी लेख्न लगइन गर्नुस्' },
  deleteCommentConfirm:    { en: 'Delete this comment?',                 ne: 'यो टिप्पणी मेटाउने?' },
  commentDeleted:          { en: 'Comment deleted.',                     ne: 'टिप्पणी मेटाइयो।' },
  deleteCommentButton:     { en: 'Delete',                               ne: 'मेटाउनुस्' },
  reportGone:              { en: 'This report is no longer available.',  ne: 'यो रिपोर्ट अब उपलब्ध छैन।' },

}

/**
 * Translate a key into the requested language.
 * Falls back to English if the key or the language is missing.
 * @param {string} key
 * @param {string} lang  'en' | 'ne'
 * @returns {string}
 */
export function t(key, lang = 'en') {
  const entry = STRINGS[key]
  if (!entry) return key
  return entry[lang] ?? entry.en ?? key
}
