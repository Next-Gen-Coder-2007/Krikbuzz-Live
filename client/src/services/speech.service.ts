export interface SpeechVoiceOption {
  uri: string;
  name: string;
  lang: string;
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

export function getEnglishVoices(): SpeechVoiceOption[] {
  if (!isSpeechSupported()) return [];
  const all = window.speechSynthesis.getVoices();
  const english = all.filter((v) => v.lang.toLowerCase().startsWith("en"));

  // Prefer Indian English (en-IN) first, then natural/Google voices, then alphabetical
  english.sort((a, b) => {
    const aIn = a.lang.toLowerCase().startsWith("en-in") ? 0 : 1;
    const bIn = b.lang.toLowerCase().startsWith("en-in") ? 0 : 1;
    if (aIn !== bIn) return aIn - bIn;
    const aGb = a.lang.toLowerCase().startsWith("en-gb") ? 0 : 1;
    const bGb = b.lang.toLowerCase().startsWith("en-gb") ? 0 : 1;
    if (aGb !== bGb) return aGb - bGb;
    return a.name.localeCompare(b.name);
  });

  return english.map((v) => ({
    uri: v.voiceURI,
    name: v.name,
    lang: v.lang,
  }));
}

export function speakText(
  text: string,
  options: {
    voiceURI?: string | null;
    rate?: number;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  },
): boolean {
  if (!isSpeechSupported() || !text.trim()) return false;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-IN";
  utterance.rate = Math.min(1.2, Math.max(0.85, options.rate ?? 1));
  utterance.pitch = 1;

  const voices = window.speechSynthesis.getVoices();
  if (options.voiceURI) {
    const match = voices.find((v) => v.voiceURI === options.voiceURI);
    if (match) {
      utterance.voice = match;
      utterance.lang = match.lang;
    }
  } else {
    const preferred =
      voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (preferred) {
      utterance.voice = preferred;
      utterance.lang = preferred.lang;
    }
  }

  utterance.onstart = () => options.onStart?.();
  utterance.onend = () => options.onEnd?.();
  utterance.onerror = () => options.onError?.();

  window.speechSynthesis.speak(utterance);
  return true;
}

export function cancelSpeech(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
}

export function pauseSpeech(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.pause();
}

export function resumeSpeech(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.resume();
}
