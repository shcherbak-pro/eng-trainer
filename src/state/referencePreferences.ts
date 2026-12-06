/** Pure validation for optional preferences in v3's existing settings store. No database/schema change. */
export const DEFAULT_REFERENCE_RATE = 0.88;
export const MIN_REFERENCE_RATE = 0.5;
export const MAX_REFERENCE_RATE = 1.25;
export const REFERENCE_SETTING_KEYS = ['referenceVoice', 'referenceRate'] as const;
export type ReferencePreferences = { referenceVoice: string; referenceRate: number };
export type VoiceIdentity = { voiceURI: string; name: string; lang: string };

/** A name alone is not an identity: browsers may offer that name in several locales. */
export function voiceIdentity(voice: Pick<SpeechSynthesisVoice, 'name' | 'lang'> & { voiceURI?: string }): string {
  return JSON.stringify([voice.voiceURI ?? '', voice.name, voice.lang]);
}

export function readVoiceIdentity(value: unknown): VoiceIdentity | null {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const parts: unknown = JSON.parse(value);
    if (!Array.isArray(parts) || parts.length !== 3 || !parts.every(part => typeof part === 'string') || !parts[1] || !/^en(?:[-_]|$)/i.test(parts[2])) return null;
    return { voiceURI: parts[0], name: parts[1], lang: parts[2] };
  } catch { return null; }
}

export const isReferenceVoice = (value: unknown): value is string => value === '' || readVoiceIdentity(value) !== null;
export const isReferenceRate = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= MIN_REFERENCE_RATE && value <= MAX_REFERENCE_RATE;
