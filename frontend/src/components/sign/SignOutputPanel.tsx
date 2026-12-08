import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Volume2, Play, Square, Copy, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import LanguagePicker from '@/components/translation/LanguagePicker';
import { Segmented, Switch } from '@/components/common/ui';
import { Tip } from '@/components/common/Tip';
import { useDebounce } from '@/hooks/useDebounce';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useSignStore } from '@/store/useSignStore';
import { translateText } from '@/lib/api';
import {
  copyToClipboard,
  speakText,
  stopSpeaking,
  isSpeaking,
  cn,
} from '@/lib/utils';
import { AutoSpeakGate } from '@/features/sign/autoSpeakGate';

type OutputMode = 'text' | 'voice';

interface TranslationState {
  key: string;
  text: string;
  latencyMs: number | null;
  error: string | null;
}

const isRtl = (code: string) => ['ar', 'ur', 'he', 'fa'].includes(code);

export function SignOutputPanel() {
  const transcript = useSignStore((s) => s.transcript);
  const pauseSeq = useSignStore((s) => s.pauseSeq);
  const settings = useSettingsStore();

  const [outputMode, setOutputMode] = useState<OutputMode>('text');
  const [targetLang, setTargetLang] = useState<string>('en');
  const [copied, setCopied] = useState(false);

  // Voice mode state
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingState, setSpeakingState] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const gateRef = useRef(new AutoSpeakGate());
  const voiceSessionIdRef = useRef(0);

  const trimmedTranscript = transcript.trim();
  const debouncedTranscript = useDebounce(trimmedTranscript, 450);
  const debouncedAutoTranscript = useDebounce(trimmedTranscript, 900);

  const requestKey = debouncedTranscript ? `${targetLang}::${debouncedTranscript}` : '';
  const [translationState, setTranslationState] = useState<TranslationState>({
    key: '',
    text: '',
    latencyMs: null,
    error: null,
  });

  // Debounced translation via existing /api/translate (source fixed to 'en')
  useEffect(() => {
    if (!debouncedTranscript) return;

    let cancelled = false;
    const keyForCall = `${targetLang}::${debouncedTranscript}`;

    void translateText(debouncedTranscript, 'en', targetLang)
      .then((res) => {
        if (cancelled) return;
        setTranslationState({
          key: keyForCall,
          text: res.translated_text,
          latencyMs: res.latency_ms ?? null,
          error: null,
        });
      })
      .catch((err: any) => {
        if (cancelled) return;
        const detail = err?.response?.data?.detail;
        const msg =
          typeof detail === 'string'
            ? detail
            : err?.message || 'Translation failed. Please verify backend connection.';
        setTranslationState({
          key: keyForCall,
          text: '',
          latencyMs: null,
          error: msg,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedTranscript, targetLang]);

  const isTranslating = Boolean(requestKey) && translationState.key !== requestKey;
  const translatedText = requestKey && translationState.key === requestKey ? translationState.text : '';
  const textError = requestKey && translationState.key === requestKey ? translationState.error : null;
  const latencyMs = requestKey && translationState.key === requestKey ? translationState.latencyMs : null;

  const speakForLanguage = useCallback(
    async (textToSpeak: string, lang: string, sessionId: number) => {
      if (voiceSessionIdRef.current !== sessionId) return;
      setSpeakingState(true);
      await speakText(textToSpeak, lang, {
        gender: settings.voiceGender,
        persona: settings.voicePersona,
        tone: settings.voiceTone,
        onStart: () => {
          if (voiceSessionIdRef.current === sessionId) setSpeakingState(true);
        },
        onEnd: () => {
          if (voiceSessionIdRef.current === sessionId) setSpeakingState(false);
        },
        onError: () => {
          if (voiceSessionIdRef.current === sessionId) setSpeakingState(false);
        },
      });
    },
    [settings.voiceGender, settings.voicePersona, settings.voiceTone]
  );

  // Stop speech whenever leaving Voice mode or unmounting
  useEffect(() => {
    const gate = gateRef.current;
    if (outputMode !== 'voice') {
      voiceSessionIdRef.current += 1;
      stopSpeaking();
      gate.setInFlight(false);
      return;
    }
    return () => {
      voiceSessionIdRef.current += 1;
      stopSpeaking();
      gate.setInFlight(false);
    };
  }, [outputMode]);

  // Trigger auto-speak on camera pause or after typing settles
  useEffect(() => {
    if (outputMode !== 'voice' || !autoSpeak) return;

    const gate = gateRef.current;
    const decision = gate.evaluate({
      enabled: autoSpeak,
      transcript: debouncedAutoTranscript,
      targetLang,
      isCurrentlySpeaking: isSpeaking(),
    });

    if (!decision.shouldSpeak) return;

    let cancelled = false;
    const sessionId = ++voiceSessionIdRef.current;
    gate.setInFlight(true);

    const runAutoSpeak = async () => {
      try {
        let speechPayload = decision.textToSpeak;
        if (targetLang !== 'en') {
          const res = await translateText(decision.textToSpeak, 'en', targetLang);
          if (cancelled || voiceSessionIdRef.current !== sessionId || isSpeaking()) {
            gate.setInFlight(false);
            return;
          }
          speechPayload = res.translated_text;
        }

        if (
          cancelled ||
          voiceSessionIdRef.current !== sessionId ||
          !speechPayload.trim() ||
          isSpeaking()
        ) {
          gate.setInFlight(false);
          return;
        }

        setVoiceError(null);
        gate.markSpoken(decision.normalizedFullText, targetLang);
        await speakForLanguage(speechPayload, targetLang, sessionId);
      } catch (err: any) {
        gate.setInFlight(false);
        if (!cancelled && voiceSessionIdRef.current === sessionId) {
          setSpeakingState(false);
          const detail = err?.response?.data?.detail;
          setVoiceError(
            typeof detail === 'string'
              ? detail
              : err?.message || 'Could not translate text for speech.'
          );
        }
      }
    };

    void runAutoSpeak();

    return () => {
      cancelled = true;
      gate.setInFlight(false);
    };
  }, [autoSpeak, debouncedAutoTranscript, outputMode, pauseSeq, speakForLanguage, targetLang]);

  const handleModeChange = (nextMode: OutputMode) => {
    if (nextMode !== 'voice') {
      voiceSessionIdRef.current += 1;
      gateRef.current.setInFlight(false);
      stopSpeaking();
      setSpeakingState(false);
      setVoiceError(null);
    }
    setOutputMode(nextMode);
  };

  const handleLanguageChange = (lang: string) => {
    voiceSessionIdRef.current += 1;
    gateRef.current.setInFlight(false);
    stopSpeaking();
    setSpeakingState(false);
    setVoiceError(null);
    setTargetLang(lang);
  };

  const handleCopy = async () => {
    if (!translatedText.trim()) return;
    try {
      await copyToClipboard(translatedText);
      setCopied(true);
      toast.success('Translation copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Could not copy translation');
    }
  };

  const handlePlayVoice = async () => {
    if (!trimmedTranscript) return;
    const sessionId = ++voiceSessionIdRef.current;
    gateRef.current.setInFlight(false);
    setVoiceError(null);
    stopSpeaking();
    setSpeakingState(true);

    try {
      let textToSpeak = trimmedTranscript;
      if (targetLang !== 'en') {
        if (translatedText && translationState.key === `${targetLang}::${trimmedTranscript}`) {
          textToSpeak = translatedText;
        } else {
          const res = await translateText(trimmedTranscript, 'en', targetLang);
          if (voiceSessionIdRef.current !== sessionId) return;
          textToSpeak = res.translated_text;
          setTranslationState({
            key: `${targetLang}::${trimmedTranscript}`,
            text: res.translated_text,
            latencyMs: res.latency_ms ?? null,
            error: null,
          });
        }
      }
      if (voiceSessionIdRef.current !== sessionId) return;
      await speakForLanguage(textToSpeak, targetLang, sessionId);
    } catch (err: any) {
      if (voiceSessionIdRef.current !== sessionId) return;
      setSpeakingState(false);
      const detail = err?.response?.data?.detail;
      const msg =
        typeof detail === 'string'
          ? detail
          : err?.message || 'Translation service unavailable for voice output.';
      setVoiceError(msg);
      toast.error(msg);
    }
  };

  const handleStopVoice = () => {
    voiceSessionIdRef.current += 1;
    gateRef.current.setInFlight(false);
    stopSpeaking();
    setSpeakingState(false);
  };

  const handleAutoSpeakChange = (checked: boolean) => {
    if (checked) {
      gateRef.current.syncBaseline(transcript, targetLang);
    } else {
      gateRef.current.setInFlight(false);
    }
    setAutoSpeak(checked);
  };

  const isCurrentlySpeaking = outputMode === 'voice' && speakingState;
  const iconButton =
    'grid size-10 shrink-0 cursor-pointer place-items-center rounded-full opacity-80 transition-[background-color,opacity,transform] hover:bg-foreground/10 hover:opacity-100 active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:opacity-35';

  return (
    <section
      aria-label="Sign translation output"
      className="flex min-h-[220px] flex-col overflow-hidden panel reply"
    >
      {/* Top toolbar: Target LanguagePicker + Text|Voice Segmented + Copy */}
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 pt-3 sm:px-5 sm:pt-0">
        <LanguagePicker value={targetLang} onChange={handleLanguageChange} />

        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            label="Output mode"
            size="sm"
            value={outputMode}
            onChange={handleModeChange}
            options={[
              { value: 'text', label: 'Text', icon: FileText },
              { value: 'voice', label: 'Voice', icon: Volume2 },
            ]}
          />

          {outputMode === 'text' && (
            <Tip label={copied ? 'Copied!' : 'Copy translation'}>
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!translatedText.trim()}
                className={iconButton}
                aria-label="Copy translation"
              >
                {copied ? (
                  <Check className="size-4.5 animate-in zoom-in-50" />
                ) : (
                  <Copy className="size-4.5" />
                )}
              </button>
            </Tip>
          )}
        </div>
      </div>

      {/* Mode Body */}
      {outputMode === 'text' ? (
        <>
          <div
            className="flex-1 select-text whitespace-pre-wrap px-5 py-3 text-2xl font-semibold leading-snug sm:text-3xl sm:leading-snug"
            dir={isRtl(targetLang) ? 'rtl' : 'ltr'}
            aria-live="polite"
            aria-busy={isTranslating}
          >
            {isTranslating && !translatedText ? (
              <div className="space-y-3 pt-1" aria-hidden>
                <div className="h-6 w-3/4 animate-pulse rounded-full bg-current opacity-20" />
                <div className="h-6 w-1/2 animate-pulse rounded-full bg-current opacity-20" />
              </div>
            ) : textError ? (
              <div
                role="alert"
                className="rounded-xl bg-rose-soft p-4 text-sm font-medium leading-relaxed text-rose"
              >
                <p className="font-bold">Could not translate</p>
                <p className="mt-1 font-normal">{textError}</p>
              </div>
            ) : translatedText ? (
              <p className={cn(isTranslating && 'opacity-50 transition-opacity')}>
                {translatedText}
              </p>
            ) : (
              <p className="select-none font-medium opacity-75">
                Translation will appear here...
              </p>
            )}
          </div>

          <div className="flex min-h-11 items-center gap-4 px-5 pb-3 text-xs opacity-80">
            {isTranslating ? (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Loader2 className="size-3.5 animate-spin" />
                Translating
              </span>
            ) : (
              latencyMs !== null &&
              translatedText && (
                <span className="tabular-nums">{Math.round(latencyMs)} ms</span>
              )
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-1 flex-col justify-between gap-4 px-5 py-3">
            {/* Voice controls row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handlePlayVoice()}
                  disabled={!trimmedTranscript}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-card px-4 text-sm font-semibold text-foreground shadow-soft transition-[filter,transform] hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="size-3.5 fill-current text-primary" />
                  <span>Play</span>
                </button>

                <button
                  type="button"
                  onClick={handleStopVoice}
                  disabled={!isCurrentlySpeaking}
                  className={cn(
                    'inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-card px-4 text-sm font-semibold shadow-soft transition-[filter,transform] hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
                    isCurrentlySpeaking ? 'text-rose' : 'text-foreground'
                  )}
                >
                  <Square className="size-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              </div>

              <div className="inline-flex items-center gap-3 rounded-full bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-soft">
                <span>Speak automatically</span>
                <Switch
                  checked={autoSpeak}
                  onChange={handleAutoSpeakChange}
                  label="Speak automatically"
                />
              </div>
            </div>

            {/* Spoken text preview / error */}
            <div
              className="text-xl font-semibold leading-snug sm:text-2xl sm:leading-snug"
              dir={isRtl(targetLang) ? 'rtl' : 'ltr'}
              aria-live="polite"
            >
              {voiceError || textError ? (
                <div
                  role="alert"
                  className="rounded-xl bg-rose-soft p-4 text-sm font-medium leading-relaxed text-rose"
                >
                  <p className="font-bold">Could not prepare speech</p>
                  <p className="mt-1 font-normal">{voiceError ?? textError}</p>
                </div>
              ) : isTranslating && targetLang !== 'en' && !translatedText ? (
                <span className="inline-flex items-center gap-2 text-base font-medium opacity-80">
                  <Loader2 className="size-4 animate-spin" />
                  Translating for speech...
                </span>
              ) : targetLang === 'en' ? (
                trimmedTranscript ? (
                  <p>{trimmedTranscript}</p>
                ) : (
                  <p className="select-none font-medium opacity-75">
                    Sign or type words to hear them spoken...
                  </p>
                )
              ) : translatedText ? (
                <p>{translatedText}</p>
              ) : (
                <p className="select-none font-medium opacity-75">
                  Sign or type words to translate and speak...
                </p>
              )}
            </div>
          </div>

          <div className="flex min-h-10 items-center justify-between gap-3 px-5 pb-3 text-xs opacity-80">
            <span>
              {isCurrentlySpeaking
                ? 'Speaking...'
                : autoSpeak
                ? 'Auto-speak active (speaks new text after a pause)'
                : 'Press Play to speak in the chosen language'}
            </span>
          </div>
        </>
      )}
    </section>
  );
}
