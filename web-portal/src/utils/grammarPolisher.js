const TYPO_MAP = {
  greaser: 'geyser',
  greeser: 'geyser',
  geyserr: 'geyser',
  hostler: 'hosteller',
  hostelers: 'hostellers',
  cantin: 'canteen',
  canten: 'canteen',
  cantean: 'canteen',
  washrom: 'washroom',
  washrooom: 'washroom',
  batroom: 'bathroom',
  bathrom: 'bathroom',
  tolet: 'toilet',
  waterr: 'water',
  watter: 'water',
  plumbng: 'plumbing',
  pluming: 'plumbing',
  electricty: 'electricity',
  electrcity: 'electricity',
  electical: 'electrical',
  tublight: 'tubelight',
  tubelightt: 'tubelight',
  swich: 'switch',
  sockt: 'socket',
  maintanance: 'maintenance',
  maintenence: 'maintenance',
  maintainance: 'maintenance',
  problm: 'problem',
  probelm: 'problem',
  issu: 'issue',
  isue: 'issue',
  diffcult: 'difficult',
  dificult: 'difficult',
  seasn: 'season',
  wintr: 'winter',
  sumer: 'summer',
  immediatly: 'immediately',
  imediately: 'immediately',
  urgnt: 'urgent',
  urjent: 'urgent',
  brokenn: 'broken',
  leeking: 'leaking',
  leacking: 'leaking',
  notworking: 'not working',
  timetabel: 'timetable',
  lectur: 'lecture',
  profesr: 'professor',
  proffesor: 'professor',
  classrom: 'classroom',
  clasroom: 'classroom',
  coridor: 'corridor',
  coridoor: 'corridor',
  furnitur: 'furniture',
  cupbord: 'cupboard',
  windo: 'window',
  windw: 'window',
  fann: 'fan',
  ac: 'AC',
  wifi: 'Wi-Fi',
  'wi fi': 'Wi-Fi',
  internet: 'internet',
  netwrk: 'network',
  projctor: 'projector',
  comuter: 'computer',
  computr: 'computer',
  hygene: 'hygiene',
  hygeine: 'hygiene',
  stail: 'stale',
  plz: 'please',
  pls: 'please',
  u: 'you',
  ur: 'your',
  r: 'are',
  bcz: 'because',
  bcoz: 'because',
  bcuz: 'because',
  nd: 'and',
  n: 'and',
  thru: 'through',
  bt: 'but',
  wid: 'with',
  wth: 'with',
  msg: 'message',
  im: 'I am',
  "i'm": 'I am',
  ive: 'I have',
  "i've": 'I have',
  dont: 'do not',
  "don't": 'do not',
  doesnt: 'does not',
  "doesn't": 'does not',
  didnt: 'did not',
  "didn't": 'did not',
  cant: 'cannot',
  "can't": 'cannot',
  isnt: 'is not',
  "isn't": 'is not',
  arent: 'are not',
  "aren't": 'are not',
  wasnt: 'was not',
  "wasn't": 'was not',
  werent: 'were not',
  "weren't": 'were not',
  havent: 'have not',
  "haven't": 'have not',
  hasnt: 'has not',
  "hasn't": 'has not',
  wont: 'will not',
  "won't": 'will not',
  alot: 'a lot',
  till: 'until',
  comming: 'coming',
  comimg: 'coming',
  workng: 'working',
  wrkng: 'working',
  fixd: 'fixed',
  repaired: 'repaired',
  studnts: 'students',
  studnt: 'student',
  facilty: 'facility',
  hostel: 'hostel',
};

const PROPER_NOUN_HINTS = ['hostel', 'block', 'wing', 'floor', 'room', 'lab', 'hall', 'canteen'];

function correctWord(token) {
  const match = token.match(/^([^a-zA-Z0-9']*)([a-zA-Z0-9']+)([^a-zA-Z0-9']*)$/);
  if (!match) return token;

  const [, prefix, core, suffix] = match;
  const lower = core.toLowerCase();

  if (lower === 'i') {
    return `${prefix}I${suffix}`;
  }

  if (Object.prototype.hasOwnProperty.call(TYPO_MAP, lower)) {
    return `${prefix}${TYPO_MAP[lower]}${suffix}`;
  }

  return token;
}

function polishSentences(rawText) {
  let text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return '';

  // Fix multi-word phrases first
  text = text.replace(/\bwi fi\b/gi, 'Wi-Fi');
  text = text.replace(/\bnot working\b/gi, 'not functioning properly');

  // Fix word-level typos and contractions
  text = text
    .split(' ')
    .map((word) => correctWord(word))
    .join(' ');

  // Clean spacing around punctuation
  text = text
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/([,.;!?])([A-Za-z])/g, '$1 $2');

  // Remove redundant leading filler if user already typed greetings
  text = text.replace(/^(sir|madam|respected sir|respected madam|hello|hi)[,:\s]+/i, '');

  // Break long run-on "and ... and ..." clauses smoothly if no sentence punctuation exists
  if (!/[.!?]/.test(text) && text.length > 75) {
    text = text.replace(/,\s+and\s+/gi, '. ');
  }

  // Ensure proper sentence capitalization
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      let clean = s.charAt(0).toUpperCase() + s.slice(1);
      // Capitalize named hostel/block tokens if preceded by a proper name (e.g., "Vaigai hostel" -> "Vaigai Hostel")
      PROPER_NOUN_HINTS.forEach((hint) => {
        const rx = new RegExp(`\\b([A-Z][a-z]+)\\s+(${hint})\\b`, 'g');
        clean = clean.replace(rx, (_, name, unit) => `${name} ${unit.charAt(0).toUpperCase() + unit.slice(1)}`);
      });
      if (!/[.!?]$/.test(clean)) clean += '.';
      return clean;
    });

  return sentences.join(' ');
}

/**
 * Deterministic zero-API grammar corrector & formal campus grievance script formatter.
 */
export function polishGrievanceScript(rawDescription = '', title = '', locationType = '') {
  const trimmed = rawDescription.trim();
  if (!trimmed) {
    return {
      formalScript: '',
      correctedBody: '',
      changesCount: 0,
    };
  }

  const correctedBody = polishSentences(trimmed);

  // Determine a clean topic phrase from title or location
  const cleanTitle = title.trim().replace(/[.!?]+$/, '');
  const topicPhrase = cleanTitle
    ? cleanTitle.charAt(0).toLowerCase() + cleanTitle.slice(1)
    : locationType
      ? `a ${locationType.toLowerCase()} maintenance concern`
      : 'a campus maintenance concern';

  const alreadyHasOpener = /^respected\s+(administration|sir|madam|principal)/i.test(correctedBody);
  const alreadyHasClosing = /(kindly|please)\s+(inspect|look into|resolve|take action)/i.test(correctedBody);

  let formalScript = correctedBody;
  if (!alreadyHasOpener) {
    formalScript = `Respected Administration, I would like to report an issue regarding ${topicPhrase}. ${formalScript}`;
  }
  if (!alreadyHasClosing) {
    formalScript = `${formalScript} Kindly inspect and resolve this at the earliest convenience.`;
  }

  // Approximate count of improvements made
  const rawTokens = trimmed.split(/\s+/);
  const correctedTokens = correctedBody.split(/\s+/);
  let changesCount = 0;
  rawTokens.forEach((tok, idx) => {
    if (correctedTokens[idx] && tok !== correctedTokens[idx]) {
      changesCount += 1;
    }
  });
  if (formalScript !== trimmed && changesCount === 0) changesCount = 1;

  return {
    formalScript,
    correctedBody,
    changesCount,
  };
}
