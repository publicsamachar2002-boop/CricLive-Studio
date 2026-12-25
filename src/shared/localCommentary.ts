import type {
  CommentaryContextPayload,
  CommentaryLanguage,
  CommentaryLine,
  CommentaryStyle,
} from '../hooks/useAiCommentary.ts';

const lastPickMap = new Map<string, number>();

function pick<T>(key: string, arr: T[]): T {
  if (arr.length <= 1) return arr[0];
  const prev = lastPickMap.get(key) ?? -1;
  let idx = Math.floor(Math.random() * arr.length);
  if (idx === prev) idx = (idx + 1) % arr.length;
  lastPickMap.set(key, idx);
  return arr[idx];
}

function cleanName(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/\s+\d+\*?\(\d+\).*$/, '').trim();
}

/**
 * Generates crisp, match-aware cricket commentary locally in-browser
 * with zero API calls, zero quota limits, and instant playback.
 */
export function generateInstantCommentary(
  eventSummary: string,
  ctx: CommentaryContextPayload,
  language: CommentaryLanguage,
  style: CommentaryStyle,
  note?: string
): CommentaryLine[] {
  const striker = cleanName(ctx.striker) || (language === 'hindi' ? 'बल्लेबाज़' : 'the batter');
  const bowler = cleanName(ctx.bowler) || (language === 'hindi' ? 'गेंदबाज़' : 'the bowler');
  const score = ctx.score ?? '0/0';
  const overs = ctx.overs ?? '0.0';
  const crr = ctx.runRate ?? '0.00';
  const rrr = ctx.requiredRunRate;
  const reqRuns = ctx.requiredRuns;
  const remBalls = ctx.remainingBalls;
  const partnership = ctx.partnership ?? '';
  const ev = eventSummary.toLowerCase();

  const isSix = ev.includes('six') || ev.includes('6 run');
  const isFour = ev.includes('four') || ev.includes('4 run');
  const isWicket = ev.includes('wicket') || ev.includes('out') || ev.includes('lbw') || ev.includes('caught');
  const isWide = ev.includes('wd') || ev.includes('wide');
  const isNoBall = ev.includes('nb') || ev.includes('no ball');
  const isDot = ev.includes('dot') || ev.includes('0 run');
  const isThree = ev.includes('3 run');
  const isTwo = ev.includes('2 run');
  const isOne = ev.includes('1 run');

  const noteLead = note?.trim() ? `${note.trim()}. ` : '';

  let lead = '';
  let analyst = '';

  if (language === 'hindi') {
    if (isSix) {
      lead = pick('hi-6', [
        `वाह! ${striker} का ज़बरदस्त छक्का! ${noteLead}गेंद सीधी बाउंड्री के बाहर!`,
        `गगनचुंबी छक्का! ${noteLead}${bowler} की गेंद पर ${striker} का शानदार प्रहार!`,
        `क्या शॉट है! ${noteLead}${striker} ने इसे सीधे स्टैंड में पहुँचा दिया — पूरे छह रन!`,
        `कड़क टाइमिंग और लंबा छक्का! ${noteLead}स्कोर पहुँचा ${score}।`,
      ]);
      analyst = pick('hi-6-a', [
        `अब दबाव पूरी तरह गेंदबाज़ ${bowler} पर आ गया है।`,
        `इस शॉट से टीम का रन रेट उछलकर ${crr} हो गया है।`,
        `मैदान में जबरदस्त माहौल, बल्लेबाज़ लय में दिख रहे हैं।`,
      ]);
    } else if (isFour) {
      lead = pick('hi-4', [
        `शानदार चौका! ${noteLead}${striker} ने गैप ढूँढ निकाला।`,
        `खूबसूरत ड्राइव! ${noteLead}गेंद तेज़ी से सीमा रेखा पार — चार रन!`,
        `बेहतरीन टाइमिंग! ${noteLead}${bowler} की गेंद पर चार रन मिले।`,
      ]);
      analyst = pick('hi-4-a', [
        `गेंदबाज़ को अपनी लाइन और लेंथ ठीक करनी होगी।`,
        `सही जगह शॉट चुना, स्कोर अब ${score} है।`,
      ]);
    } else if (isWicket) {
      lead = pick('hi-w', [
        `आउट! बड़ा झटका! ${noteLead}${bowler} को मिली बड़ी सफलता — ${eventSummary}!`,
        `विकेट गिर गया! ${noteLead}खेल का रुख बदल सकता है, ${striker} के लिए मुश्किल वक्त।`,
        `और यह आउट! ${noteLead}टीम ने गंवाया अहम विकेट, स्कोर ${score}।`,
      ]);
      analyst = pick('hi-w-a', [
        `अब नए बल्लेबाज़ को संभलकर साझेदारी बनानी होगी।`,
        `यह विकेट मैच में बड़ा मोड़ साबित हो सकता है।`,
      ]);
    } else if (isWide) {
      lead = pick('hi-wd', [
        `वाइड गेंद, एक अतिरिक्त रन। ${noteLead}${bowler} दिशा से भटके।`,
        `अंपायर का इशारा वाइड! ${noteLead}मुफ़्त का एक रन और एक और गेंद।`,
      ]);
      analyst = `दबाव में गेंदबाज़ी थोड़ी बिखरती दिख रही है।`;
    } else if (isNoBall) {
      lead = pick('hi-nb', [
        `नो बॉल! ${noteLead}अतिरिक्त रन और अगली गेंद होगी फ्री हिट!`,
        `${bowler} की बड़ी गलती, नो बॉल! ${noteLead}बल्लेबाज़ को मिला फ्री हिट का मौका।`,
      ]);
      analyst = `फ्री हिट पर बड़ा शॉट देखने को मिल सकता है।`;
    } else if (isDot) {
      lead = pick('hi-0', [
        `डॉट बॉल! ${noteLead}${bowler} की सटीक गेंद, कोई रन नहीं।`,
        `अच्छी गेंदबाज़ी, ${noteLead}${striker} रन नहीं ले पाए।`,
      ]);
      analyst = `लगातार डॉट गेंदें बल्लेबाज़ पर दबाव बढ़ाती हैं।`;
    } else if (isThree) {
      lead = `${striker} ने तेज़ दौड़कर तीन रन पूरे किए। ${noteLead}स्कोर ${score}।`;
      analyst = `शानदार फिटनेस और रनिंग बिटवीन द विकेट्स।`;
    } else if (isTwo) {
      lead = `${noteLead}${striker} ने आसानी से दो रन चुरा लिए। स्कोर ${score}।`;
      analyst = `सिंगल-डबल से स्कोरबोर्ड लगातार चलता रहता है।`;
    } else if (isOne) {
      lead = pick('hi-1', [
        `${noteLead}${striker} ने एक रन लेकर स्ट्राइक बदली।`,
        `हल्के हाथ से खेला, एक रन और स्कोर ${score}।`,
      ]);
      analyst = `साझेदारी ${partnership || 'बढ़ रही है'}।`;
    } else {
      lead = `${noteLead}${score} — ${overs} ओवर पूरे। ${striker} क्रीज़ पर मौजूद, सामने हैं ${bowler}।`;
      analyst =
        ctx.target !== undefined && reqRuns !== undefined
          ? `जीत के लिए ${remBalls} गेंदों पर ${reqRuns} रन चाहिए, ज़रूरी रन रेट ${rrr}।`
          : `मौजूदा रन रेट ${crr} है और साझेदारी ${partnership}।`;
    }
  } else if (language === 'english') {
    if (isSix) {
      lead = pick('en-6', [
        `Massive SIX from ${striker}! ${noteLead}Launched straight over the rope!`,
        `That's huge! ${noteLead}${striker} sends ${bowler} deep into the stands!`,
        `Clean strike and all the way for six! ${noteLead}Score moves to ${score}.`,
      ]);
      analyst = pick('en-6-a', [
        `Pressure shifts straight back onto ${bowler} now.`,
        `Brilliant intent — current run rate jumps to ${crr}.`,
      ]);
    } else if (isFour) {
      lead = pick('en-4', [
        `Cracking shot for FOUR! ${noteLead}${striker} pierces the gap!`,
        `Timed to perfection! ${noteLead}Racing away to the boundary for four.`,
        `Four runs! ${noteLead}${bowler} punished for offering width.`,
      ]);
      analyst = pick('en-4-a', [
        `Smart placement, keeping the scoreboard ticking at ${score}.`,
        `Bowler has to tighten up that line right away.`,
      ]);
    } else if (isWicket) {
      lead = pick('en-w', [
        `WICKET! ${noteLead}Huge breakthrough for ${bowler} — ${eventSummary}!`,
        `Gone! ${noteLead}Big moment in the game, score is ${score} after ${overs} overs.`,
        `OUT! ${noteLead}The fielding side erupts after that strike!`,
      ]);
      analyst = `New batter walks in with real pressure on the innings.`;
    } else if (isWide) {
      lead = `Wide ball called! ${noteLead}Extra run conceded by ${bowler}.`;
      analyst = `Needs to stay disciplined with the line here.`;
    } else if (isNoBall) {
      lead = `No ball! ${noteLead}Free hit coming up on the very next delivery!`;
      analyst = `Golden chance for ${striker} to swing big.`;
    } else if (isDot) {
      lead = pick('en-0', [
        `Dot ball. ${noteLead}Tight line from ${bowler}, no run.`,
        `Good delivery! ${noteLead}${striker} unable to find the gap.`,
      ]);
      analyst = `Dot balls build quiet pressure in this phase.`;
    } else if (isThree) {
      lead = `Superb running! ${noteLead}Three runs taken, score ${score}.`;
      analyst = `Great hustle between the wickets.`;
    } else if (isTwo) {
      lead = `${noteLead}Comfortably back for two runs! Score is ${score}.`;
      analyst = `Good rotation keeping the momentum alive.`;
    } else if (isOne) {
      lead = pick('en-1', [
        `${noteLead}Single taken by ${striker}, strike rotated.`,
        `Worked into space for one run. Score moves to ${score}.`,
      ]);
      analyst = `Partnership builds to ${partnership || 'keep things moving'}.`;
    } else {
      lead = `${noteLead}Live score ${score} in ${overs} overs. ${striker} facing ${bowler}.`;
      analyst =
        ctx.target !== undefined && reqRuns !== undefined
          ? `Need ${reqRuns} off ${remBalls} balls at ${rrr} per over.`
          : `Current run rate is ${crr}, partnership ${partnership}.`;
    }
  } else {
    // Hinglish (Default energetic Indian TV broadcast style!)
    if (isSix) {
      lead = pick('hg-6', [
        `Oho! Kya zabardast chhakka mara hai ${striker} ne! ${noteLead}Ball seedha stand ke bahar!`,
        `BOOM! Lamba six! ${noteLead}${bowler} ki ball par ${striker} ka solid shot!`,
        `Shaandaar timing aur seedha boundary ke paar — 6 runs! ${noteLead}Score pahuncha ${score}!`,
        `Utha ke mara aur ball gayab! ${noteLead}${striker} ne pure stadium ko hila diya!`,
      ]);
      analyst = pick('hg-6-a', [
        `Ab poora pressure bowler ${bowler} par aa gaya hai!`,
        `Run rate seedha uchaal maarkar ${crr} ho gaya hai, kamal ki batting.`,
        `Is momentum ke saath ab boundary ki barsaat ho sakti hai.`,
      ]);
    } else if (isFour) {
      lead = pick('hg-4', [
        `Classy chauka! ${noteLead}${striker} ne gap dhoondh nikala, seedha 4 runs!`,
        `Kya shot hai bhai! ${noteLead}Fielder ke paas koi mauka nahi, shaandaar boundary!`,
        `Zabardast timing! ${noteLead}${bowler} ki ball par mile pure chaar run.`,
      ]);
      analyst = pick('hg-4-a', [
        `Bowler ko turant apni line aur length tight karni padegi.`,
        `Scoreboard tezi se ghoom raha hai — ab score hai ${score}.`,
      ]);
    } else if (isWicket) {
      lead = pick('hg-w', [
        `OUT! Bada wicket gir gaya! ${noteLead}${bowler} ko mili zabardast kamyabi — ${eventSummary}!`,
        `GAYA! ${noteLead}Bada jhatka team ko, fielding side mein josh hi josh!`,
        `WICKET! ${noteLead}Game yahan se palat sakta hai, score ${score} after ${overs} overs.`,
      ]);
      analyst = pick('hg-w-a', [
        `Ab naye batter ko sambhal kar partnership banani padegi.`,
        `Yeh wicket match ka turning point ban sakta hai!`,
      ]);
    } else if (isWide) {
      lead = pick('hg-wd', [
        `Wide ball! ${noteLead}${bowler} line se bhatak gaye, 1 extra run.`,
        `Umpire ne haath failaye — Wide! ${noteLead}Free ka run aur ball dobara.`,
      ]);
      analyst = `Pressure mein line control rakhna bahut zaroori hai.`;
    } else if (isNoBall) {
      lead = pick('hg-nb', [
        `No ball! ${noteLead}Extra run aur agli ball par milegi FREE HIT!`,
        `${bowler} se badi galti — No ball! ${noteLead}Ab ${striker} ke paas bada shot maarne ka mauka!`,
      ]);
      analyst = `Free hit par lamba chhakka dekhne ko mil sakta hai!`;
    } else if (isDot) {
      lead = pick('hg-0', [
        `Dot ball! ${noteLead}${bowler} ki tight ball, koi run nahi.`,
        `Achhi delivery! ${noteLead}${striker} ko rok ke rakha hai.`,
      ]);
      analyst = `Lagaataar dot balls batting team par pressure badha deti hain.`;
    } else if (isThree) {
      lead = `Tez daud kar 3 runs poore kiye ${striker} ne! ${noteLead}Score ${score}.`;
      analyst = `Zabardast fitness aur running between the wickets.`;
    } else if (isTwo) {
      lead = `${noteLead}Aasaani se 2 runs mil gaye! Score ab ${score}.`;
      analyst = `Single-double se innings smoothly chal rahi hai.`;
    } else if (isOne) {
      lead = pick('hg-1', [
        `${noteLead}${striker} ne 1 run liya aur strike rotate ki.`,
        `Halke haath se khela, single mila. Score ${score}.`,
      ]);
      analyst = `Partnership ${partnership || 'badh rahi hai'}, achhi cricket.`;
    } else {
      lead = `${noteLead}Live score hai ${score}, ${overs} overs ke baad. ${striker} samna kar rahe hain ${bowler} ka.`;
      analyst =
        ctx.target !== undefined && reqRuns !== undefined
          ? `Jeet ke liye chahiye ${reqRuns} runs ${remBalls} balls mein, required rate ${rrr}.`
          : `Current run rate ${crr} hai aur partnership ${partnership}.`;
    }
  }

  if (ctx.target !== undefined && reqRuns !== undefined && remBalls !== undefined && style === 'duo' && (isSix || isFour || isWicket)) {
    analyst =
      language === 'hindi'
        ? `अब ${remBalls} गेंदों पर ${reqRuns} रन चाहिए, ज़रूरी रन रेट ${rrr}।`
        : language === 'english'
          ? `Now needing ${reqRuns} off ${remBalls} balls, required rate ${rrr}.`
          : `Ab ${remBalls} balls mein chahiye ${reqRuns} runs, required rate ${rrr}!`;
  }

  if (style === 'single') {
    return [{ speaker: 'Vikram', text: lead }];
  }
  return [
    { speaker: 'Vikram', text: lead },
    { speaker: 'Kabir', text: analyst },
  ];
}

// ---------------------------------------------------------------------------
// Free Unlimited Device Speech Synthesis (Web Speech API)
// ---------------------------------------------------------------------------
function pickPreferredVoice(
  voices: SpeechSynthesisVoice[],
  language: CommentaryLanguage,
  speakerIndex: number
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const hiVoices = voices.filter((v) => /hi[-_]?in|hindi/i.test(`${v.lang} ${v.name}`));
  const inEnVoices = voices.filter((v) => /en[-_]?in|india/i.test(`${v.lang} ${v.name}`));
  const enVoices = voices.filter((v) => /^en/i.test(v.lang));

  if (language === 'hindi') {
    if (hiVoices.length) return hiVoices[speakerIndex % hiVoices.length];
    if (inEnVoices.length) return inEnVoices[speakerIndex % inEnVoices.length];
    return enVoices[speakerIndex % Math.max(1, enVoices.length)] ?? voices[0];
  }
  if (language === 'hinglish') {
    if (inEnVoices.length) return inEnVoices[speakerIndex % inEnVoices.length];
    if (hiVoices.length) return hiVoices[speakerIndex % hiVoices.length];
    return enVoices[speakerIndex % Math.max(1, enVoices.length)] ?? voices[0];
  }
  if (inEnVoices.length) return inEnVoices[speakerIndex % inEnVoices.length];
  if (enVoices.length) return enVoices[speakerIndex % enVoices.length];
  return voices[0];
}

// ---------------------------------------------------------------------------
// Native Android APK TTS Bridge (window.AndroidTTS) + Web Speech API Fallback
// Android WebView does NOT support window.speechSynthesis, so APK uses
// native android.speech.tts.TextToSpeech injected by MainActivity.java.
// ---------------------------------------------------------------------------
interface AndroidTtsBridge {
  isAvailable?: () => boolean;
  isReady?: () => boolean;
  speak: (
    text: string,
    langTag: string,
    rate: number,
    pitch: number,
    volume: number,
    utteranceId: string
  ) => void;
  stop: () => void;
}

type TtsWindow = Window & {
  AndroidTTS?: AndroidTtsBridge;
  __onAndroidTtsDone?: (utteranceId: string) => void;
};

const pendingAndroidTtsCallbacks = new Map<string, () => void>();
let activeAndroidTtsCancel = false;

function getAndroidTts(): AndroidTtsBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as TtsWindow).AndroidTTS;
  if (bridge && typeof bridge.speak === 'function') {
    return bridge;
  }
  return null;
}

function ensureAndroidTtsCallbackRegistered(): void {
  if (typeof window === 'undefined') return;
  const w = window as TtsWindow;
  if (!w.__onAndroidTtsDone) {
    w.__onAndroidTtsDone = (utteranceId: string) => {
      const cb = pendingAndroidTtsCallbacks.get(utteranceId);
      if (cb) {
        pendingAndroidTtsCallbacks.delete(utteranceId);
        cb();
      }
    };
  }
}

export function isBrowserSpeechSupported(): boolean {
  if (getAndroidTts()) return true;
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function cancelBrowserSpeech(): void {
  activeAndroidTtsCancel = true;
  pendingAndroidTtsCallbacks.clear();
  try {
    const androidTts = getAndroidTts();
    if (androidTts && typeof androidTts.stop === 'function') {
      androidTts.stop();
    }
  } catch {
    // ignore
  }
  try {
    if (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.speechSynthesis.cancel === 'function'
    ) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

function speakLinesWithAndroidTts(
  androidTts: AndroidTtsBridge,
  lines: CommentaryLine[],
  options: {
    language: CommentaryLanguage;
    volume: number;
    onDone: () => void;
  }
): void {
  ensureAndroidTtsCallbackRegistered();
  activeAndroidTtsCancel = false;
  const langTag = options.language === 'hindi' ? 'hi-IN' : 'en-IN';
  const vol = Math.max(0, Math.min(1, options.volume));
  let idx = 0;

  const speakOne = (waitRetries = 0) => {
    if (activeAndroidTtsCancel || idx >= lines.length) {
      options.onDone();
      return;
    }

    // If Android TextToSpeech is still warming up on cold app launch, wait briefly
    if (typeof androidTts.isReady === 'function' && !androidTts.isReady() && waitRetries < 12) {
      window.setTimeout(() => speakOne(waitRetries + 1), 250);
      return;
    }

    const line = lines[idx];
    const speakerIdx = idx;
    idx += 1;

    const uid = `b24-tts-${Date.now()}-${speakerIdx}`;
    const rate = speakerIdx === 0 ? 1.07 : 0.96;
    const pitch = speakerIdx === 0 ? 1.05 : 0.85;

    let finished = false;
    let safetyTimer = 0;
    const finishLine = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(safetyTimer);
      pendingAndroidTtsCallbacks.delete(uid);
      if (activeAndroidTtsCancel) {
        options.onDone();
        return;
      }
      window.setTimeout(() => speakOne(0), 140);
    };

    pendingAndroidTtsCallbacks.set(uid, finishLine);
    // Safety timer prevents commentary queue from ever getting stuck
    const estMs = Math.max(4500, Math.min(18000, line.text.length * 110));
    safetyTimer = window.setTimeout(finishLine, estMs);

    try {
      androidTts.speak(line.text, langTag, rate, pitch, vol, uid);
    } catch {
      finishLine();
    }
  };

  speakOne(0);
}

export function speakLinesWithBrowserVoice(
  lines: CommentaryLine[],
  options: {
    language: CommentaryLanguage;
    volume: number;
    onDone: () => void;
  }
): void {
  if (lines.length === 0) {
    options.onDone();
    return;
  }

  // 1. Inside Android APK: use native offline Android TextToSpeech!
  const androidTts = getAndroidTts();
  if (androidTts) {
    speakLinesWithAndroidTts(androidTts, lines, options);
    return;
  }

  // 2. Web browsers (Chrome / Laptop / Edge / Safari): use Web Speech API
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    options.onDone();
    return;
  }

  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  let idx = 0;

  const speakOne = () => {
    if (idx >= lines.length) {
      options.onDone();
      return;
    }
    const line = lines[idx];
    const speakerIdx = idx;
    idx += 1;

    try {
      const utter = new SpeechSynthesisUtterance(line.text);
      const voice = pickPreferredVoice(voices, options.language, speakerIdx);
      if (voice) utter.voice = voice;
      utter.lang =
        options.language === 'hindi'
          ? 'hi-IN'
          : options.language === 'hinglish'
            ? 'en-IN'
            : voice?.lang || 'en-IN';
      utter.volume = Math.max(0, Math.min(1, options.volume));
      // Distinct TV duo tuning: Vikram energetic lead, Kabir deeper calm analyst
      utter.rate = speakerIdx === 0 ? 1.07 : 0.98;
      utter.pitch = speakerIdx === 0 ? 1.05 : 0.88;
      utter.onend = () => {
        window.setTimeout(speakOne, 140);
      };
      utter.onerror = () => {
        speakOne();
      };
      synth.speak(utter);
    } catch {
      options.onDone();
    }
  };

  speakOne();
}

