import { FillerWordOccurrence, SpeakingMetrics } from '../types';

const MULTI_WORD_FILLERS = [
  'you know',
  'i mean',
  'sort of',
  'kind of',
  'at the end of the day',
  'to be honest',
  'okay so',
  'so yeah',
  'yeah so',
  'or something',
  'stuff like that',
  'things like that',
  'you see',
];

const SINGLE_WORD_FILLERS = [
  'um',
  'umm',
  'ummm',
  'uh',
  'uhh',
  'uhhh',
  'uhm',
  'er',
  'erm',
  'ah',
  'ahh',
  'hmm',
  'hmmm',
  'mm',
  'mhm',
  'basically',
  'literally',
  'actually',
  'honestly',
  'seriously',
  'obviously',
  'kinda',
  'sorta',
];

const COMMON_STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may', 'might',
  'that', 'this', 'these', 'those', 'it', 'its', 'they', 'them', 'their', 'we', 'our',
  'you', 'your', 'i', 'me', 'my', 'so', 'if', 'then', 'than', 'when', 'where', 'which',
  'who', 'what', 'how', 'not', 'no', 'yes', 'very', 'more', 'most', 'also', 'just',
]);

export interface SpeakingAnalysisInput {
  text: string;
  spokenWordsCount: number;
  speakingDurationSeconds: number;
  pauseCount: number;
  longestPauseSeconds: number;
  usedVoice: boolean;
  usedTyped: boolean;
}

export function analyzeSpeakingMetrics(input: SpeakingAnalysisInput): SpeakingMetrics {
  const normalized = input.text.trim();
  const words = normalized ? normalized.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const lowerText = normalized.toLowerCase();

  // 1. Detect Filler Words, Verbal Crutches & Conversational Hesitations
  const fillerCounts: Record<string, number> = {};

  for (const phrase of MULTI_WORD_FILLERS) {
    const regex = new RegExp(`\\b${phrase.replace(/\s+/g, '\\s+')}\\b`, 'gi');
    const matches = lowerText.match(regex);
    if (matches && matches.length > 0) {
      fillerCounts[phrase] = (fillerCounts[phrase] || 0) + matches.length;
    }
  }

  const cleanTokens = words
    .map((w) => w.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, ''))
    .filter(Boolean);

  for (const token of cleanTokens) {
    if (SINGLE_WORD_FILLERS.includes(token)) {
      const canonical =
        token.startsWith('umm') ? 'um' :
        token.startsWith('uhh') || token === 'uhm' ? 'uh' :
        token.startsWith('ahh') ? 'ah' :
        token.startsWith('hmm') ? 'hmm' :
        token;
      fillerCounts[canonical] = (fillerCounts[canonical] || 0) + 1;
    }
  }

  // Contextual conversational "like" filler clusters (without flagging "I like TypeScript")
  const conversationalLikeMatches = lowerText.match(
    /(?:,\s*like\b|\blike\s*,|\blike\s+like\b|\b(?:am|is|was|were|'m|'s)\s+like\b|\b(?:and|so|just|then)\s+like\b)/gi
  );
  if (conversationalLikeMatches && conversationalLikeMatches.length > 0) {
    fillerCounts['like'] = (fillerCounts['like'] || 0) + conversationalLikeMatches.length;
  }

  // Trailing/hesitation "right" (e.g., ", right?" or ", right,") without flagging "the right approach"
  const trailingRightMatches = lowerText.match(/(?:,\s*right(?:\?|,|\b(?=\s*$))|\bright\s*,)/gi);
  if (trailingRightMatches && trailingRightMatches.length > 0) {
    fillerCounts['right'] = (fillerCounts['right'] || 0) + trailingRightMatches.length;
  }

  // Comma-paused conversational "well," / "so," discourse hesitation markers
  const leadingWellMatches = lowerText.match(/(?:^|[.!?]\s+|\s+)well\s*,/gi);
  if (leadingWellMatches && leadingWellMatches.length > 0) {
    fillerCounts['well'] = (fillerCounts['well'] || 0) + leadingWellMatches.length;
  }

  const fillerWordsFound: FillerWordOccurrence[] = Object.entries(fillerCounts)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count);

  const fillerWordCount = fillerWordsFound.reduce((sum, item) => sum + item.count, 0);

  // 2. Detect Consecutive Single-Word Stutters, Two-Word Bigram Stutters & Word Overuse
  const repeatedSet = new Set<string>();
  let consecutiveRepeats = 0;

  for (let i = 1; i < cleanTokens.length; i++) {
    if (cleanTokens[i] && cleanTokens[i] === cleanTokens[i - 1]) {
      consecutiveRepeats += 1;
      repeatedSet.add(cleanTokens[i]);
    }
  }

  for (let i = 0; i <= cleanTokens.length - 4; i++) {
    const bigramA = `${cleanTokens[i]} ${cleanTokens[i + 1]}`;
    const bigramB = `${cleanTokens[i + 2]} ${cleanTokens[i + 3]}`;
    if (bigramA === bigramB && cleanTokens[i] !== cleanTokens[i + 1]) {
      consecutiveRepeats += 1;
      repeatedSet.add(bigramA);
    }
  }

  const wordFreq: Record<string, number> = {};
  for (const token of cleanTokens) {
    if (token.length >= 4 && !COMMON_STOPWORDS.has(token)) {
      wordFreq[token] = (wordFreq[token] || 0) + 1;
    }
  }
  for (const [word, count] of Object.entries(wordFreq)) {
    if (wordCount >= 18 && count >= 4 && count / wordCount >= 0.08) {
      repeatedSet.add(`${word} (${count}x)`);
    }
  }

  const repeatedWordsFound = Array.from(repeatedSet).slice(0, 6);
  const repeatedWordCount = consecutiveRepeats;

  // 3. Calculate Real Words Per Minute (when spoken audio/speech >= 2s and >= 3 spoken words)
  const durationSec = Math.max(0, Math.round(input.speakingDurationSeconds));
  let wordsPerMinute: number | null = null;
  const effectiveSpokenWords = Math.max(input.spokenWordsCount, input.usedVoice ? wordCount : 0);
  if (input.usedVoice && durationSec >= 2 && effectiveSpokenWords >= 3) {
    wordsPerMinute = Math.round((effectiveSpokenWords / durationSec) * 60);
  }

  // 4. Input source classification
  const inputSource: SpeakingMetrics['inputSource'] =
    input.usedVoice && input.usedTyped ? 'mixed' : input.usedVoice ? 'voice' : 'typed';

  // 5. Compute Clarity Score & Real Actionable Tips
  let clarityScore = 100;
  const tips: string[] = [];

  if (!input.usedVoice) {
    clarityScore = wordCount >= 12 ? 90 : wordCount > 0 ? 75 : 0;
    const label: SpeakingMetrics['clarityLabel'] = 'Manual Text';
    if (fillerWordCount > 0) {
      tips.push(`Notice: typed answer contains ${fillerWordCount} filler word(s) (${fillerWordsFound.map((f) => `"${f.word}"`).join(', ')}).`);
      clarityScore = Math.max(50, clarityScore - fillerWordCount * 5);
    } else if (wordCount > 0) {
      tips.push('Use "Record Voice Answer" anytime to measure live speaking pace (WPM), pauses, and verbal fillers.');
    }

    return {
      wordCount,
      speakingDurationSeconds: 0,
      wordsPerMinute: null,
      fillerWordCount,
      fillerWordsFound,
      repeatedWordCount,
      repeatedWordsFound,
      pauseCount: 0,
      longestPauseSeconds: 0,
      clarityScore,
      clarityLabel: label,
      tips,
      inputSource,
    };
  }

  // Voice-based penalties from real measured behaviors
  const fillerRatio = wordCount > 0 ? fillerWordCount / wordCount : 0;
  if (fillerWordCount > 0) {
    clarityScore -= Math.min(28, fillerWordCount * 5 + Math.round(fillerRatio * 40));
  }

  if (repeatedWordCount > 0) {
    clarityScore -= Math.min(16, repeatedWordCount * 4);
  }

  if (input.pauseCount > 1) {
    clarityScore -= Math.min(18, (input.pauseCount - 1) * 5);
  }

  let clarityLabel: SpeakingMetrics['clarityLabel'] = 'Clear & Steady';

  if (wordsPerMinute !== null) {
    if (wordsPerMinute > 175) {
      clarityScore -= Math.min(20, Math.round((wordsPerMinute - 175) * 0.4));
      clarityLabel = 'Too Fast';
      tips.push(`Pace is brisk (${wordsPerMinute} WPM). Aim for 120–155 WPM so interviewers can absorb key details.`);
    } else if (wordsPerMinute < 95) {
      clarityScore -= Math.min(15, Math.round((95 - wordsPerMinute) * 0.3));
      clarityLabel = 'Too Slow';
      tips.push(`Pace is deliberate (${wordsPerMinute} WPM). Keep transitions crisp around 120–155 WPM.`);
    } else {
      tips.push(`Steady conversational pace at ${wordsPerMinute} WPM (ideal range: 115–155 WPM).`);
    }
  }

  if (fillerWordCount >= 3) {
    clarityLabel = 'Filler Heavy';
    tips.push(
      `Detected ${fillerWordCount} filler words (${fillerWordsFound
        .slice(0, 3)
        .map((f) => `"${f.word}"`)
        .join(', ')}). Pause silently for half a second instead of filling gaps.`
    );
  } else if (fillerWordCount > 0) {
    tips.push(
      `Minor fillers detected (${fillerWordsFound.map((f) => `"${f.word}"`).join(', ')}). Replace them with a brief breath.`
    );
  }

  if (input.pauseCount >= 2) {
    if (clarityLabel === 'Clear & Steady') clarityLabel = 'Hesitant';
    tips.push(
      `Observed ${input.pauseCount} long pauses (>1.5s, longest ${input.longestPauseSeconds.toFixed(1)}s). Try outlining 3 bullet points before speaking.`
    );
  } else if (input.pauseCount === 1) {
    tips.push(
      `1 noticeable mid-answer pause (${input.longestPauseSeconds.toFixed(1)}s) detected — brief thinking pauses are normal, keep transitions smooth.`
    );
  }

  if (repeatedWordCount > 0) {
    tips.push(`Avoid repeated stuttered words/phrases (${repeatedWordsFound.slice(0, 3).join(', ')}).`);
  }

  if (tips.length === 0 && wordCount > 0) {
    tips.push('Clear, fluent vocal delivery with minimal hesitation.');
  }

  clarityScore = Math.max(25, Math.min(100, Math.round(clarityScore)));

  return {
    wordCount,
    speakingDurationSeconds: durationSec,
    wordsPerMinute,
    fillerWordCount,
    fillerWordsFound,
    repeatedWordCount,
    repeatedWordsFound,
    pauseCount: input.pauseCount,
    longestPauseSeconds: Number(input.longestPauseSeconds.toFixed(1)),
    clarityScore,
    clarityLabel,
    tips,
    inputSource,
  };
}
