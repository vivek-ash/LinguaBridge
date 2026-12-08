import { describe, it, expect } from 'vitest';
import { AutoSpeakGate } from './autoSpeakGate';

describe('AutoSpeakGate no-repeat and no-overlap rules', () => {
  it('speaks newly committed text once and never repeats the same text', () => {
    const gate = new AutoSpeakGate();

    const first = gate.evaluate({
      enabled: true,
      transcript: 'hello ',
      targetLang: 'en',
      isCurrentlySpeaking: false,
    });
    expect(first).toEqual({
      shouldSpeak: true,
      textToSpeak: 'hello',
      normalizedFullText: 'hello',
    });

    gate.markSpoken('hello', 'en');

    // Re-evaluating with same text (even extra trailing whitespace) must not repeat
    const repeat = gate.evaluate({
      enabled: true,
      transcript: 'hello  ',
      targetLang: 'en',
      isCurrentlySpeaking: false,
    });
    expect(repeat).toEqual({ shouldSpeak: false, reason: 'already-spoken' });
  });

  it('speaks only newly appended words without repeating earlier words', () => {
    const gate = new AutoSpeakGate();
    gate.markSpoken('hello', 'en');

    const next = gate.evaluate({
      enabled: true,
      transcript: 'hello thank you ',
      targetLang: 'en',
      isCurrentlySpeaking: false,
    });
    expect(next).toEqual({
      shouldSpeak: true,
      textToSpeak: 'thank you',
      normalizedFullText: 'hello thank you',
    });
  });

  it('blocks speech when already speaking or an async TTS/translation request is in flight', () => {
    const gate = new AutoSpeakGate();

    const blockedSpeaking = gate.evaluate({
      enabled: true,
      transcript: 'hello',
      targetLang: 'en',
      isCurrentlySpeaking: true,
    });
    expect(blockedSpeaking).toEqual({ shouldSpeak: false, reason: 'already-speaking' });

    gate.setInFlight(true);
    const blockedInFlight = gate.evaluate({
      enabled: true,
      transcript: 'hello',
      targetLang: 'en',
      isCurrentlySpeaking: false,
    });
    expect(blockedInFlight).toEqual({ shouldSpeak: false, reason: 'in-flight' });
  });

  it('does not speak pre-existing text when auto-speak is enabled mid-session', () => {
    const gate = new AutoSpeakGate();
    gate.syncBaseline('hello world', 'hi');

    const res = gate.evaluate({
      enabled: true,
      transcript: 'hello world',
      targetLang: 'hi',
      isCurrentlySpeaking: false,
    });
    expect(res).toEqual({ shouldSpeak: false, reason: 'already-spoken' });

    const appended = gate.evaluate({
      enabled: true,
      transcript: 'hello world please',
      targetLang: 'hi',
      isCurrentlySpeaking: false,
    });
    expect(appended).toEqual({
      shouldSpeak: true,
      textToSpeak: 'please',
      normalizedFullText: 'hello world please',
    });
  });

  it('stays silent when disabled or transcript is empty', () => {
    const gate = new AutoSpeakGate();

    expect(
      gate.evaluate({
        enabled: false,
        transcript: 'hello',
        targetLang: 'en',
        isCurrentlySpeaking: false,
      })
    ).toEqual({ shouldSpeak: false, reason: 'disabled' });

    expect(
      gate.evaluate({
        enabled: true,
        transcript: '   ',
        targetLang: 'en',
        isCurrentlySpeaking: false,
      })
    ).toEqual({ shouldSpeak: false, reason: 'empty' });
  });
});
