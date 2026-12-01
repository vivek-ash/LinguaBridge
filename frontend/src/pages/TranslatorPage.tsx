import { useState, useCallback, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  ArrowRightLeft, Copy, Check, Volume2, VolumeX, Trash2, Loader2,
  Mic, Upload, FileText, MessageSquare, Square,
  Download, ArrowRight, BookOpen,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslationStore } from '@/store/useTranslationStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useDebounce } from '@/hooks/useDebounce';
import LanguagePicker from '@/components/translation/LanguagePicker';
import { translateText, detectLanguage, translateDocument, parseDocument, exportDocument, saveHistory } from '@/lib/api';
import { copyToClipboard, speakText, stopSpeaking, isSpeaking, cn } from '@/lib/utils';
import { PageHeader, Segmented, languageName } from '@/components/common/ui';
import { Tip } from '@/components/common/Tip';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';

type Tab = 'text' | 'voice' | 'conversation' | 'documents';

export default function TranslatorPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState<Tab>('text');

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: 'text', label: t('translator.textTab') || 'Text', icon: FileText },
    { key: 'voice', label: t('translator.voiceTab') || 'Voice', icon: Mic },
    { key: 'conversation', label: t('translator.conversationTab') || 'Conversation', icon: MessageSquare },
    { key: 'documents', label: t('translator.documentsTab') || 'Documents', icon: Upload },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <PageHeader
          title="Translation Studio"
          description="Type, talk or drop in a document."
        >
          <Segmented
            label="Translation mode"
            value={activeTab}
            onChange={setActiveTab}
            options={tabs.map(({ key, label, icon }) => ({ value: key, label, icon }))}
          />
        </PageHeader>
      </div>

      <ErrorBoundary>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeTab === 'text' && <TextTranslation />}
          {activeTab === 'voice' && <VoiceTranslation />}
          {activeTab === 'conversation' && <ConversationMode />}
          {activeTab === 'documents' && <DocumentTranslation />}
        </motion.div>
      </ErrorBoundary>
    </div>
  );
}

/* ─── QUICK TARGET LANGUAGES (Featuring Punjabi First) ─────────────────── */
const QUICK_LANGS = [
  { code: 'pa', label: 'ਪੰਜਾਬੀ' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'ta', label: 'Tamil' },
  { code: 'bn', label: 'Bengali' },
  { code: 'ar', label: 'Arabic' },
  { code: 'ja', label: 'Japanese' },
];

/* ─── TEXT TRANSLATION ────────────────────────────────────────────────── */
function TextTranslation() {
  const { t } = useTranslation();
  const store = useTranslationStore();
  const settings = useSettingsStore();
  const debouncedText = useDebounce(store.sourceText, 450);
  const [copied, setCopied] = useState(false);
  const [isSpeakingSource, setIsSpeakingSource] = useState(false);
  const [isSpeakingTarget, setIsSpeakingTarget] = useState(false);

  // Auto-translate on debounced text change
  useEffect(() => {
    if (!debouncedText.trim()) {
      store.setTargetText('');
      store.setError(null);
      store.setDetectedLang(null, null);
      store.setDetectedTone(null);
      return;
    }

    let cancelled = false;
    const doTranslate = async () => {
      store.setTranslating(true);
      store.setError(null);
      try {
        const result = await translateText(debouncedText, store.sourceLang, store.targetLang, store.tone);
        if (!cancelled) {
          store.setResult(result.translated_text, result.alternatives, result.latency_ms);
          if (result.detected_lang) {
            store.setDetectedLang(result.detected_lang, result.confidence);
          }
          if (result.detected_tone) {
            store.setDetectedTone(result.detected_tone);
          }
          // Auto-save to history (fire-and-forget)
          saveHistory({
            source_text: debouncedText,
            target_text: result.translated_text,
            source_lang: store.sourceLang,
            target_lang: store.targetLang,
          }).catch(() => {});
        }
      } catch (err: any) {
        if (!cancelled) {
          const detail = err?.response?.data?.detail;
          const msg = typeof detail === 'string' ? detail : err?.message || 'Translation failed. Please verify backend connection.';
          store.setError(msg);
        }
      }
    };
    doTranslate();
    return () => { cancelled = true; };
  }, [debouncedText, store.sourceLang, store.targetLang, store.tone]);

  const handleCopy = async () => {
    if (!store.targetText) return;
    await copyToClipboard(store.targetText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success('Translated text copied to clipboard!');
  };

  const handleSpeakSource = () => {
    if (!store.sourceText) return;
    if (isSpeakingSource || isSpeaking()) {
      stopSpeaking();
      setIsSpeakingSource(false);
      return;
    }
    setIsSpeakingSource(true);
    speakText(store.sourceText, store.sourceLang, {
      gender: settings.voiceGender,
      persona: settings.voicePersona,
      tone: settings.voiceTone,
      onStart: () => setIsSpeakingSource(true),
      onEnd: () => setIsSpeakingSource(false),
      onError: () => setIsSpeakingSource(false),
    });
  };

  const handleSpeakTarget = () => {
    if (!store.targetText) return;
    if (isSpeakingTarget || isSpeaking()) {
      stopSpeaking();
      setIsSpeakingTarget(false);
      return;
    }
    setIsSpeakingTarget(true);
    speakText(store.targetText, store.targetLang, {
      gender: settings.voiceGender,
      persona: settings.voicePersona,
      tone: settings.voiceTone,
      onStart: () => setIsSpeakingTarget(true),
      onEnd: () => setIsSpeakingTarget(false),
      onError: () => setIsSpeakingTarget(false),
    });
  };

  const isRtl = (code: string) => ['ar', 'ur', 'he', 'fa'].includes(code);
  const iconButton =
    'grid size-10 shrink-0 cursor-pointer place-items-center rounded-full opacity-80 transition-[background-color,opacity] hover:bg-foreground/10 hover:opacity-100 active:scale-[0.96]';

  return (
    <div className="space-y-4">
      {/* Workbench: one surface, two panes */}
      <div className="relative grid overflow-hidden panel ring-2 ring-transparent transition-shadow focus-within:ring-primary/50 md:grid-cols-2">
        {/* Source */}
        <div className="flex min-h-[260px] flex-col md:min-h-[clamp(320px,calc(100dvh-23rem),640px)]">
          <div className="flex min-h-16 items-center justify-between gap-3 px-4 sm:px-5 md:pr-10">
            <LanguagePicker
              value={store.sourceLang}
              onChange={store.setSourceLang}
              showAutoDetect
              detectedLang={store.detectedLang}
              confidence={store.confidence}
            />
            {store.sourceText && (
              <div className="flex items-center">
                <Tip label="Listen to original">
                  <button onClick={handleSpeakSource} className={iconButton} aria-label="Listen to original">
                    {isSpeakingSource ? <VolumeX className="size-4.5" /> : <Volume2 className="size-4.5" />}
                  </button>
                </Tip>
                <Tip label="Clear text">
                  <button onClick={store.clear} className={iconButton} aria-label="Clear text">
                    <Trash2 className="size-4.5" />
                  </button>
                </Tip>
              </div>
            )}
          </div>

          <textarea
            value={store.sourceText}
            onChange={(e) => store.setSourceText(e.target.value)}
            placeholder={t('translator.sourcePlaceholder')}
            className="w-full flex-1 resize-none bg-transparent px-5 py-3 text-2xl font-medium leading-snug text-foreground outline-none placeholder:text-muted-foreground sm:text-3xl sm:leading-snug"
            dir={isRtl(store.sourceLang) ? 'rtl' : 'ltr'}
            aria-label="Source text"
          />

          <div className="flex min-h-12 items-center px-5 pb-2 text-sm text-muted-foreground">
            <span className={cn('tabular-nums', store.sourceText.length > 5000 && 'font-semibold text-destructive')}>
              {store.sourceText.length.toLocaleString()} / 5,000
            </span>
          </div>
        </div>

        {/* Swap: sits on the seam between the panes */}
        <div className="relative z-10 flex h-0 items-center justify-center md:absolute md:left-1/2 md:top-8 md:h-auto md:-translate-x-1/2 md:-translate-y-1/2">
          <button
            onClick={store.swapLanguages}
            className="group grid size-11 cursor-pointer place-items-center rounded-full border border-border bg-card text-foreground transition-colors hover:border-primary hover:text-primary active:scale-[0.96]"
            aria-label="Swap languages"
            title="Swap source and target languages"
          >
            <ArrowRightLeft className="size-4.5 rotate-90 transition-transform duration-300 group-hover:rotate-[270deg] md:rotate-0 md:group-hover:rotate-180" />
          </button>
        </div>

        {/* Target */}
        <div className="flex min-h-[260px] flex-col reply md:min-h-[clamp(320px,calc(100dvh-23rem),640px)]">
          <div className="flex min-h-16 items-center justify-between gap-3 px-4 pt-2 sm:px-5 md:pl-10 md:pt-0">
            <LanguagePicker value={store.targetLang} onChange={store.setTargetLang} />
            {store.targetText && (
              <div className="flex items-center">
                <Tip label="Listen to translation">
                  <button onClick={handleSpeakTarget} className={iconButton} aria-label="Listen to translation">
                    {isSpeakingTarget ? <VolumeX className="size-4.5" /> : <Volume2 className="size-4.5" />}
                  </button>
                </Tip>
                <Tip label="Copy translation">
                  <button onClick={handleCopy} className={iconButton} aria-label="Copy translation">
                    {copied ? <Check className="size-4.5 animate-in zoom-in-50" /> : <Copy className="size-4.5" />}
                  </button>
                </Tip>
              </div>
            )}
          </div>

          <div
            className="flex-1 select-text whitespace-pre-wrap px-5 py-3 text-2xl font-semibold leading-snug sm:text-3xl sm:leading-snug md:pl-10"
            dir={isRtl(store.targetLang) ? 'rtl' : 'ltr'}
            aria-live="polite"
            aria-busy={store.isTranslating}
          >
            {store.isTranslating && !store.targetText ? (
              <div className="space-y-3 pt-2" aria-hidden>
                <div className="h-6 w-4/5 animate-pulse rounded-full bg-current opacity-20" />
                <div className="h-6 w-full animate-pulse rounded-full bg-current opacity-20" />
                <div className="h-6 w-2/3 animate-pulse rounded-full bg-current opacity-20" />
              </div>
            ) : store.error ? (
              <div role="alert" className="rounded-xl bg-rose-soft p-4 text-sm font-medium leading-relaxed text-rose">
                <p className="font-bold">Could not translate</p>
                <p className="mt-1 font-normal">{store.error}</p>
              </div>
            ) : store.targetText ? (
              <motion.p
                key={store.targetText}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: store.isTranslating ? 0.5 : 1, y: 0 }}
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              >
                {store.targetText}
              </motion.p>
            ) : (
              <p className="select-none font-medium opacity-75">{t('translator.targetPlaceholder')}</p>
            )}
          </div>

          <div className="flex min-h-12 flex-wrap items-center gap-x-4 px-5 pb-2 text-sm md:pl-10">
            {store.isTranslating ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin" /> Translating
              </span>
            ) : (
              store.targetText && (
                <>
                  {store.latencyMs !== null && <span className="tabular-nums">{Math.round(store.latencyMs)} ms</span>}
                  {store.detectedTone && store.detectedTone !== 'neutral' && (
                    <span>Detected tone: {store.detectedTone === 'formal' ? 'respectful' : 'friendly'}</span>
                  )}
                </>
              )
            )}
          </div>
        </div>
      </div>

      {/* Tone and quick targets */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <Segmented
          label="Tone"
          size="sm"
          value={store.tone}
          onChange={store.setTone}
          options={[
            { value: 'neutral', label: 'Natural' },
            { value: 'formal', label: 'Formal (ਤੁਸੀਂ / आप)' },
            { value: 'casual', label: 'Casual (ਤੂੰ / तुम)' },
          ]}
          className="self-start"
        />
        <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] lg:pb-0" role="group" aria-label="Quick target languages">
          {QUICK_LANGS.slice(0, 6).map((l) => (
            <button
              key={l.code}
              onClick={() => store.setTargetLang(l.code)}
              aria-pressed={store.targetLang === l.code}
              className={cn(
                'shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors active:scale-[0.98]',
                store.targetLang === l.code
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-transparent bg-card text-foreground hover:border-foreground/30'
              )}
            >
              {l.label}
            </button>
          ))}
        </div>
      </div>

      {/* Alternatives */}
      {store.alternatives.length > 0 && (
        <div className="animate-rise panel p-5">
          <h2 className="text-sm font-bold text-foreground">Other ways to say it</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {store.alternatives.map((alt, i) => (
              <button
                key={i}
                onClick={() => store.setTargetText(alt)}
                className="cursor-pointer rounded-xl bg-muted px-4 py-2 text-left text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                {alt}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── BCP47 SPEECH MAPPING FOR REAL-TIME VOICE ────────────────────────── */
const BCP47_SPEECH_MAP: Record<string, string> = {
  pa: 'pa-IN',
  hi: 'hi-IN',
  en: 'en-IN',
  ta: 'ta-IN',
  te: 'te-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  ur: 'ur-IN',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-PT',
  ru: 'ru-RU',
  zh: 'zh-CN',
  ja: 'ja-JP',
  ko: 'ko-KR',
  ar: 'ar-SA',
};

/* ─── VOICE TRANSLATION ──────────────────────────────────────────────── */
function VoiceTranslation() {
  const { t } = useTranslation();
  const settings = useSettingsStore();
  const [sourceLang, setSourceLang] = useState('auto');
  const [targetLang, setTargetLang] = useState('pa'); // Default target Punjabi for instant regional voice
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [detectedConfidence, setDetectedConfidence] = useState<number | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isSpeakingState, setIsSpeakingState] = useState(false);

  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [detectedTone, setDetectedTone] = useState<string>('neutral');

  const [autoSpeak, setAutoSpeak] = useState(true);
  const [toneMode, setToneMode] = useState<'indian' | 'native'>('indian');
  const [speechRate, setSpeechRate] = useState(0.95);
  const [statusMessage, setStatusMessage] = useState('Click microphone to speak in Punjabi, Hindi, or English');
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [copiedOriginal, setCopiedOriginal] = useState(false);
  const [copiedTranslated, setCopiedTranslated] = useState(false);

  const recognitionRef = useRef<any>(null);
  const isProcessingRef = useRef(false);
  const lastVoiceSpokenRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });

  useEffect(() => {
    return () => {
      stopSpeaking();
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch {}
      }
    };
  }, []);

  const swapVoiceLanguages = () => {
    const newSource = targetLang;
    const newTarget = sourceLang === 'auto' ? (detectedLang || 'en') : sourceLang;
    setSourceLang(newSource);
    setTargetLang(newTarget);
    if (translatedText && transcript) {
      const prevOrig = transcript;
      setTranscript(translatedText);
      setTranslatedText(prevOrig);
    }
  };

  const processSpokenSpeech = async (spokenText: string) => {
    const cleanText = spokenText?.trim();
    if (!cleanText || isProcessingRef.current) return;

    const now = Date.now();
    if (cleanText === lastVoiceSpokenRef.current.text && now - lastVoiceSpokenRef.current.time < 2200) {
      return; // Skip duplicate speech processing
    }
    lastVoiceSpokenRef.current = { text: cleanText, time: now };

    isProcessingRef.current = true;
    setIsTranslating(true);
    setTranscript(cleanText);
    setInterimText('');
    setStatusMessage('Translating with AI ML model...');

    try {
      let actualSource = sourceLang;
      if (sourceLang === 'auto') {
        const detectRes = await detectLanguage(spokenText);
        actualSource = detectRes.language || 'en';
        setDetectedLang(detectRes.language);
        setDetectedConfidence(detectRes.confidence);
      } else {
        setDetectedLang(sourceLang);
        setDetectedConfidence(1.0);
      }

      const start = performance.now();
      const res = await translateText(spokenText, actualSource, targetLang);
      const elapsed = Math.round(performance.now() - start);
      setLatencyMs(res.latency_ms || elapsed);
      setTranslatedText(res.translated_text);
      setDetectedTone(res.detected_tone || 'neutral');

      saveHistory({
        source_text: spokenText,
        target_text: res.translated_text,
        source_lang: actualSource,
        target_lang: targetLang,
      }).catch(() => {});

      if (autoSpeak && res.translated_text) {
        setStatusMessage(
          toneMode === 'indian'
            ? '🔊 Speaking with Natural Indian Tone...'
            : '🔊 Speaking in Target Language...'
        );
        setIsSpeakingState(true);
        await speakText(res.translated_text, targetLang, {
          tone: toneMode,
          rate: speechRate,
          gender: settings.voiceGender,
          persona: settings.voicePersona,
          onStart: () => setIsSpeakingState(true),
          onEnd: () => {
            setIsSpeakingState(false);
            setStatusMessage('Ready. Click microphone to speak again');
          },
          onError: () => {
            setIsSpeakingState(false);
            setStatusMessage('Ready. Click microphone to speak again');
          },
        });
      } else {
        setStatusMessage('Ready. Click microphone to speak again');
      }
    } catch (err: any) {
      toast.error('Voice translation failed: ' + (err.message || 'Network error'));
      setStatusMessage('Translation failed. Click to try again');
    } finally {
      setIsTranslating(false);
      isProcessingRef.current = false;
    }
  };

  const startListening = () => {
    stopSpeaking();
    setIsSpeakingState(false);

    const SpeechRecognition =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) {
      toast.error('Web Speech API is not supported in this browser.');
      return;
    }

    try {
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch {}
      }

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      const locale =
        sourceLang !== 'auto'
          ? BCP47_SPEECH_MAP[sourceLang] || sourceLang
          : (navigator.language || 'pa-IN');
      recognition.lang = locale;

      recognition.onstart = () => {
        setIsRecording(true);
        setInterimText('');
        setStatusMessage('Listening... speak now in Punjabi, Hindi, or English');
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let finalStr = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalStr += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }

        if (interim) setInterimText(interim);
        if (finalStr.trim()) {
          try { recognition.abort(); } catch { try { recognition.stop(); } catch {} }
          setInterimText('');
          processSpokenSpeech(finalStr.trim());
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error !== 'no-speech') {
          console.warn('Speech recognition warning:', event.error);
        }
        setIsRecording(false);
        if (!isProcessingRef.current) {
          setStatusMessage('Click microphone to speak');
        }
      };

      recognition.onend = () => {
        setIsRecording(false);
        if (!isProcessingRef.current && !isTranslating) {
          setStatusMessage('Click microphone to speak');
        }
      };

      recognition.start();
    } catch (err: any) {
      toast.error('Could not access microphone: ' + (err.message || ''));
      setIsRecording(false);
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
    }
    setIsRecording(false);
    if (interimText.trim() && !isProcessingRef.current) {
      const pending = interimText.trim();
      setInterimText('');
      processSpokenSpeech(pending);
    }
  };

  const handleTogglePlayTranslation = () => {
    if (!translatedText) return;
    if (isSpeakingState || isSpeaking()) {
      stopSpeaking();
      setIsSpeakingState(false);
      return;
    }
    setIsSpeakingState(true);
    speakText(translatedText, targetLang, {
      tone: toneMode,
      rate: speechRate,
      gender: settings.voiceGender,
      persona: settings.voicePersona,
      onStart: () => setIsSpeakingState(true),
      onEnd: () => setIsSpeakingState(false),
      onError: () => setIsSpeakingState(false),
    });
  };

  return (
    <div className="space-y-4">
      <div className="relative grid gap-4 lg:grid-cols-2">
        {/* What you say */}
        <div className="flex min-h-[420px] flex-col rounded-3xl bg-primary-surface p-5 text-primary-surface-foreground sm:p-7 lg:min-h-[clamp(400px,calc(100dvh-20rem),640px)]">
          <div>
            <span className="mb-2 block text-base font-semibold">You speak</span>
            <LanguagePicker
              value={sourceLang}
              onChange={(code) => {
                setSourceLang(code);
                setDetectedLang(null);
              }}
              showAutoDetect={true}
              detectedLang={detectedLang}
              confidence={detectedConfidence}
            />
          </div>

          <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
            <button
              onClick={isRecording ? stopListening : startListening}
              disabled={isTranslating}
              className={cn(
                'grid size-32 cursor-pointer place-items-center rounded-full bg-primary-surface-foreground text-primary-surface transition-transform hover:scale-[1.04] active:scale-95 sm:size-36',
                isTranslating && 'cursor-wait opacity-80',
                isRecording && 'mic-live'
              )}
              aria-label={isRecording ? 'Stop recording' : 'Start speaking'}
            >
              {isTranslating ? (
                <Loader2 className="size-12 animate-spin" />
              ) : isRecording ? (
                <Square className="size-11 fill-current" />
              ) : isSpeakingState ? (
                <Volume2 className="size-12" />
              ) : (
                <Mic className="size-12" strokeWidth={1.75} />
              )}
            </button>

            <p className="mt-6 max-w-[26ch] text-xl font-semibold leading-snug" role="status">
              {statusMessage}
            </p>

            {/* Equalizer: only while audio is moving in either direction */}
            <div className="mt-3 flex h-8 items-center gap-1" aria-hidden>
              {(isRecording || isSpeakingState) &&
                Array.from({ length: 20 }).map((_, i) => (
                  <span key={i} className={cn(`soundwave-bar-${(i % 4) + 1}`, 'w-1 rounded-full bg-current')} />
                ))}
            </div>
            {interimText && <p className="mt-2 max-w-lg text-lg">{interimText}...</p>}
          </div>

          {transcript && (
            <div>
              <p className="text-sm font-semibold">
                You said{detectedLang ? ` (${languageName(detectedLang)})` : ''}
              </p>
              <p className="mt-1 text-xl font-semibold leading-snug">{transcript}</p>
            </div>
          )}
        </div>

        <button
          onClick={swapVoiceLanguages}
          className="absolute left-1/2 top-1/2 z-10 hidden size-12 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-card text-foreground shadow-float transition-colors hover:text-primary active:scale-[0.96] lg:grid"
          title="Swap languages"
          aria-label="Swap languages"
        >
          <ArrowRightLeft className="size-5" />
        </button>

        {/* What they hear */}
        <div className="reply flex min-h-[300px] flex-col rounded-3xl p-5 sm:p-7">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <span className="mb-2 block text-base font-semibold">They hear</span>
              <LanguagePicker value={targetLang} onChange={setTargetLang} showAutoDetect={false} />
            </div>
            <button
              onClick={swapVoiceLanguages}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-card text-foreground active:scale-[0.96] lg:hidden"
              aria-label="Swap languages"
            >
              <ArrowRightLeft className="size-4.5 rotate-90" />
            </button>
          </div>

          <div className="flex flex-1 flex-col justify-center py-6">
            {translatedText ? (
              <motion.p
                key={translatedText}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="text-3xl font-bold leading-snug sm:text-4xl sm:leading-snug"
              >
                {translatedText}
              </motion.p>
            ) : (
              <p className="max-w-[22ch] text-2xl font-semibold leading-snug opacity-75 sm:text-3xl sm:leading-snug">
                Your words in {languageName(targetLang)} will appear here.
              </p>
            )}
          </div>

          {translatedText && (
            <div className="flex items-center justify-between gap-3">
              <button
                onClick={handleTogglePlayTranslation}
                className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-card px-5 text-base font-semibold text-foreground transition-colors hover:text-primary active:scale-[0.98]"
              >
                {isSpeakingState ? <Square className="size-4 fill-current" /> : <Volume2 className="size-4.5" />}
                {isSpeakingState ? 'Stop' : 'Listen again'}
              </button>
              {latencyMs && <span className="text-sm tabular-nums">{latencyMs} ms</span>}
            </div>
          )}
        </div>
      </div>

      <div className="panel">
        {/* Options */}
        <div className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-foreground">Voice</span>
            <Segmented
              label="Voice cadence"
              size="sm"
              value={toneMode}
              onChange={setToneMode}
              options={[
                { value: 'indian', label: 'Indian cadence' },
                { value: 'native', label: 'Global accent' },
              ]}
            />
          </div>
          <label className="flex cursor-pointer select-none items-center gap-2.5 text-sm font-semibold text-foreground">
            <input
              type="checkbox"
              checked={autoSpeak}
              onChange={(e) => setAutoSpeak(e.target.checked)}
              className="size-4 cursor-pointer accent-primary"
            />
            Speak translations automatically
          </label>
        </div>
      </div>
    </div>
  );
}

/* ─── CONVERSATION MODE ──────────────────────────────────────────────── */
interface ConvMessage {
  text: string;
  translated: string;
  lang: string;
  targetLang: string;
  side: 'left' | 'right';
  time: string;
}

function ConversationMode() {
  const settings = useSettingsStore();
  const [messages, setMessages] = useState<ConvMessage[]>([
    {
      text: 'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ ਜੀ, ਤੁਹਾਡਾ ਕੀ ਹਾਲ ਹੈ?',
      translated: 'Greetings! How are you doing today?',
      lang: 'pa',
      targetLang: 'en',
      side: 'left',
      time: '10:14 AM',
    },
    {
      text: "I am doing great, thank you! I'm enjoying learning Punjabi.",
      translated: 'ਮੈਂ ਬਹੁਤ ਵਧੀਆ ਹਾਂ, ਧੰਨਵਾਦ! ਮੈਨੂੰ ਪੰਜਾਬੀ ਸਿੱਖਣ ਦਾ ਆਨੰਦ ਆ ਰਿਹਾ ਹੈ।',
      lang: 'en',
      targetLang: 'pa',
      side: 'right',
      time: '10:15 AM',
    },
  ]);

  const [leftLang, setLeftLang] = useState('pa');
  const [rightLang, setRightLang] = useState('en');
  const [conversationTone, setConversationTone] = useState<'auto' | 'indian' | 'casual' | 'formal' | 'natural'>('auto');
  const [speakerAGender, setSpeakerAGender] = useState<'female' | 'male' | 'auto'>('female');
  const [speakerAPersona, setSpeakerAPersona] = useState<'standard' | 'young' | 'mature'>('standard');
  const [speakerBGender, setSpeakerBGender] = useState<'male' | 'female' | 'auto'>('male');
  const [speakerBPersona, setSpeakerBPersona] = useState<'standard' | 'young' | 'mature'>('standard');
  const [activeSpeaker, setActiveSpeaker] = useState<'left' | 'right' | null>(null);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [interimChat, setInterimChat] = useState('');
  const [isTranslatingChat, setIsTranslatingChat] = useState(false);
  const recognitionRef = useRef<any>(null);
  const isProcessingRef = useRef<boolean>(false);
  const lastConvSpokenRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, interimChat]);

  const handleTogglePlayMessage = (idx: number, translatedText: string, targetLang: string, side: 'left' | 'right') => {
    if (speakingIdx === idx) {
      stopSpeaking();
      setSpeakingIdx(null);
      return;
    }
    stopSpeaking();
    setSpeakingIdx(idx);

    // Speaker A is on left, Speaker B is on right
    const isLeft = side === 'left';
    const effectiveGender = isLeft
      ? (speakerAGender === 'auto' ? settings.voiceGender : speakerAGender)
      : (speakerBGender === 'auto' ? settings.voiceGender : speakerBGender);
    const effectivePersona = isLeft
      ? (speakerAPersona === 'standard' ? settings.voicePersona : speakerAPersona)
      : (speakerBPersona === 'standard' ? settings.voicePersona : speakerBPersona);

    speakText(translatedText, targetLang, {
      tone: conversationTone as any,
      gender: effectiveGender,
      persona: effectivePersona,
      isolateSpeaker: true,
      onStart: () => setSpeakingIdx(idx),
      onEnd: () => setSpeakingIdx(null),
      onError: () => setSpeakingIdx(null),
    });
  };

  const handleCopyMessage = (idx: number, text: string) => {
    copyToClipboard(text);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1800);
    toast.success('Copied to clipboard');
  };

  const startSpeaker = (side: 'left' | 'right') => {
    stopSpeaking();
    setSpeakingIdx(null);

    const SpeechRecognition =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) {
      toast.error('Web Speech API is not supported in this browser.');
      return;
    }

    try {
      if (recognitionRef.current) {
        try { recognitionRef.current.abort(); } catch {}
      }

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      const src = side === 'left' ? leftLang : rightLang;
      recognition.lang = BCP47_SPEECH_MAP[src] || src;

      recognition.onstart = () => {
        setActiveSpeaker(side);
        setInterimChat('');
      };

      recognition.onresult = (event: any) => {
        let finalStr = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) finalStr += event.results[i][0].transcript;
          else setInterimChat(event.results[i][0].transcript);
        }
        if (finalStr.trim()) {
          try { recognition.abort(); } catch { try { recognition.stop(); } catch {} }
          setInterimChat('');
          handleProcessConversation(side, finalStr.trim());
        }
      };

      recognition.onerror = () => {
        setActiveSpeaker(null);
        setInterimChat('');
      };
      recognition.onend = () => setActiveSpeaker(null);
      recognition.start();
    } catch {
      setActiveSpeaker(null);
    }
  };

  const stopSpeaker = () => {
    if (recognitionRef.current) {
      try { recognitionRef.current.abort(); } catch { try { recognitionRef.current.stop(); } catch {} }
    }
    setActiveSpeaker(null);
  };

  const handleProcessConversation = async (side: 'left' | 'right', text: string) => {
    const cleanText = text?.trim();
    if (!cleanText || isProcessingRef.current) return;

    const now = Date.now();
    if (cleanText === lastConvSpokenRef.current.text && now - lastConvSpokenRef.current.time < 2200) {
      return; // Skip duplicate speech processing
    }
    lastConvSpokenRef.current = { text: cleanText, time: now };

    isProcessingRef.current = true;
    setIsTranslatingChat(true);
    setInterimChat('');

    try {
      let src = side === 'left' ? leftLang : rightLang;
      let tgt = side === 'left' ? rightLang : leftLang;

      // Smart script alignment
      const hasGurmukhi = /[\u0A00-\u0A7F]/.test(text);
      const hasDevanagari = /[\u0900-\u097F]/.test(text);
      const isPureLatin = /^[A-Za-z0-9\s.,!?'"()-]+$/.test(text);

      if (src === 'pa' && isPureLatin) {
        src = 'en';
        tgt = 'pa';
      } else if (src === 'en' && (hasGurmukhi || hasDevanagari)) {
        src = hasGurmukhi ? 'pa' : 'hi';
        tgt = 'en';
      }

      const sendTone = conversationTone === 'auto' || conversationTone === 'indian' ? undefined : conversationTone;
      const res = await translateText(text, src, tgt, sendTone);
      const newMsg: ConvMessage = {
        text,
        translated: res.translated_text,
        lang: src,
        targetLang: tgt,
        side,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, newMsg]);

      // Speaker A (left) was speaking: Speaker A's translated speech is spoken aloud to Speaker B.
      // Use Speaker A's gender and persona!
      const isLeft = side === 'left';
      const effectiveGender = isLeft
        ? (speakerAGender === 'auto' ? settings.voiceGender : speakerAGender)
        : (speakerBGender === 'auto' ? settings.voiceGender : speakerBGender);
      const effectivePersona = isLeft
        ? (speakerAPersona === 'standard' ? settings.voicePersona : speakerAPersona)
        : (speakerBPersona === 'standard' ? settings.voicePersona : speakerBPersona);

      const currentIdx = messages.length;
      setSpeakingIdx(currentIdx);
      stopSpeaking();
      await speakText(res.translated_text, tgt, {
        tone: conversationTone as any,
        gender: effectiveGender,
        persona: effectivePersona,
        isolateSpeaker: true,
        onStart: () => setSpeakingIdx(currentIdx),
        onEnd: () => setSpeakingIdx(null),
        onError: () => setSpeakingIdx(null),
      });
    } catch {
      toast.error('Conversation translation failed');
    } finally {
      setIsTranslatingChat(false);
      isProcessingRef.current = false;
    }
  };

  const speakers = [
    {
      side: 'left' as const, name: 'Speaker A', initial: 'A', lang: leftLang, setLang: setLeftLang,
      gender: speakerAGender, setGender: setSpeakerAGender, persona: speakerAPersona, setPersona: setSpeakerAPersona,
      badge: 'bg-marigold text-marigold-foreground', button: 'bg-marigold text-marigold-foreground', genders: ['female', 'male', 'auto'],
    },
    {
      side: 'right' as const, name: 'Speaker B', initial: 'B', lang: rightLang, setLang: setRightLang,
      gender: speakerBGender, setGender: setSpeakerBGender, persona: speakerBPersona, setPersona: setSpeakerBPersona,
      badge: 'bg-primary-surface text-primary-surface-foreground', button: 'bg-primary-surface text-primary-surface-foreground', genders: ['male', 'female', 'auto'],
    },
  ];
  const selectClass =
    'h-9 min-w-0 flex-1 cursor-pointer rounded-lg border border-input bg-card px-2.5 text-sm text-foreground';
  const genderLabels: Record<string, string> = { female: 'Female', male: 'Male', auto: 'Auto' };

  return (
    <div className="space-y-4">
      {/* Speakers */}
      <div className="relative grid gap-3 md:grid-cols-2 md:gap-4">
        {speakers.map((s, i) => (
          <div key={s.side} className={cn('space-y-4 rounded-3xl p-5', i === 0 ? 'bg-marigold-soft md:pr-10' : 'bg-accent md:pl-10')}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="flex items-center gap-2.5 text-sm font-bold text-foreground">
                <span className={cn('grid size-8 place-items-center rounded-full text-sm', s.badge)}>{s.initial}</span>
                {s.name}
              </span>
              <LanguagePicker value={s.lang} onChange={s.setLang} showAutoDetect={false} align={i === 1 ? 'right' : undefined} />
            </div>
            <div className="flex gap-2">
              <select value={s.gender} onChange={(e) => s.setGender(e.target.value as any)} className={selectClass} aria-label={`${s.name} voice gender`}>
                {s.genders.map((g) => (
                  <option key={g} value={g}>{genderLabels[g]}</option>
                ))}
              </select>
              <select value={s.persona} onChange={(e) => s.setPersona(e.target.value as any)} className={selectClass} aria-label={`${s.name} vocal age`}>
                <option value="standard">Natural</option>
                <option value="young">Young</option>
                <option value="mature">Mature</option>
              </select>
            </div>
          </div>
        ))}
        <button
          onClick={() => {
            const temp = leftLang;
            setLeftLang(rightLang);
            setRightLang(temp);
          }}
          className="absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-card text-foreground shadow-float transition-colors hover:text-primary active:scale-[0.96]"
          title="Swap speakers"
          aria-label="Swap speaker languages"
        >
          <ArrowRightLeft className="size-4.5 rotate-90 md:rotate-0" />
        </button>
      </div>

      {/* Conversation */}
      <div className="overflow-hidden panel">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-1 pt-4">
          <span className="text-lg font-bold text-foreground">Conversation</span>
          <Segmented
            label="Tone"
            size="sm"
            value={conversationTone}
            onChange={(v) => setConversationTone(v as any)}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'indian', label: 'Indian' },
              { value: 'casual', label: 'Casual' },
              { value: 'formal', label: 'Formal' },
              { value: 'natural', label: 'Natural' },
            ]}
          />
        </div>

        <div className="h-[clamp(260px,calc(100dvh-37rem),560px)] space-y-4 overflow-y-auto p-5">
          {messages.length === 0 && (
            <p className="grid h-full place-items-center text-center text-sm text-muted-foreground">
              Press a speaker button below and start talking.
            </p>
          )}
          {messages.map((msg, i) => {
            const isLeft = msg.side === 'left';
            const isMsgSpeaking = speakingIdx === i;
            const speaker = speakers[isLeft ? 0 : 1];

            return (
              <div key={i} className={cn('animate-rise flex', isLeft ? 'justify-start' : 'justify-end')}>
                <div
                  className={cn(
                    'max-w-[88%] rounded-3xl px-5 py-4 sm:max-w-[72%]',
                    isLeft ? 'rounded-bl-sm bg-marigold-soft' : 'rounded-br-sm bg-accent',
                    isMsgSpeaking && 'speaking-pulse'
                  )}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className={cn('text-xs font-bold', isLeft ? 'text-marigold-strong' : 'text-accent-foreground')}>
                      {speaker.name} <span className="ml-1 font-normal text-muted-foreground">{msg.time}</span>
                    </span>
                    <span className="-mr-2 flex items-center text-muted-foreground">
                      <button
                        onClick={() => handleCopyMessage(i, `${msg.text}\n${msg.translated}`)}
                        className="grid size-8 cursor-pointer place-items-center rounded-full transition-colors hover:bg-card hover:text-foreground"
                        aria-label="Copy message"
                        title="Copy message"
                      >
                        {copiedIdx === i ? <Check className="size-4 animate-in zoom-in-50 text-mint" /> : <Copy className="size-4" />}
                      </button>
                      <button
                        onClick={() => handleTogglePlayMessage(i, msg.translated, msg.targetLang, msg.side)}
                        className="grid size-8 cursor-pointer place-items-center rounded-full transition-colors hover:bg-card hover:text-foreground"
                        aria-label={isMsgSpeaking ? 'Stop voice' : 'Listen to translation'}
                        title={isMsgSpeaking ? 'Stop voice' : 'Listen to translation'}
                      >
                        {isMsgSpeaking ? <Square className="size-4 fill-current" /> : <Volume2 className="size-4" />}
                      </button>
                    </span>
                  </div>
                  <p className="mt-1 text-xl font-semibold leading-snug text-foreground">{msg.translated}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{msg.text}</p>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* Live transcript */}
        {activeSpeaker && (
          <div className="flex items-center gap-3 border-t border-border bg-muted/50 px-5 py-3 text-sm" role="status">
            <span className="flex items-center gap-0.5 text-primary" aria-hidden>
              <span className="soundwave-bar-1 w-1 rounded-full bg-current" />
              <span className="soundwave-bar-2 w-1 rounded-full bg-current" />
              <span className="soundwave-bar-3 w-1 rounded-full bg-current" />
            </span>
            <span className="shrink-0 font-semibold text-foreground">Speaker {activeSpeaker === 'left' ? 'A' : 'B'}</span>
            <span className="min-w-0 truncate text-muted-foreground">{interimChat || 'Listening'}</span>
          </div>
        )}

        {/* Push to talk */}
        <div className="grid grid-cols-2 gap-3 p-4 pt-2">
          {speakers.map((s) => {
            const live = activeSpeaker === s.side;
            return (
              <button
                key={s.side}
                onClick={() => (live ? stopSpeaker() : startSpeaker(s.side))}
                aria-pressed={live}
                className={cn(
                  'flex h-14 cursor-pointer items-center justify-center gap-2.5 rounded-full text-sm font-bold transition-[filter,transform] active:scale-[0.98]',
                  live ? 'bg-destructive text-destructive-foreground' : cn(s.button, 'hover:brightness-[0.97] dark:hover:brightness-110')
                )}
              >
                {live ? <Square className="size-4.5 fill-current" /> : <Mic className="size-5" />}
                {live ? `Stop ${s.initial}` : s.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ─── DUAL-PANEL DOCUMENT TRANSLATION ────────────────────────────────── */
function DocumentTranslation() {
  const { t } = useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parsedData, setParsedData] = useState<any | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translatedData, setTranslatedData] = useState<any | null>(null);
  const [sourceLang, setSourceLang] = useState<string>('auto');
  const [targetLang, setTargetLang] = useState<string>('pa');
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = async (selected: File) => {
    setFile(selected);
    setTranslatedData(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(selected));

    setParsing(true);
    try {
      const data = await parseDocument(selected);
      setParsedData(data);
      if (data.detected_language?.language) setDetectedLang(data.detected_language.language);
      toast.success(`Loaded ${data.total_pages} page(s)`);
    } catch {
      // Non-fatal
    } finally {
      setParsing(false);
    }
  };

  const handleTranslate = async () => {
    if (!file) return;
    setTranslating(true);
    try {
      const data = await translateDocument(file, sourceLang, targetLang);
      setTranslatedData(data);
      toast.success('Document translation complete!');
    } catch (err: any) {
      toast.error('Document translation error: ' + (err.message || 'Check backend'));
    } finally {
      setTranslating(false);
    }
  };

  const handleExport = async (format: 'docx' | 'pdf' | 'txt') => {
    if (!translatedData || !file) return;
    try {
      const blob = await exportDocument({
        filename: file.name,
        format,
        target_lang: targetLang,
        source_lang: sourceLang === 'auto' ? detectedLang || 'en' : sourceLang,
        pages: translatedData.pages,
        paragraphs: translatedData.paragraphs,
      });

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const baseName = file.name.replace(/\.[^/.]+$/, '');
      a.download = `${baseName}_${targetLang}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      toast.success(`Exported as ${format.toUpperCase()}`);
    } catch (err: any) {
      toast.error('Export failed: ' + (err.message || 'Error exporting file'));
    }
  };

  const renderPages = (pages: any[], pick: (p: any) => string) => (
    <div className="max-h-[560px] flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
      {pages.map((page: any) => (
        <section key={page.page_number}>
          <h3 className="mb-2 text-xs font-semibold text-muted-foreground">Page {page.page_number}</h3>
          <div className="space-y-3 text-[15px] leading-relaxed text-foreground">
            {(page.paragraphs || []).map((p: any, idx: number) => (
              <p key={idx}>{typeof p === 'string' ? p : pick(p)}</p>
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  const skeleton = (label: string) => (
    <div className="flex-1 space-y-3 p-6" role="status" aria-label={label}>
      <p className="pb-2 text-sm font-semibold text-foreground">{label}</p>
      {[92, 100, 84, 96, 60, 100, 88, 72].map((w, i) => (
        <div key={i} className="h-4 animate-pulse rounded-full bg-muted" style={{ width: `${w}%` }} />
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Languages and action */}
      <div className="flex flex-col gap-4 panel p-5 sm:flex-row sm:flex-wrap sm:items-end">
        <div>
          <span className="mb-2 block text-sm font-semibold text-foreground">Document language</span>
          <LanguagePicker value={sourceLang} onChange={setSourceLang} showAutoDetect detectedLang={detectedLang} />
        </div>
        <ArrowRight className="mb-3 hidden size-4 text-muted-foreground sm:block" />
        <div>
          <span className="mb-2 block text-sm font-semibold text-foreground">Translate into</span>
          <LanguagePicker value={targetLang} onChange={setTargetLang} />
        </div>
        <button
          onClick={handleTranslate}
          disabled={!file || translating}
          className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-[filter,transform] hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:ml-auto"
        >
          {translating && <Loader2 className="size-4 animate-spin" />}
          {translating ? 'Translating' : 'Translate document'}
        </button>
      </div>

      {/* Side by side */}
      <div className="grid overflow-hidden panel lg:grid-cols-2">
        {/* Original */}
        <div className="flex min-h-[320px] flex-col lg:min-h-[clamp(380px,calc(100dvh-23rem),640px)]">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
          />
          {!file ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
              }}
              className="group m-3 flex flex-1 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-primary/40 bg-accent/60 p-8 text-center transition-colors hover:border-primary hover:bg-accent"
            >
              <span className="grid size-16 place-items-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:-translate-y-1">
                <Upload className="size-7" strokeWidth={1.75} />
              </span>
              <span className="mt-5 text-2xl font-bold text-foreground">Add a document</span>
              <span className="mt-1 text-base text-muted-foreground">Drop a PDF, DOCX or TXT here, or click to browse</span>
            </button>
          ) : (
            <>
              <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border px-5">
                <span className="flex min-w-0 items-center gap-2.5 text-sm">
                  <FileText className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-bold text-foreground">{file.name}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{(file.size / 1024).toFixed(1)} KB</span>
                </span>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="shrink-0 cursor-pointer rounded-full px-3 py-1.5 text-sm font-semibold text-primary transition-colors hover:bg-accent"
                >
                  Replace
                </button>
              </div>
              {parsing
                ? skeleton('Reading document')
                : parsedData?.pages
                ? renderPages(parsedData.pages, (p) => p.original || p.text || '')
                : (
                  <p className="grid flex-1 place-items-center p-8 text-center text-sm text-muted-foreground">
                    Preview is not available for this file. You can still translate it.
                  </p>
                )}
            </>
          )}
        </div>

        {/* Translation */}
        <div className="flex min-h-[320px] flex-col bg-marigold-soft lg:min-h-[clamp(380px,calc(100dvh-23rem),640px)]">
          {translating ? (
            skeleton('Translating every paragraph')
          ) : !translatedData ? (
            <div className="grid flex-1 place-items-center p-8 text-center">
              <div>
                <BookOpen className="mx-auto size-9 text-marigold-strong" strokeWidth={1.75} />
                <p className="mt-4 text-2xl font-bold text-foreground">The translation appears here</p>
                <p className="mt-1 text-base text-marigold-strong">Paragraphs stay in their original order.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2">
                <span className="text-sm font-bold text-foreground">{languageName(targetLang)}</span>
                <div className="flex items-center gap-1" role="group" aria-label="Download translation">
                  {(['docx', 'pdf', 'txt'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      onClick={() => handleExport(fmt)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-input bg-card px-3 py-1.5 text-xs font-semibold uppercase text-foreground transition-colors hover:border-foreground/40"
                      title={`Download as ${fmt.toUpperCase()}`}
                    >
                      <Download className="size-3.5" />
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
              {renderPages(translatedData.pages || [], (p) => p.translated || p.text || '')}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
