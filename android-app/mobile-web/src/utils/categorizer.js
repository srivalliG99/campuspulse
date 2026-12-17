export const CATEGORIES = [
  'Plumbing',
  'Electrical',
  'Canteen',
  'Carpentry',
  'IT & Network',
  'Academic & Faculty',
  'General Maintenance',
];

export const WORKER_DEPARTMENTS = [
  'Plumbing',
  'Electrical',
  'Canteen',
  'Carpentry',
  'IT & Network',
  'General Maintenance',
];

// Ordered from highest equipment/domain specificity to lowest
const SPECIFIC_CATEGORY_RULES = [
  {
    category: 'Electrical',
    keywords: [
      'air conditioner',
      'a/c',
      'ac',
      'geyser',
      'heater',
      'fan',
      'tube light',
      'tubelight',
      'light',
      'bulb',
      'switch',
      'socket',
      'wiring',
      'wire',
      'power',
      'current',
      'voltage',
      'short circuit',
      'projector',
      'inverter',
      'ups',
      'fridge',
      'refrigerator',
      'cooler',
      'lift',
      'elevator',
      'exhaust',
      'outage',
      'blackout',
      'fuse',
      'mcb',
      'generator',
    ],
  },
  {
    category: 'IT & Network',
    keywords: [
      'wi-fi',
      'wifi',
      'internet',
      'network',
      'router',
      'lan',
      'ethernet',
      'computer',
      'pc',
      'laptop',
      'system',
      'monitor',
      'keyboard',
      'mouse',
      'printer',
      'scanner',
      'software',
      'server',
      'portal',
      'smartboard',
      'mic',
      'speaker',
    ],
  },
  {
    category: 'Plumbing',
    keywords: [
      'water purifier',
      'drinking water',
      'water supply',
      'overhead tank',
      'ro water',
      'tap',
      'pipe',
      'plumbing',
      'plumber',
      'drainage',
      'drain',
      'washroom',
      'toilet',
      'restroom',
      'bathroom',
      'sink',
      'basin',
      'flush',
      'commode',
      'sewage',
      'faucet',
      'shower',
      'clog',
      'overflow',
    ],
  },
  {
    category: 'Carpentry',
    keywords: [
      'glass pane',
      'bench',
      'desk',
      'chair',
      'table',
      'door',
      'window',
      'lock',
      'latch',
      'hinge',
      'cupboard',
      'wardrobe',
      'cot',
      'bed',
      'shelf',
      'wood',
      'wooden',
      'furniture',
      'carpenter',
      'almirah',
      'drawer',
    ],
  },
  {
    category: 'Canteen',
    keywords: [
      'food',
      'canteen',
      'mess',
      'hygiene',
      'lunch',
      'breakfast',
      'dinner',
      'snacks',
      'stale',
      'spoiled',
      'insect',
      'utensil',
      'plates',
      'catering',
      'meal',
      'kitchen',
      'dining',
    ],
  },
  {
    category: 'Academic & Faculty',
    keywords: [
      'faculty',
      'professor',
      'lecturer',
      'staff',
      'teacher',
      'hod',
      'class',
      'timetable',
      'exam',
      'marks',
      'grade',
      'attendance',
      'harassment',
      'misbehavior',
      'syllabus',
      'assignment',
      'library',
      'scholarship',
    ],
  },
];

// Generic symptom words only checked if NO specific appliance/fixture/IT/domain rule matched
const GENERIC_PLUMBING_SYMPTOMS = ['water', 'leaking', 'leakage', 'leak'];

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findMatchedKeywords(text, keywords) {
  if (!text || !text.trim()) return [];
  const matches = [];
  for (const kw of keywords) {
    const pattern = escapeRegex(kw);
    const regex = new RegExp(`(?:^|[^a-zA-Z0-9])${pattern}(?=[^a-zA-Z0-9]|$)`, 'i');
    if (regex.test(text)) {
      matches.push(kw);
    }
  }
  return matches;
}

function evaluateRules(text, rules) {
  let best = null;
  for (const rule of rules) {
    const matches = findMatchedKeywords(text, rule.keywords);
    if (matches.length > 0) {
      // Weight multi-word equipment phrases higher than single words
      const score = matches.reduce((sum, kw) => sum + (kw.includes(' ') ? 2 : 1), 0);
      if (!best || score > best.score) {
        best = { category: rule.category, matches, score };
      }
    }
  }
  return best;
}

/**
 * Built-in zero-cost keyword smart categorizer.
 * Checks Title first with specific appliance/fixture priority before generic symptom words.
 */
export function categorizeGrievance(title = '', description = '', locationType = '') {
  const cleanTitle = title.trim();
  const cleanDesc = description.trim();

  if (!cleanTitle && !cleanDesc) {
    return {
      category: locationType === 'Canteen' ? 'Canteen' : 'General Maintenance',
      matchedKeywords: [],
      matchedSource: null,
      confidence: 'default',
    };
  }

  // Pass 1: Specific appliance/equipment/domain rules in Title
  const titleSpecific = evaluateRules(cleanTitle, SPECIFIC_CATEGORY_RULES);
  if (titleSpecific) {
    return {
      category: titleSpecific.category,
      matchedKeywords: titleSpecific.matches.slice(0, 4),
      matchedSource: 'Title',
      confidence: 'high',
    };
  }

  // Pass 2: Specific appliance/equipment/domain rules in Description
  const descSpecific = evaluateRules(cleanDesc, SPECIFIC_CATEGORY_RULES);
  if (descSpecific) {
    return {
      category: descSpecific.category,
      matchedKeywords: descSpecific.matches.slice(0, 4),
      matchedSource: 'Description',
      confidence: descSpecific.score >= 2 ? 'high' : 'medium',
    };
  }

  // Pass 3: Generic symptom words (water / leak / leaking) only if no Electrical/IT/etc. matched
  const titleGeneric = findMatchedKeywords(cleanTitle, GENERIC_PLUMBING_SYMPTOMS);
  if (titleGeneric.length > 0) {
    return {
      category: 'Plumbing',
      matchedKeywords: titleGeneric.slice(0, 4),
      matchedSource: 'Title',
      confidence: 'medium',
    };
  }

  const descGeneric = findMatchedKeywords(cleanDesc, GENERIC_PLUMBING_SYMPTOMS);
  if (descGeneric.length > 0) {
    return {
      category: 'Plumbing',
      matchedKeywords: descGeneric.slice(0, 4),
      matchedSource: 'Description',
      confidence: 'medium',
    };
  }

  // Pass 4: Location fallback or General Maintenance
  return {
    category: locationType === 'Canteen' ? 'Canteen' : 'General Maintenance',
    matchedKeywords: [],
    matchedSource: null,
    confidence: 'default',
  };
}
