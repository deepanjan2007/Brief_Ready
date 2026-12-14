export type FindingState = 'confirmed' | 'unclear' | 'missing';
export type Priority = 'High' | 'Medium' | 'Low';

export interface DetectionResult {
  state: FindingState;
  spans: [number, number][];
  quote: string;
  note: string;
  conflict?: [string, string];
}

export interface CheckpointDef {
  id: string;
  pri: Priority;
  name: string;
  desc: string;
  ex: string;
  det: (text: string) => DetectionResult;
}

export interface FindingResult extends DetectionResult {
  id: string;
  pri: Priority;
  i: number;
  name: string;
}

export interface HighlightSpan {
  s: number;
  e: number;
  state: FindingState;
  id: string;
}

export interface AnalysisResult {
  res: FindingResult[];
  counts: Record<FindingState, number>;
  score: number;
  spans: HighlightSpan[];
  conflicts: FindingResult[];
}

export interface DraftTranslation {
  brief: string;
  req: string;
  score: string;
  conf: string;
  unc: string;
  mis: string;
  con: string;
  intro: string;
  outro: string;
  which: string;
  none: string;
  names: string[];
  qs: string[];
}

const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DATE_RE = new RegExp(
  `\\b(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+\\d{4})?|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s+\\d{4})?|\\d{1,2}[\\/-]\\d{1,2}[\\/-]\\d{2,4}|(?:in|within|by|after)\\s+\\d+\\s+(?:days?|weeks?|months?)|\\d+[\\s-]*(?:days?|weeks?|months?))\\b`,
  'gi'
);
const VAGDATE_RE =
  /\b(asap|urgent(?:ly)?|soon|quickly|immediately|as soon as possible|right away|next week|this week|this month|jaldi|before diwali|before (?:the )?(?:festival|holidays?))\b/gi;
const MONEY_RE =
  /(?:[$₹€£]|\b(?:rs\.?|inr|usd|eur|gbp))\s?\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s?(?:k|lakhs?|crore)\b)?|\b\d(?:[\d,]*\d)?(?:\.\d+)?\s?(?:k|lakhs?|rupees|dollars|usd|inr|bucks)\b/gi;
export const VAGUE_RE =
  /\b(modern|sleek|clean|simple|minimal(?:ist)?|nice|cool|attractive|premium|professional|beautiful|stylish|elegant|fresh|catchy|user[- ]friendly|fun)\b/gi;

const NUMW: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
};

const toSpan = (m: RegExpMatchArray): [number, number] => [m.index ?? 0, (m.index ?? 0) + m[0].length];
export const findMatches = (re: RegExp, t: string): RegExpMatchArray[] => [...t.matchAll(re)];

function uniq<T>(arr: T[], keyFn: (x: T) => string): T[] {
  const seen = new Set<string>();
  return arr.filter((x) => {
    const k = keyFn(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function makeRes(
  state: FindingState,
  ms: RegExpMatchArray[],
  note: string,
  extra?: Partial<DetectionResult>
): DetectionResult {
  return {
    state,
    spans: ms.slice(0, 4).map(toSpan),
    quote: ms[0] ? ms[0][0] : '',
    note,
    ...extra,
  };
}

const confirmed = (ms: RegExpMatchArray[], note?: string): DetectionResult =>
  makeRes('confirmed', ms, note || `Found “${ms[0][0]}”.`);
const unclear = (ms: RegExpMatchArray[], note: string): DetectionResult =>
  makeRes('unclear', ms, note);
const missing = (): DetectionResult => ({
  state: 'missing',
  spans: [],
  quote: '',
  note: 'Not mentioned.',
});

function detectConflict(
  ms: RegExpMatchArray[],
  label: string,
  norm: (s: string) => string | number
): DetectionResult | null {
  const map = new Map<string | number, RegExpMatchArray>();
  ms.forEach((x) => {
    const k = norm(x[0]);
    if (!map.has(k)) map.set(k, x);
  });
  if (map.size < 2) return null;
  const v = [...map.values()];
  return makeRes(
    'unclear',
    v,
    `Conflicting ${label}: “${v[0][0]}” vs “${v[1][0]}”. Ask which one is correct.`,
    { conflict: [v[0][0], v[1][0]] }
  );
}

function parseMoney(s: string): number {
  let n = parseFloat(s.replace(/[^\d.]/g, '')) || 0;
  if (/lakh/i.test(s)) n *= 1e5;
  else if (/crore/i.test(s)) n *= 1e7;
  else if (/k$/i.test(s.trim())) n *= 1e3;
  return n;
}

function mergeSpans(spans: [number, number][], text: string): [number, number][] {
  return spans.reduce<[number, number][]>((out, cur) => {
    const last = out[out.length - 1];
    if (last && cur[0] - last[1] <= 6 && /^\s*(and|&|,|or)?\s*$/i.test(text.slice(last[1], cur[0]))) {
      last[1] = cur[1];
    } else {
      out.push([cur[0], cur[1]]);
    }
    return out;
  }, []);
}

export const CHECKPOINTS: CheckpointDef[] = [
  {
    id: 'deliverable',
    pri: 'High',
    name: 'Deliverable',
    desc: 'Confirms whether you are building a website, mobile app, store, or branding.',
    ex: 'e-commerce store, 5-page website, mobile app',
    det(t) {
      const a = findMatches(
        /\b(e-?commerce|online (?:store|shop)|web ?site|web app|mobile app|android app|ios app|landing page|portfolio|blog|dashboard|logo design|branding|store|shop)\b/gi,
        t
      );
      if (a.length) return confirmed(a);
      const w = findMatches(/\b(app|software|platform|system|tool|project|something)\b/gi, t);
      if (w.length)
        return unclear(
          w,
          `“${w[0][0]}” is too general. Is it a website, Android app, iOS app or something else?`
        );
      return missing();
    },
  },
  {
    id: 'pages',
    pri: 'High',
    name: 'Pages or screens',
    desc: 'Captures exact page counts or named screens and flags conflicting numbers.',
    ex: '5 pages (Home, About, Services, Gallery, Contact)',
    det(t) {
      const a = findMatches(
        /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)[\s-]*(?:pages?|screens?)\b/gi,
        t
      );
      const c = detectConflict(a, 'page counts', (s) => {
        const w = s.toLowerCase().match(/^\w+/)?.[0] || '';
        return NUMW[w] ?? w;
      });
      if (c) return c;
      if (a.length) return confirmed(a);
      const n = uniq(
        findMatches(
          /\b(home|about(?: us)?|contact(?: us)?|services?|gallery|pricing|faq|checkout|menu|team)\b/gi,
          t
        ),
        (m) => m[0].toLowerCase()
      );
      if (n.length >= 3) return confirmed(n, `Named pages: ${n.map((m) => m[0]).join(', ')}.`);
      const w = findMatches(/\b(pages?|screens?|multi-?page|single[- ]page)\b/gi, t);
      if (w.length) return unclear(w, `“${w[0][0]}” does not say how many or which ones.`);
      return missing();
    },
  },
  {
    id: 'features',
    pri: 'Medium',
    name: 'Key features',
    desc: 'Extracts requested features while ignoring negated phrases like “does not need login”.',
    ex: 'online ordering, contact form, appointment booking',
    det(t) {
      const raw = findMatches(
        /\b(online ordering|ordering|payments?|checkout|cart|log-?in|sign-?up|user accounts?|appointment booking|bookings?|reservations?|contact form|gallery|live chat|chat|search|dashboard|notifications?|admin panel|newsletter|maps?|reviews?|subscriptions?|multi-?language|tracking|reminders?)\b/gi,
        t
      );
      const a = raw.filter(
        (m) =>
          !/(?:\bno\b|not need|n[’']t need|\bwithout\b|\bnever\b|not want|n[’']t want)[^.;!?]*$/i.test(
            t.slice(Math.max(0, (m.index ?? 0) - 45), m.index ?? 0)
          )
      );
      const u = uniq(a, (m) => m[0].toLowerCase());
      if (u.length) return confirmed(u, `Features named: ${u.map((m) => m[0]).join(', ')}.`);
      const w = findMatches(/\b(features?|functionality|everything|all the usual|bells and whistles)\b/gi, t);
      if (w.length) return unclear(w, `“${w[0][0]}” is vague. List the must-have features.`);
      return missing();
    },
  },
  {
    id: 'content',
    pri: 'High',
    name: 'Content & responsibilities',
    desc: 'Identifies who supplies text, photos, logo, hosting details, and domain access.',
    ex: 'Text, photos, hosting details and domain access provided by us',
    det(t) {
      const r = findMatches(
        /\b(?:we|i|client|our team)(?:[’']ll| will| can| shall| are going to)?\s+(?:provide|send|supply|share|give|handle|write|prepare)\b[^.!?\n]{0,60}\b(?:text|copy|content|photos?|images?|pictures?|logo|domain|hosting|videos?)\b[^.!?\n]*/gi,
        t
      ).concat(
        findMatches(
          /\b(?:text|copy|content|photos?|images?|logo|domain|hosting)\b[^.!?\n]{0,50}\b(?:provided|supplied|ready|handled)\b[^.!?\n]*/gi,
          t
        )
      );
      if (r.length) {
        const m = r[0];
        if (/\b(later|soon|tbd|sometime|eventually)\b/i.test(m[0])) {
          return unclear([m], `“${m[0]}” has no handover date.`);
        }
        return confirmed([m]);
      }
      const w = findMatches(/\b(photos?|images?|content|copy|text|logo|videos?)\b/gi, t);
      if (w.length) return unclear(w, `“${w[0][0]}” is mentioned but not who supplies it, or when.`);
      return missing();
    },
  },
  {
    id: 'deadline',
    pri: 'High',
    name: 'Exact deadline',
    desc: 'Separates real calendar dates from vague urgency (“ASAP”, “soon”) and detects date conflicts.',
    ex: 'Deadline is 20 December',
    det(t) {
      const d = findMatches(DATE_RE, t);
      const c = detectConflict(d, 'dates', (s) =>
        s
          .toLowerCase()
          .replace(/^(?:in|within|by|after)\s+/, '')
          .replace(/(\d)(?:st|nd|rd|th)/, '$1')
          .replace(/\s+of\s+/, ' ')
      );
      if (c) return c;
      if (d.length) return confirmed(d);
      const v = findMatches(VAGDATE_RE, t);
      if (v.length) return unclear(v, `“${v[0][0]}” is not a date. Ask for an exact delivery date.`);
      return missing();
    },
  },
  {
    id: 'budget',
    pri: 'Medium',
    name: 'Budget range',
    desc: 'Captures explicit figures, warns when left “flexible”, and flags conflicting budgets.',
    ex: '$800, $2,400, INR 45,000',
    det(t) {
      const m = findMatches(MONEY_RE, t);
      const c = detectConflict(m, 'budgets', (s) => parseMoney(s));
      if (c) return c;
      if (m.length) return confirmed(m);
      const w = findMatches(
        /\b(budget|cheap|affordable|flexible|low[- ]cost|reasonable|negotiable|not too high|sasta|economical)\b/gi,
        t
      );
      if (w.length) return unclear(w, `“${w[0][0]}” is not a number. Ask for a budget range and currency.`);
      return missing();
    },
  },
  {
    id: 'platform',
    pri: 'Medium',
    name: 'Platform & hosting',
    desc: 'Identifies required platforms (WordPress, Shopify, React) and flags conflicting stacks.',
    ex: 'delivered on WordPress, Shopify',
    det(t) {
      const cms = findMatches(
        /\b(wordpress|shopify|wix|squarespace|webflow|woocommerce|magento|drupal)\b/gi,
        t
      );
      const c = detectConflict(cms, 'platforms', (s) => s.toLowerCase());
      if (c) return c;
      const all = cms.concat(
        findMatches(
          /\b(react native|react|next\.?js|vue|angular|flutter|php|laravel|django|node(?:\.js)?|html|android|ios|swift|kotlin)\b/gi,
          t
        )
      );
      if (all.length) return confirmed(uniq(all, (m) => m[0].toLowerCase()));
      const h = findMatches(/\b(hosting|host|domain|server|aws|vercel|netlify|cloud)\b/gi, t);
      if (h.length) return unclear(h, `“${h[0][0]}” is mentioned, but the platform or stack is not.`);
      return missing();
    },
  },
  {
    id: 'audience',
    pri: 'Low',
    name: 'Target audience',
    desc: 'Checks whether end users are named so UX and copy decisions have a clear anchor.',
    ex: 'for our students, for dental clinic patients',
    det(t) {
      const a = findMatches(
        /\b(students?|customers?|clients?|patients?|users?|parents|teachers|kids|children|members|visitors|farmers|doctors|employees|shoppers|travell?ers|tourists|buyers|readers|learners|seniors|professionals)\b/gi,
        t
      );
      if (a.length) return confirmed(a.slice(0, 1), `Audience named: “${a[0][0]}”.`);
      const w = findMatches(/\b(everyone|anyone|people|public|general audience|all ages)\b/gi, t);
      if (w.length) return unclear(w, `“${w[0][0]}” is too broad. Who is the main user?`);
      return missing();
    },
  },
  {
    id: 'done',
    pri: 'High',
    name: 'Definition of done',
    desc: 'Verifies revision limits, sign-off authority, and acceptance criteria.',
    ex: 'Two rounds of revisions included',
    det(t) {
      const d = findMatches(
        /\b(?:\d+|one|two|three|four|five)\s+(?:rounds?\s+of\s+)?(?:revisions?|iterations?|edits?)\b|\brevisions?\b[^.!?\n]{0,25}\b(?:included|limit|max(?:imum)?|capped)\b|\b(?:sign[- ]?off|final approval|acceptance criteria|approved by|final say)\b/gi,
        t
      );
      if (d.length) return confirmed(d);
      const w = findMatches(
        /\b(until (?:i|we) (?:am|are) happy|until satisfied|unlimited|as many (?:changes|revisions)|tweaks|changes later|satisfied|minor changes|revisions?)\b/gi,
        t
      );
      if (w.length) return unclear(w, `“${w[0][0]}” has no limit or sign-off owner.`);
      return missing();
    },
  },
  {
    id: 'brand',
    pri: 'Low',
    name: 'Brand references',
    desc: 'Finds existing logos, hex colours, fonts, or reference sites.',
    ex: 'brand colours and logo ready',
    det(t) {
      const b = findMatches(
        /\b(?:logo|brand(?:ing)? (?:colou?rs?|guide|book|guidelines)|colou?rs? palette|hex|fonts?|typeface|reference sites?)\b|#[0-9a-f]{6}\b|(?:https?:\/\/|www\.)\S+|\b(?:similar to|inspired by|like)\s+(?:amazon|airbnb|apple|zomato|swiggy|uber|netflix|stripe|\w+\.(?:com|in|io|co))\b/gi,
        t
      );
      if (b.length) return confirmed(b);
      const v = mergeSpans(findMatches(VAGUE_RE, t).map(toSpan), t);
      if (v.length) {
        const q = v.map((s) => `“${t.slice(s[0], s[1])}”`);
        return {
          state: 'unclear',
          spans: v,
          quote: t.slice(v[0][0], v[0][1]),
          note: `${q.join(' & ')} ${v.length > 1 ? 'are' : 'is'} subjective. Ask for 2–3 reference sites.`,
        };
      }
      return missing();
    },
  },
];

export function analyzeRequest(t: string): AnalysisResult {
  const res: FindingResult[] = CHECKPOINTS.map((c, i) => ({
    id: c.id,
    pri: c.pri,
    i,
    name: c.name,
    ...c.det(t),
  }));
  const counts: Record<FindingState, number> = { confirmed: 0, unclear: 0, missing: 0 };
  res.forEach((r) => {
    counts[r.state]++;
  });
  const score = Math.round(((counts.confirmed + counts.unclear * 0.5) / CHECKPOINTS.length) * 100);
  let spans: HighlightSpan[] = [];
  res.forEach((r) =>
    r.spans.forEach((s) => spans.push({ s: s[0], e: s[1], state: r.state, id: r.id }))
  );
  spans.sort((a, b) => a.s - b.s || b.e - a.e);
  let last = 0;
  spans = spans.filter((x) => {
    if (x.s >= last) {
      last = x.e;
      return true;
    }
    return false;
  });
  return { res, counts, score, spans, conflicts: res.filter((r) => Boolean(r.conflict)) };
}

export const TRANSLATIONS: Record<string, DraftTranslation> = {
  en: {
    brief: 'Project brief',
    req: 'Client request',
    score: 'Completeness',
    conf: 'Confirmed',
    unc: 'Unclear',
    mis: 'Missing',
    con: 'Contradictions',
    intro: 'Hi! Before we start, could you please confirm the following:',
    outro: 'Thank you!',
    which: 'Which is correct: {a} or {b}?',
    none: 'None',
    names: [
      'Deliverable',
      'Pages or screens',
      'Key features',
      'Content & responsibilities',
      'Exact deadline',
      'Budget range',
      'Platform & hosting',
      'Target audience',
      'Definition of done',
      'Brand references',
    ],
    qs: [
      'What exactly should we build: a website, mobile app, online store or branding?',
      'How many pages or screens do you need, and which ones?',
      'Which features must be in the first version?',
      'Who will provide the text, photos, logo, hosting and domain, and by when?',
      'What is the exact delivery date?',
      'What is your budget range and currency?',
      'Which platform and hosting do you want (WordPress, Shopify, React, Android, iOS…)?',
      'Who are the main users of this project?',
      'How many rounds of revisions are included, and who gives the final sign-off?',
      'Can you share your logo, brand colours and two or three reference sites you like?',
    ],
  },
  hi: {
    brief: 'प्रोजेक्ट ब्रीफ',
    req: 'क्लाइंट का अनुरोध',
    score: 'पूर्णता',
    conf: 'पुष्ट',
    unc: 'अस्पष्ट',
    mis: 'अनुपस्थित',
    con: 'विरोधाभास',
    intro: 'नमस्ते! शुरू करने से पहले कृपया इन बातों की पुष्टि करें:',
    outro: 'धन्यवाद!',
    which: 'कौन-सा सही है: {a} या {b}?',
    none: 'कोई नहीं',
    names: [
      'डिलीवरेबल',
      'पेज या स्क्रीन',
      'मुख्य फीचर्स',
      'कंटेंट और ज़िम्मेदारियाँ',
      'सटीक डेडलाइन',
      'बजट रेंज',
      'प्लेटफ़ॉर्म और होस्टिंग',
      'टारगेट ऑडियंस',
      'काम पूरा होने की शर्त',
      'ब्रांड रेफरेंस',
    ],
    qs: [
      'हमें ठीक-ठीक क्या बनाना है: वेबसाइट, मोबाइल ऐप, ऑनलाइन स्टोर या ब्रांडिंग?',
      'आपको कितने पेज या स्क्रीन चाहिए, और कौन-कौन से?',
      'पहले वर्शन में कौन-से फीचर ज़रूर होने चाहिए?',
      'टेक्स्ट, फ़ोटो, लोगो, होस्टिंग और डोमेन कौन देगा, और कब तक?',
      'डिलीवरी की सटीक तारीख क्या है?',
      'आपका बजट कितना है और किस मुद्रा में?',
      'आप कौन-सा प्लेटफ़ॉर्म और होस्टिंग चाहते हैं (WordPress, Shopify, React, Android, iOS…)?',
      'इस प्रोजेक्ट के मुख्य उपयोगकर्ता कौन हैं?',
      'रिवीज़न के कितने राउंड शामिल हैं, और अंतिम मंज़ूरी कौन देगा?',
      'क्या आप अपना लोगो, ब्रांड रंग और दो-तीन पसंदीदा रेफरेंस वेबसाइट साझा कर सकते हैं?',
    ],
  },
  bn: {
    brief: 'প্রজেক্ট ব্রিফ',
    req: 'ক্লায়েন্টের অনুরোধ',
    score: 'সম্পূর্ণতা',
    conf: 'নিশ্চিত',
    unc: 'অস্পষ্ট',
    mis: 'অনুপস্থিত',
    con: 'অসঙ্গতি',
    intro: 'নমস্কার! শুরু করার আগে অনুগ্রহ করে এগুলো নিশ্চিত করুন:',
    outro: 'ধন্যবাদ!',
    which: 'কোনটি সঠিক: {a} নাকি {b}?',
    none: 'কিছু নেই',
    names: [
      'ডেলিভারেবল',
      'পেজ বা স্ক্রিন',
      'মূল ফিচার',
      'কনটেন্ট ও দায়িত্ব',
      'নির্দিষ্ট ডেডলাইন',
      'বাজেটের পরিসর',
      'প্ল্যাটফর্ম ও হোস্টিং',
      'টার্গেট ব্যবহারকারী',
      'কাজ সম্পন্নের শর্ত',
      'ব্র্যান্ড রেফারেন্স',
    ],
    qs: [
      'আমাদের ঠিক কী বানাতে হবে: ওয়েবসাইট, মোবাইল অ্যাপ, অনলাইন স্টোর নাকি ব্র্যান্ডিং?',
      'আপনার কয়টি পেজ বা স্ক্রিন লাগবে, এবং কোনগুলো?',
      'প্রথম ভার্সনে কোন ফিচারগুলো অবশ্যই থাকতে হবে?',
      'লেখা, ছবি, লোগো, হোস্টিং ও ডোমেইন কে দেবে, এবং কবে নাগাদ?',
      'ডেলিভারির নির্দিষ্ট তারিখ কত?',
      'আপনার বাজেট কত এবং কোন মুদ্রায়?',
      'আপনি কোন প্ল্যাটফর্ম ও হোস্টিং চান (WordPress, Shopify, React, Android, iOS…)?',
      'এই প্রজেক্টের প্রধান ব্যবহারকারী কারা?',
      'কত রাউন্ড রিভিশন অন্তর্ভুক্ত, এবং চূড়ান্ত অনুমোদন কে দেবেন?',
      'আপনি কি আপনার লোগো, ব্র্যান্ডের রং এবং পছন্দের দু-তিনটি রেফারেন্স ওয়েবসাইট শেয়ার করতে পারবেন?',
    ],
  },
  es: {
    brief: 'Brief del proyecto',
    req: 'Solicitud del cliente',
    score: 'Completitud',
    conf: 'Confirmado',
    unc: 'Poco claro',
    mis: 'Falta',
    con: 'Contradicciones',
    intro: '¡Hola! Antes de empezar, ¿podrías confirmar lo siguiente?',
    outro: '¡Gracias!',
    which: '¿Cuál es correcto: {a} o {b}?',
    none: 'Ninguno',
    names: [
      'Entregable',
      'Páginas o pantallas',
      'Funciones clave',
      'Contenido y responsabilidades',
      'Fecha límite exacta',
      'Rango de presupuesto',
      'Plataforma y hosting',
      'Público objetivo',
      'Criterio de finalización',
      'Referencias de marca',
    ],
    qs: [
      '¿Qué debemos construir exactamente: un sitio web, una app móvil, una tienda online o branding?',
      '¿Cuántas páginas o pantallas necesitas y cuáles?',
      '¿Qué funciones deben estar en la primera versión?',
      '¿Quién proporcionará los textos, fotos, logo, hosting y dominio, y para cuándo?',
      '¿Cuál es la fecha de entrega exacta?',
      '¿Cuál es tu rango de presupuesto y en qué moneda?',
      '¿Qué plataforma y hosting prefieres (WordPress, Shopify, React, Android, iOS…)?',
      '¿Quiénes son los usuarios principales de este proyecto?',
      '¿Cuántas rondas de revisiones están incluidas y quién da la aprobación final?',
      '¿Puedes compartir tu logo, los colores de marca y dos o tres sitios de referencia que te gusten?',
    ],
  },
  fr: {
    brief: 'Brief du projet',
    req: 'Demande du client',
    score: 'Complétude',
    conf: 'Confirmé',
    unc: 'Peu clair',
    mis: 'Manquant',
    con: 'Contradictions',
    intro: 'Bonjour ! Avant de commencer, pourriez-vous confirmer les points suivants :',
    outro: 'Merci !',
    which: 'Lequel est correct : {a} ou {b} ?',
    none: 'Aucun',
    names: [
      'Livrable',
      'Pages ou écrans',
      'Fonctionnalités clés',
      'Contenu et responsabilités',
      'Date limite exacte',
      'Fourchette de budget',
      'Plateforme et hébergement',
      'Public cible',
      'Critères de validation',
      'Références de marque',
    ],
    qs: [
      'Que devons-nous construire exactement : un site web, une application mobile, une boutique en ligne ou une identité de marque ?',
      'De combien de pages ou d’écrans avez-vous besoin, et lesquels ?',
      'Quelles fonctionnalités doivent figurer dans la première version ?',
      'Qui fournira les textes, photos, logo, hébergement et nom de domaine, et pour quand ?',
      'Quelle est la date de livraison exacte ?',
      'Quelle est votre fourchette de budget et dans quelle devise ?',
      'Quelle plateforme et quel hébergement souhaitez-vous (WordPress, Shopify, React, Android, iOS…) ?',
      'Qui sont les principaux utilisateurs de ce projet ?',
      'Combien de cycles de révisions sont inclus, et qui donne la validation finale ?',
      'Pouvez-vous partager votre logo, vos couleurs de marque et deux ou trois sites de référence que vous aimez ?',
    ],
  },
};

export const LANGS: [string, string, string][] = [
  ['en', 'English', 'eng'],
  ['hi', 'हिन्दी', 'hin+eng'],
  ['bn', 'বাংলা', 'ben+eng'],
  ['es', 'Español', 'spa'],
  ['fr', 'Français', 'fra'],
  ['de', 'Deutsch', 'deu'],
  ['pt', 'Português', 'por'],
  ['ja', '日本語', 'jpn'],
  ['ar', 'العربية', 'ara'],
];

export const SAMPLES = {
  vague:
    'Hi! We need a modern website for our bakery ASAP. It should be clean and simple, with an online ordering option.',
  contra:
    'Hi team, we need a 5 page website for our dental clinic patients (Home, About, Services, Gallery, Contact). It needs 8 pages in total. Please deliver by 20 December, but we plan to launch on 5 January. Budget is $800, but we can go up to $2,400. It will be built on WordPress, though our designer suggested Shopify. Online appointment booking is a must, but we do not need login.',
  detailed:
    'We need a 5-page website (Home, About, Services, Gallery, Contact) for our dental clinic patients. Features: online appointment booking and contact form; we do not need login. Deadline is 20 December. Budget is $2,400. We will deliver on WordPress. Text, photos, logo and hosting details will be provided by us. Two rounds of revisions are included and Dr. Mehta gives final sign-off. Brand colours and logo are ready.',
  app: 'I want an app for students to track their study time. It should be simple and fun. Maybe notifications. Need it soon, budget is flexible.',
  store:
    'We run an online store on Shopify and want a modern redesign of our product pages. Mobile first. Budget around ₹45,000. Launch before Diwali. We will send the logo later.',
} as const;

export type SampleKey = keyof typeof SAMPLES;

export const SAMPLE_NAMES: Record<SampleKey, string> = {
  vague: 'Vague request',
  contra: 'Contradictory brief',
  detailed: 'Detailed request',
  app: 'App idea',
  store: 'Store redesign',
};

export interface HeroDemoData {
  file: string;
  text: string;
  parts: ([string] | [string, FindingState, string])[];
  finds: [string, FindingState, string, string][];
}

export const HERO_DEMOS: Record<'bakery' | 'student', HeroDemoData> = {
  bakery: {
    file: 'bakery-inquiry.brief',
    text: SAMPLES.vague,
    parts: [
      ['Hi! We need a '],
      ['modern', 'unclear', 'u1'],
      [' website for our bakery '],
      ['ASAP', 'unclear', 'm1'],
      ['. It should be '],
      ['clean and simple', 'unclear', 'u1'],
      [', with an '],
      ['online ordering', 'confirmed', 'c1'],
      [' option.'],
    ],
    finds: [
      ['u1', 'unclear', 'Unclear:', '“modern” & “clean” are subjective. Ask for 2–3 reference sites.'],
      ['m1', 'missing', 'Missing:', 'Exact launch date for “ASAP”, page count, and budget range.'],
      ['c1', 'confirmed', 'Confirmed:', 'Online ordering feature is explicitly requested.'],
    ],
  },
  student: {
    file: 'student-app.brief',
    text: 'Hey, I want an app for students to track study time. Make it simple and nice. Need it in 2 weeks, budget around 20k.',
    parts: [
      ['Hey, I want an '],
      ['app', 'unclear', 'u2'],
      [' for '],
      ['students', 'confirmed', 'c2'],
      [' to track study time. Make it '],
      ['simple and nice', 'unclear', 'u2'],
      ['. Need it '],
      ['in 2 weeks', 'confirmed', 'c2'],
      [', budget '],
      ['around 20k', 'confirmed', 'c2'],
      ['.'],
    ],
    finds: [
      [
        'u2',
        'unclear',
        'Unclear:',
        '“app” could be Android, iOS or web, and “simple and nice” is subjective.',
      ],
      [
        'm2',
        'missing',
        'Missing:',
        'Key features, page count, platform & hosting, content owner and revision limit.',
      ],
      [
        'c2',
        'confirmed',
        'Confirmed:',
        'Audience (students), deadline (in 2 weeks) and budget (20k) are given.',
      ],
    ],
  },
};

export function getTranslation(lang: string): DraftTranslation {
  return TRANSLATIONS[lang] || TRANSLATIONS.en;
}

export function getBriefTitle(a: AnalysisResult): string {
  const q = a.res[0]?.quote;
  return q ? q[0].toUpperCase() + q.slice(1) : 'Client project';
}

export function buildBrief(a: AnalysisResult, text: string, lang: string): string {
  const L = getTranslation(lang);
  const sec = (h: string, items: string[]) =>
    `## ${h}\n${items.length ? items.join('\n') : '- ' + L.none}\n\n`;
  return (
    `# ${L.brief}: ${getBriefTitle(a)}\n\n**${L.score}:** ${a.score}%\n\n## ${L.req}\n${text}\n\n` +
    sec(
      L.conf,
      a.res.filter((r) => r.state === 'confirmed').map((r) => `- ${L.names[r.i]}: “${r.quote}”`)
    ) +
    sec(
      L.unc,
      a.res
        .filter((r) => r.state === 'unclear' && !r.conflict)
        .map((r) => `- ${L.names[r.i]}: “${r.quote}”`)
    ) +
    sec(
      L.con,
      a.res
        .filter((r) => Boolean(r.conflict))
        .map((r) => `- ${L.names[r.i]}: “${r.conflict![0]}” / “${r.conflict![1]}”`)
    ) +
    sec(
      L.mis,
      a.res.filter((r) => r.state === 'missing').map((r) => `- ${L.names[r.i]}`)
    )
  ).trimEnd() + '\n';
}

export function buildQuestions(a: AnalysisResult, lang: string): string {
  const L = getTranslation(lang);
  const q = a.res
    .filter((r) => r.state !== 'confirmed')
    .map((r) =>
      r.conflict
        ? L.which.replace('{a}', `“${r.conflict[0]}”`).replace('{b}', `“${r.conflict[1]}”`)
        : L.qs[r.i]
    );
  return q.length
    ? `${L.intro}\n\n${q.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n${L.outro}`
    : '✓';
}

export function wordCount(t: string): number {
  return t.trim() ? t.trim().split(/\s+/).length : 0;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
