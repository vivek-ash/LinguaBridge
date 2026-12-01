import { useState, useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Moon, Sun, Check, Download, Trash2, Play, Square } from 'lucide-react';
import { useSettingsStore, type AccentTheme, type VoiceTone } from '@/store/useSettingsStore';
import { clearAllHistory, getHistory } from '@/lib/api';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader, Segmented, Switch } from '@/components/common/ui';
import { useEngineStatus } from '@/hooks/useEngineStatus';
import { cn, getVoicesAsync, speakText, stopSpeaking, isVoiceGender } from '@/lib/utils';
import { toast } from 'sonner';

// Ids are stored in saved preferences, so 'teal' stays the id of the default coral.
const ACCENT_OPTIONS: Array<{ id: AccentTheme; name: string; swatch: string }> = [
  { id: 'teal', name: 'Rani pink', swatch: 'oklch(0.58 0.23 358)' },
  { id: 'amber', name: 'Saffron', swatch: 'oklch(0.7 0.14 65)' },
  { id: 'emerald', name: 'Emerald', swatch: 'oklch(0.62 0.13 158)' },
  { id: 'cyan', name: 'Lagoon', swatch: 'oklch(0.64 0.12 220)' },
  { id: 'indigo', name: 'Iris', swatch: 'oklch(0.58 0.19 270)' },
  { id: 'violet', name: 'Amethyst', swatch: 'oklch(0.6 0.19 300)' },
];

export default function SettingsPage() {
  const { t } = useTranslation();
  const engine = useEngineStatus();
  const settings = useSettingsStore();

  // Voice synthesis states (stored in localStorage)
  const [speechRate, setSpeechRate] = useState<number>(() => {
    return parseFloat(localStorage.getItem('lb_speech_rate') || '0.95');
  });
  const [speechPitch, setSpeechPitch] = useState<number>(() => {
    return parseFloat(localStorage.getItem('lb_speech_pitch') || '1.0');
  });
  const [voiceTone, setVoiceTone] = useState<VoiceTone>(() => {
    return (localStorage.getItem('lb_voice_tone') as any) || settings.voiceTone || 'indian';
  });
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => {
    return localStorage.getItem('lb_auto_speak') === 'true';
  });

  // Voice selection & preview states
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoice, setSelectedVoice] = useState<string>(() => {
    return settings.selectedVoice || (typeof window !== 'undefined' ? localStorage.getItem('lb_selected_voice') || '' : '');
  });
  const [isPreviewSpeaking, setIsPreviewSpeaking] = useState<boolean>(false);

  useEffect(() => {
    getVoicesAsync().then((voices) => {
      setAvailableVoices(voices);
      if (!selectedVoice && voices.length > 0) {
        const defaultIndian = voices.find((v) => {
          const n = v.name.toLowerCase();
          const l = v.lang.toLowerCase();
          return l.includes('hi') || l === 'en-in' || n.includes('swara') || n.includes('heera') || n.includes('ravi') || n.includes('punjabi');
        });
        if (defaultIndian) {
          setSelectedVoice(defaultIndian.name);
          localStorage.setItem('lb_selected_voice', defaultIndian.name);
          settings.setSelectedVoice(defaultIndian.name);
        }
      }
    });

    return () => {
      stopSpeaking();
    };
  }, []);

  const handleVoiceChange = (vName: string) => {
    setSelectedVoice(vName);
    localStorage.setItem('lb_selected_voice', vName);
    settings.setSelectedVoice(vName);
    toast.success(`Voice set to ${vName || 'System Default'}`);
  };

  const handleGenderChange = (g: 'female' | 'male' | 'auto') => {
    settings.setVoiceGender(g);
    localStorage.setItem('lb_voice_gender', g);
    if (g !== 'auto' && availableVoices.length > 0) {
      const matching = availableVoices.find(v => isVoiceGender(v, g));
      if (matching) {
        setSelectedVoice(matching.name);
        localStorage.setItem('lb_selected_voice', matching.name);
        settings.setSelectedVoice(matching.name);
      }
    }
    toast.success(`Speaker set to ${g === 'female' ? 'Female' : g === 'male' ? 'Male' : 'Auto'}`);
  };

  const handlePersonaChange = (p: 'standard' | 'young' | 'mature') => {
    settings.setVoicePersona(p);
    localStorage.setItem('lb_voice_persona', p);
    toast.success(`Voice age set to ${p === 'young' ? 'Young' : p === 'mature' ? 'Mature' : 'Natural'}`);
  };

  const handlePreviewVoice = async () => {
    if (isPreviewSpeaking) {
      stopSpeaking();
      setIsPreviewSpeaking(false);
      return;
    }
    setIsPreviewSpeaking(true);
    toast.info(`Playing ${settings.voiceGender} voice preview in Punjabi & English...`);
    await speakText(
      'ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! LinguaBridge ਵਿੱਚ ਤੁਹਾਡਾ ਸਵਾਗਤ ਹੈ। Welcome to LinguaBridge!',
      'pa',
      {
        voiceName: selectedVoice,
        rate: speechRate,
        pitch: speechPitch,
        gender: settings.voiceGender,
        persona: settings.voicePersona,
        tone: voiceTone as any,
        onStart: () => setIsPreviewSpeaking(true),
        onEnd: () => setIsPreviewSpeaking(false),
        onError: () => setIsPreviewSpeaking(false),
      }
    );
  };

  const [showClearModal, setShowClearModal] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const handleSpeechRateChange = (val: number) => {
    setSpeechRate(val);
    localStorage.setItem('lb_speech_rate', val.toString());
  };

  const handleSpeechPitchChange = (val: number) => {
    setSpeechPitch(val);
    localStorage.setItem('lb_speech_pitch', val.toString());
  };

  const handleVoiceToneChange = (val: VoiceTone) => {
    setVoiceTone(val);
    settings.setVoiceTone(val);
    localStorage.setItem('lb_voice_tone', val);
  };

  const handleAutoSpeakChange = (val: boolean) => {
    setAutoSpeak(val);
    localStorage.setItem('lb_auto_speak', val ? 'true' : 'false');
  };

  const handleBackupExport = async () => {
    try {
      const historyData = await getHistory(1, 500);
      const backup = {
        app: 'LinguaBridge',
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        settings: {
          theme: settings.theme,
          uiLanguage: settings.uiLanguage,
          defaultTargetLang: settings.defaultTargetLang,
          autoDetect: settings.autoDetect,
          speechRate,
          speechPitch,
          voiceTone,
          autoSpeak,
        },
        history: historyData.items || [],
      };

      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `linguabridge_backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('App settings & history backup downloaded');
    } catch {
      toast.error('Failed to create backup file');
    }
  };

  const handleClearData = async () => {
    setIsClearing(true);
    try {
      await clearAllHistory();
      setShowClearModal(false);
      toast.success('All history & cached translations cleared');
    } catch {
      toast.error('Failed to clear cache');
    } finally {
      setIsClearing(false);
    }
  };

  const isIndianVoice = (v: SpeechSynthesisVoice) => {
    const l = v.lang.toLowerCase();
    const n = v.name.toLowerCase();
    return (
      l.startsWith('hi') || l === 'en-in' || l.startsWith('pa') ||
      ['swara', 'heera', 'ravi', 'madhur', 'neerja', 'india'].some((k) => n.includes(k))
    );
  };
  const indianVoices = availableVoices.filter(isIndianVoice);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t('nav.settings')} description="How LinguaBridge looks, sounds and stores your work." />

      <div className="mt-6 space-y-4">
        {/* Appearance */}
        <Section title="Appearance" description="Theme, accent colour and accessibility.">
          <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Theme">
            {([
              { id: 'light', name: 'Light', icon: Sun },
              { id: 'dark', name: 'Dark', icon: Moon },
            ] as const).map(({ id, name, icon: Icon }) => {
              const active = settings.theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => settings.setTheme(id)}
                  className={cn(
                    'flex h-16 cursor-pointer items-center gap-3 rounded-xl border px-5 font-semibold transition-colors active:scale-[0.99]',
                    active
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-card text-foreground hover:border-foreground/30'
                  )}
                >
                  <Icon className="size-5" />
                  {name}
                  {active && <Check className="ml-auto size-5" />}
                </button>
              );
            })}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground">Accent colour</h3>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Accent colour">
              {ACCENT_OPTIONS.map((accent) => {
                const active = (settings.accentTheme || 'teal') === accent.id;
                return (
                  <button
                    key={accent.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => settings.setAccentTheme(accent.id)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-2.5 rounded-full border py-2 pl-2.5 pr-4 text-sm font-semibold transition-colors active:scale-[0.98]',
                      active
                        ? 'border-primary bg-accent text-accent-foreground'
                        : 'border-border bg-card text-foreground hover:border-foreground/30'
                    )}
                  >
                    <span className="size-5 rounded-full" style={{ backgroundColor: accent.swatch }} />
                    {accent.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-5">
            <Row title="High contrast" description="Stronger outlines and darker secondary text.">
              <Switch label="High contrast" checked={settings.highContrast} onChange={settings.setHighContrast} />
            </Row>
            <Row title="Reduced motion" description="Turns off animations across the app.">
              <Switch label="Reduced motion" checked={settings.reducedMotion} onChange={settings.setReducedMotion} />
            </Row>
          </div>
        </Section>

        {/* Voice */}
        <Section title="Voice" description="Used whenever a translation is read aloud.">
          <div>
            <label htmlFor="voice-select" className="text-sm font-semibold text-foreground">Voice</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <select
                id="voice-select"
                value={selectedVoice}
                onChange={(e) => handleVoiceChange(e.target.value)}
                className="h-11 min-w-0 flex-1 cursor-pointer rounded-lg border border-input bg-card px-3 text-sm text-foreground"
              >
                <option value="">Choose automatically (recommended)</option>
                {indianVoices.length > 0 && (
                  <optgroup label="Indian voices">
                    {indianVoices.map((v) => (
                      <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="All voices on this device">
                  {availableVoices.map((v) => (
                    <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>
                  ))}
                </optgroup>
              </select>
              <button
                type="button"
                onClick={handlePreviewVoice}
                className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:border-foreground/40 active:scale-[0.98]"
              >
                {isPreviewSpeaking ? <Square className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
                {isPreviewSpeaking ? 'Stop' : 'Preview'}
              </button>
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <Slider
              id="speech-rate" label="Speed" value={speechRate} display={`${speechRate.toFixed(2)}x`}
              min={0.75} max={1.35} onChange={handleSpeechRateChange} low="Gentle" high="Fast"
            />
            <Slider
              id="speech-pitch" label="Pitch" value={speechPitch} display={speechPitch.toFixed(2)}
              min={0.8} max={1.25} onChange={handleSpeechPitchChange} low="Deep" high="Bright"
            />
          </div>

          <div className="space-y-4">
            <Row title="Speaker">
              <Segmented
                label="Speaker" size="sm" value={settings.voiceGender} onChange={handleGenderChange}
                options={[
                  { value: 'female', label: 'Female' },
                  { value: 'male', label: 'Male' },
                  { value: 'auto', label: 'Auto' },
                ]}
              />
            </Row>
            <Row title="Age">
              <Segmented
                label="Age" size="sm" value={settings.voicePersona} onChange={handlePersonaChange}
                options={[
                  { value: 'young', label: 'Young' },
                  { value: 'standard', label: 'Natural' },
                  { value: 'mature', label: 'Mature' },
                ]}
              />
            </Row>
            <Row title="Delivery">
              <Segmented
                label="Delivery" size="sm" value={voiceTone} onChange={handleVoiceToneChange}
                options={[
                  { value: 'indian', label: 'Indian' },
                  { value: 'casual', label: 'Casual' },
                  { value: 'formal', label: 'Formal' },
                  { value: 'native', label: 'Global' },
                ]}
              />
            </Row>
            <Row title="Speak automatically" description="Read voice translations aloud as soon as they are ready.">
              <Switch label="Speak automatically" checked={autoSpeak} onChange={handleAutoSpeakChange} />
            </Row>
          </div>
        </Section>

        {/* Data */}
        <Section title="Data" description="History is stored by your local engine.">
          <Row title="Back up" description="Download your history, stars and preferences as one JSON file.">
            <button
              onClick={handleBackupExport}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-input bg-card px-5 text-sm font-semibold text-foreground transition-colors hover:border-foreground/40 active:scale-[0.98]"
            >
              <Download className="size-4" />
              Download
            </button>
          </Row>
          <Row title="Delete history" description="Permanently removes every saved translation.">
            <button
              onClick={() => setShowClearModal(true)}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-rose-soft px-5 text-sm font-semibold text-rose transition-[filter,transform] hover:brightness-95 active:scale-[0.98]"
            >
              <Trash2 className="size-4" />
              Delete
            </button>
          </Row>
        </Section>

        {/* Engine */}
        <Section title="Offline engine" description="Models running on this machine.">
          <ul className="space-y-5">
            {[
              { key: 'nllb' as const, name: 'NLLB-200 (600M)', role: 'Translates text between languages' },
              { key: 'whisper' as const, name: 'Whisper', role: 'Turns speech into text' },
              { key: 'fasttext' as const, name: 'fastText lid.176', role: 'Recognises which language you typed' },
            ].map(({ key, name, role }) => {
              const label =
                engine.state === 'checking' ? 'Checking' : !engine.models ? 'Not running' : engine.models[key] ? 'Loaded' : 'Not loaded yet';
              return (
                <li key={key}>
                  <Row title={name} description={role}>
                    <span className={cn('inline-flex items-center gap-2 text-sm font-medium', engine.models?.[key] ? 'text-mint' : 'text-muted-foreground')}>
                      <span className={cn('size-2 rounded-full', engine.models?.[key] ? 'bg-mint' : 'bg-input')} />
                      {label}
                    </span>
                  </Row>
                </li>
              );
            })}
          </ul>
        </Section>

        {/* Shortcuts */}
        <Section title="Shortcuts" description="Available on every page.">
          <Row title="Search pages and actions"><kbd className={kbdClass}>Ctrl K</kbd></Row>
          <Row title="Close a dialog or menu"><kbd className={kbdClass}>Esc</kbd></Row>
        </Section>
      </div>

      <ConfirmDialog
        open={showClearModal}
        title="Delete all history?"
        body="Every saved translation on this device will be permanently deleted. This cannot be undone."
        confirmLabel={isClearing ? 'Deleting' : 'Delete everything'}
        busy={isClearing}
        onConfirm={handleClearData}
        onCancel={() => setShowClearModal(false)}
      />
    </div>
  );
}

const kbdClass = 'rounded-md border border-input bg-card px-2.5 py-1 font-sans text-xs font-semibold text-foreground';

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="panel grid gap-6 p-5 sm:p-8 lg:grid-cols-[240px_1fr] lg:gap-12">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground">{title}</h2>
        <p className="mt-1 text-base leading-snug text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0 space-y-8">{children}</div>
    </section>
  );
}

function Row({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="min-w-0 max-w-[46ch] flex-1 basis-44">
        <div className="text-base font-semibold text-foreground">{title}</div>
        {description && <div className="mt-0.5 text-sm text-muted-foreground">{description}</div>}
      </div>
      {children}
    </div>
  );
}

function Slider({
  id, label, value, display, min, max, onChange, low, high,
}: {
  id: string; label: string; value: number; display: string; min: number; max: number;
  onChange: (v: number) => void; low: string; high: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <label htmlFor={id} className="font-semibold text-foreground">{label}</label>
        <span className="tabular-nums text-muted-foreground">{display}</span>
      </div>
      <input
        id={id} type="range" min={min} max={max} step={0.05} value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="mt-3 w-full cursor-pointer accent-primary"
      />
      <div className="mt-1 flex justify-between text-xs text-muted-foreground">
        <span>{low}</span>
        <span>{high}</span>
      </div>
    </div>
  );
}
