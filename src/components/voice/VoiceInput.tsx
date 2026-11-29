/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * GovVerify AI — Phase 9: Voice Input Component with Reliable Live Transcription
 * Implements strict Web Speech API SpeechRecognition specifications:
 * - Real-time live transcript rendering (interim + final visible in textarea while speaking).
 * - Separate transcript management: finalTranscript, interimTranscript, editableTranscript.
 * - Zero automatic recording reset: no arbitrary 3.5s silence auto-kill timers.
 * - Citizen-controlled recording: explicit Stop button, manual submit, retry after no-speech.
 * - Handled lifecycle events: onstart, onaudiostart, onsoundstart, onspeechstart, onresult,
 *   onnomatch, onspeechend, onaudioend, onerror, onend.
 * - Complete preservation of transcript across all state transitions and onend cycles.
 * - Indian Regional Locales: en-IN (Indian English), hi-IN (Hindi), mr-IN (Marathi).
 * - Zero word/phrase duplication on repeated onresult cycles.
 * - Echo prevention: Pauses/disables recording while assistant TTS is speaking.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic,
  Send,
  AlertCircle,
  X,
  RotateCcw,
  Sparkles,
  ShieldAlert,
  Languages,
  Square,
  VolumeX,
  Loader2,
} from 'lucide-react';
import { SupportedLanguage, SUPPORTED_I18N_LANGUAGES } from '../../i18n';
import { useLanguage } from '../../contexts/LanguageContext';
import { checkSensitiveIdentifierViolation } from '../../utils/sensitiveIdentifiers';

export type VoiceRecordingState =
  | 'IDLE'
  | 'REQUESTING_PERMISSION'
  | 'LISTENING'
  | 'PROCESSING_TRANSCRIPT'
  | 'TRANSCRIPT_READY'
  | 'SUBMITTING'
  | 'RESPONDING'
  | 'ERROR';

export interface VoiceInputProps {
  onSendMessage: (message: string) => void;
  disabled?: boolean;
  selectedLanguage: SupportedLanguage;
  onLanguageChange?: (lang: SupportedLanguage) => void;
  isAssistantSpeaking?: boolean;
  isLoading?: boolean;
  placeholder?: string;
  className?: string;
  onStateChange?: (state: VoiceRecordingState) => void;
}

// Window declaration for Web Speech API recognition
declare global {
  interface Window {
    SpeechRecognition?: any;
    webkitSpeechRecognition?: any;
  }
}

// Runaway safeguard: only stop if user completely abandons recording for 60 seconds
const MAX_RECORDING_DURATION_MS = 60000;

export const VoiceInput: React.FC<VoiceInputProps> = ({
  onSendMessage,
  disabled = false,
  selectedLanguage,
  onLanguageChange,
  isAssistantSpeaking = false,
  isLoading = false,
  placeholder,
  className = '',
  onStateChange,
}) => {
  const { t, setLanguage } = useLanguage();
  const [lifecycleState, setLifecycleState] = useState<VoiceRecordingState>('IDLE');

  // Three separate transcript values as strictly required:
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [editableTranscript, setEditableTranscript] = useState('');

  const [micError, setMicError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(true);
  const [piiWarning, setPiiWarning] = useState<string | null>(null);
  const [isSpeechDetected, setIsSpeechDetected] = useState(false);
  const [activeMicName, setActiveMicName] = useState<string | null>(null);

  // Mutable refs to prevent stale closures and duplicate recognition instances
  const recognitionRef = useRef<any>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const maxDurationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isManuallyStoppedRef = useRef(false);
  const isStartingRef = useRef(false);
  const silenceRetriesRef = useRef(0);

  // Baseline text accumulated before current recording cycle began
  const baseTranscriptRef = useRef('');
  const sessionFinalRef = useRef('');
  const sessionInterimRef = useRef('');
  const editableTranscriptRef = useRef('');
  const lifecycleStateRef = useRef<VoiceRecordingState>('IDLE');
  const selectedLanguageRef = useRef<SupportedLanguage>(selectedLanguage);

  // Synchronize state refs
  useEffect(() => {
    editableTranscriptRef.current = editableTranscript;
  }, [editableTranscript]);

  useEffect(() => {
    lifecycleStateRef.current = lifecycleState;
  }, [lifecycleState]);

  useEffect(() => {
    selectedLanguageRef.current = selectedLanguage;
  }, [selectedLanguage]);

  // Safe state updater
  const updateState = useCallback(
    (newState: VoiceRecordingState) => {
      lifecycleStateRef.current = newState;
      setLifecycleState(newState);
      if (onStateChange) {
        onStateChange(newState);
      }
    },
    [onStateChange]
  );

  // Check browser SpeechRecognition support on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRecognition) {
        setIsSupported(false);
      }
    }
  }, []);

  // Sync isLoading to SUBMITTING or RESPONDING
  useEffect(() => {
    if (isLoading) {
      if (lifecycleStateRef.current !== 'SUBMITTING' && lifecycleStateRef.current !== 'RESPONDING') {
        updateState('RESPONDING');
      }
    } else if (lifecycleStateRef.current === 'SUBMITTING' || lifecycleStateRef.current === 'RESPONDING') {
      if (editableTranscriptRef.current.trim().length > 0) {
        updateState('TRANSCRIPT_READY');
      } else {
        updateState('IDLE');
      }
    }
  }, [isLoading, updateState]);

  // Clear runaway duration timer
  const clearDurationTimer = useCallback(() => {
    if (maxDurationTimerRef.current) {
      clearTimeout(maxDurationTimerRef.current);
      maxDurationTimerRef.current = null;
    }
  }, []);

  // Cleanup recognition and timers on unmount
  useEffect(() => {
    return () => {
      clearDurationTimer();
      isStartingRef.current = false;
      if (recognitionRef.current) {
        isManuallyStoppedRef.current = true;
        try {
          recognitionRef.current.abort();
        } catch {}
        recognitionRef.current = null;
      }
    };
  }, [clearDurationTimer]);

  /**
   * Stop active speech recognition cleanly and finalize live text
   */
  const stopRecording = useCallback(() => {
    console.log('[VoiceInput] stopRecording called by citizen or complete action');
    isManuallyStoppedRef.current = true;
    isStartingRef.current = false;
    clearDurationTimer();
    setIsSpeechDetected(false);

    // Finalize all accumulated text into editable transcript immediately
    const fullText = [
      baseTranscriptRef.current,
      sessionFinalRef.current,
      sessionInterimRef.current,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    editableTranscriptRef.current = fullText;
    baseTranscriptRef.current = fullText;
    setEditableTranscript(fullText);
    setFinalTranscript(fullText);
    setInterimTranscript('');
    sessionInterimRef.current = '';

    // Check PII guardrail on the full finalized transcript
    const pii = checkSensitiveIdentifierViolation(fullText, selectedLanguageRef.current);
    if (pii.isViolated) {
      setPiiWarning(pii.refusalMessage || 'Sensitive identifier detected');
    }

    if (recognitionRef.current) {
      updateState('PROCESSING_TRANSCRIPT');
      try {
        recognitionRef.current.stop();
      } catch (err: any) {
        console.warn('[VoiceInput] recognition.stop() warning:', err.message);
      }
    } else if (fullText.length > 0) {
      updateState('TRANSCRIPT_READY');
    } else if (lifecycleStateRef.current !== 'ERROR') {
      updateState('IDLE');
    }
  }, [clearDurationTimer, updateState]);

  // Stop recording if assistant starts speaking to prevent echo
  useEffect(() => {
    if (
      isAssistantSpeaking &&
      (lifecycleStateRef.current === 'LISTENING' || lifecycleStateRef.current === 'REQUESTING_PERMISSION')
    ) {
      stopRecording();
    }
  }, [isAssistantSpeaking, stopRecording]);

  /**
   * Probes microphone hardware readiness without destructive track closure
   */
  const verifyMicrophoneHardware = async (): Promise<{ ready: boolean; micName?: string; error?: string }> => {
    // Non-destructive permission query
    if (typeof navigator !== 'undefined' && navigator.permissions && navigator.permissions.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (perm.state === 'denied') {
          return { ready: false, error: 'PERMISSION_DENIED' };
        }
      } catch {}
    }

    // Inspect available input devices non-destructively
    if (typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = devices.filter((d) => d.kind === 'audioinput');
        if (audioInputs.length > 0 && audioInputs[0].label) {
          setActiveMicName(audioInputs[0].label);
          return { ready: true, micName: audioInputs[0].label };
        }
      } catch {}
    }

    return { ready: true };
  };

  /**
   * Start speech recognition with verified hardware readiness and comprehensive event handlers
   */
  const startRecording = useCallback(async () => {
    if (disabled || isAssistantSpeaking || isLoading || isStartingRef.current) return;
    if (lifecycleStateRef.current === 'LISTENING') return;

    isStartingRef.current = true;
    isManuallyStoppedRef.current = false;
    silenceRetriesRef.current = 0;
    setIsSpeechDetected(false);
    setMicError(null);
    setPiiWarning(null);
    clearDurationTimer();

    // Preserve any existing text in the textarea as the baseline for this new session
    baseTranscriptRef.current = editableTranscriptRef.current.trim();
    sessionFinalRef.current = '';
    sessionInterimRef.current = '';
    setInterimTranscript('');

    // Cancel any active TTS speech immediately
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMicError(t('voice.micUnsupported'));
      updateState('ERROR');
      isStartingRef.current = false;
      return;
    }

    // Step 1: Pre-flight permission and hardware readiness verification
    updateState('REQUESTING_PERMISSION');
    const micCheck = await verifyMicrophoneHardware();

    if (!micCheck.ready) {
      isStartingRef.current = false;
      if (micCheck.error === 'PERMISSION_DENIED') {
        setMicError(t('voice.micPermissionDenied'));
      } else if (micCheck.error === 'NO_DEVICE' || micCheck.error === 'NO_TRACKS') {
        setMicError(t('voice.micNotFound'));
      } else {
        setMicError(`Microphone initialization error: ${micCheck.error}. You can type directly.`);
      }
      updateState('ERROR');
      return;
    }

    // Step 2: Initialize SpeechRecognition with strict locale binding
    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
        recognitionRef.current = null;
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      // Locale mapping: en-IN, hi-IN, mr-IN
      const localeMap: Record<SupportedLanguage, string> = {
        mr: 'mr-IN',
        hi: 'hi-IN',
        en: 'en-IN',
      };
      const activeLocale = localeMap[selectedLanguageRef.current] || 'en-IN';
      recognition.lang = activeLocale;

      console.log(`[VoiceInput] Starting SpeechRecognition bound to locale: ${activeLocale}`);

      // 1. onstart: Speech service has begun listening
      recognition.onstart = () => {
        console.log('[VoiceInput] Event: onstart');
        isStartingRef.current = false;
        updateState('LISTENING');
        setMicError(null);

        // Runaway safeguard: only triggers after 60 seconds
        maxDurationTimerRef.current = setTimeout(() => {
          console.log('[VoiceInput] 60s max session limit reached, stopping');
          stopRecording();
        }, MAX_RECORDING_DURATION_MS);
      };

      // 2. onaudiostart: Audio capture started
      recognition.onaudiostart = () => {
        console.log('[VoiceInput] Event: onaudiostart');
      };

      // 3. onsoundstart: Hardware sound detected
      recognition.onsoundstart = () => {
        console.log('[VoiceInput] Event: onsoundstart');
      };

      // 4. onspeechstart: Human speech recognized
      recognition.onspeechstart = () => {
        console.log('[VoiceInput] Event: onspeechstart - Speech recognized');
        setIsSpeechDetected(true);
      };

      // 5. onresult: Process interim and finalized text into live textarea
      recognition.onresult = (event: any) => {
        setIsSpeechDetected(true);
        silenceRetriesRef.current = 0;

        let currentFinal = '';
        let currentInterim = '';

        // Iterate through all results to reconstruct current session state
        for (let i = 0; i < event.results.length; ++i) {
          const res = event.results[i];
          const text = res[0]?.transcript || '';

          if (res.isFinal) {
            currentFinal += (currentFinal ? ' ' : '') + text.trim();
          } else {
            currentInterim += (currentInterim ? ' ' : '') + text.trim();
          }
        }

        sessionFinalRef.current = currentFinal;
        sessionInterimRef.current = currentInterim;
        setFinalTranscript(currentFinal);
        setInterimTranscript(currentInterim);

        // Update live visible transcript in textarea: baseText + sessionFinal + sessionInterim
        const base = baseTranscriptRef.current;
        const liveFull = [base, currentFinal, currentInterim].filter(Boolean).join(' ').trim();

        setEditableTranscript(liveFull);
        editableTranscriptRef.current = liveFull;

        // In-flight PII check
        const pii = checkSensitiveIdentifierViolation(liveFull, selectedLanguageRef.current);
        if (pii.isViolated) {
          setPiiWarning(pii.refusalMessage || 'Sensitive identifier detected');
        } else {
          setPiiWarning(null);
        }
      };

      // 6. onnomatch: Speech heard but not recognized
      recognition.onnomatch = () => {
        console.log('[VoiceInput] Event: onnomatch');
      };

      // 7. onspeechend: Sound recognized as speech has paused (DO NOT auto-stop session!)
      recognition.onspeechend = () => {
        console.log('[VoiceInput] Event: onspeechend - Speech paused (continuing session)');
        setIsSpeechDetected(false);
      };

      // 8. onaudioend: Audio capturing paused
      recognition.onaudioend = () => {
        console.log('[VoiceInput] Event: onaudioend');
        setIsSpeechDetected(false);
      };

      // 9. onerror: Handle no-speech, permission, and network errors without destroying text
      recognition.onerror = (event: any) => {
        console.warn('[VoiceInput] Event: onerror -', event.error);
        clearDurationTimer();
        isStartingRef.current = false;
        setIsSpeechDetected(false);

        if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          setMicError(t('voice.micPermissionDenied'));
          updateState('ERROR');
        } else if (event.error === 'no-speech') {
          // If citizen is still actively recording and hasn't clicked stop,
          // allow brief thinking pauses without killing recording immediately
          if (!isManuallyStoppedRef.current && silenceRetriesRef.current < 2) {
            silenceRetriesRef.current += 1;
            console.log('[VoiceInput] Brief silence detected; keeping listening active (' + silenceRetriesRef.current + '/2)');
            return;
          }

          if (editableTranscriptRef.current.trim().length > 0) {
            updateState('TRANSCRIPT_READY');
          } else {
            setMicError(t('voice.noSpeechDetected'));
            updateState('ERROR');
          }
        } else if (event.error === 'network') {
          setMicError('Speech recognition network timeout. You can type directly.');
          updateState('ERROR');
        } else if (event.error !== 'aborted') {
          setMicError(`Voice notice: ${event.error}. You can type directly.`);
          updateState('ERROR');
        }
      };

      // 10. onend: Recognition ended cleanly - NEVER clear the transcript
      recognition.onend = () => {
        console.log('[VoiceInput] Event: onend, isManuallyStopped:', isManuallyStoppedRef.current);
        clearDurationTimer();
        isStartingRef.current = false;
        setIsSpeechDetected(false);
        recognitionRef.current = null;

        // If recording is still active and citizen did not manually stop, seamlessly sustain
        if (
          !isManuallyStoppedRef.current &&
          lifecycleStateRef.current === 'LISTENING' &&
          silenceRetriesRef.current < 2
        ) {
          console.log('[VoiceInput] Sustaining active listening session after pause...');
          try {
            recognition.start();
            recognitionRef.current = recognition;
            return;
          } catch (e: any) {
            console.warn('[VoiceInput] Recognition resume warning:', e.message);
          }
        }

        // Consolidate final transcript
        const fullText = [
          baseTranscriptRef.current,
          sessionFinalRef.current,
          sessionInterimRef.current,
        ]
          .filter(Boolean)
          .join(' ')
          .trim();

        editableTranscriptRef.current = fullText;
        baseTranscriptRef.current = fullText;
        setEditableTranscript(fullText);
        setFinalTranscript(fullText);
        setInterimTranscript('');
        sessionInterimRef.current = '';

        if (fullText.length > 0) {
          updateState('TRANSCRIPT_READY');
        } else if (lifecycleStateRef.current !== 'ERROR') {
          updateState('IDLE');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      console.warn('[VoiceInput] Recognition start exception:', err.message);
      clearDurationTimer();
      isStartingRef.current = false;
      setMicError('Microphone could not be activated. Please check browser permissions.');
      updateState('ERROR');
    }
  }, [
    clearDurationTimer,
    disabled,
    isAssistantSpeaking,
    isLoading,
    stopRecording,
    t,
    updateState,
  ]);

  const handleToggleRecord = () => {
    if (lifecycleState === 'LISTENING' || lifecycleState === 'REQUESTING_PERMISSION') {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const handleRetryRecord = () => {
    setMicError(null);
    updateState('IDLE');
    setTimeout(() => {
      startRecording();
    }, 50);
  };

  // Direct manual editing by the user in the textarea
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setEditableTranscript(val);
    editableTranscriptRef.current = val;
    baseTranscriptRef.current = val;
    setFinalTranscript(val);

    const pii = checkSensitiveIdentifierViolation(val, selectedLanguage);
    if (pii.isViolated) {
      setPiiWarning(pii.refusalMessage || 'Sensitive personal identifier detected.');
    } else {
      setPiiWarning(null);
    }

    if (val.trim().length > 0 && lifecycleState === 'IDLE') {
      updateState('TRANSCRIPT_READY');
    } else if (val.trim().length === 0 && lifecycleState === 'TRANSCRIPT_READY') {
      updateState('IDLE');
    }
  };

  // Send message
  const handleSend = () => {
    if (lifecycleState === 'LISTENING') {
      stopRecording();
    }

    const trimmed = editableTranscript.trim();
    if (!trimmed || disabled || isLoading) return;

    // Enforce PII guardrail before dispatching
    const pii = checkSensitiveIdentifierViolation(trimmed, selectedLanguage);
    if (pii.isViolated) {
      setPiiWarning(pii.refusalMessage || 'Please remove sensitive credentials before sending.');
      return;
    }

    updateState('SUBMITTING');
    onSendMessage(trimmed);

    // Reset transcripts after sending
    setEditableTranscript('');
    editableTranscriptRef.current = '';
    baseTranscriptRef.current = '';
    setFinalTranscript('');
    setInterimTranscript('');
    sessionFinalRef.current = '';
    sessionInterimRef.current = '';
    setPiiWarning(null);
    setMicError(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClear = () => {
    if (lifecycleState === 'LISTENING' || lifecycleState === 'REQUESTING_PERMISSION') {
      stopRecording();
    }
    setEditableTranscript('');
    editableTranscriptRef.current = '';
    baseTranscriptRef.current = '';
    setFinalTranscript('');
    setInterimTranscript('');
    sessionFinalRef.current = '';
    sessionInterimRef.current = '';
    setPiiWarning(null);
    setMicError(null);
    updateState('IDLE');
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleLanguageSelect = (newLang: SupportedLanguage) => {
    if (lifecycleState === 'LISTENING' || lifecycleState === 'REQUESTING_PERMISSION') {
      stopRecording();
    }
    if (onLanguageChange) {
      onLanguageChange(newLang);
    } else {
      setLanguage(newLang);
    }
  };

  const isRecording = lifecycleState === 'LISTENING' || lifecycleState === 'REQUESTING_PERMISSION';
  const isSendDisabled = disabled || isLoading || !editableTranscript.trim();

  return (
    <div className={`space-y-2.5 ${className}`}>
      {/* Real-time Assistant Speaking Notice (Echo Cancellation Guard) */}
      {isAssistantSpeaking && (
        <div className="flex items-center gap-2 p-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs animate-in fade-in">
          <VolumeX className="w-4 h-4 text-blue-600 shrink-0" />
          <span>{t('voice.assistantSpeaking')}</span>
        </div>
      )}

      {/* 8-State Lifecycle Status Indicators */}
      {lifecycleState === 'REQUESTING_PERMISSION' && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs animate-in fade-in">
          <Loader2 className="w-4 h-4 text-amber-600 animate-spin shrink-0" />
          <div className="flex-1">
            <span className="font-semibold block">{t('voice.lifecycle.requestingPermission')}</span>
            <span className="text-[11px] text-amber-700">{t('voice.lifecycle.verifyingMic')}</span>
          </div>
        </div>
      )}

      {lifecycleState === 'LISTENING' && (
        <div className="flex items-center justify-between p-2.5 rounded-xl bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-200 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <span className="w-3 h-3 bg-red-500 rounded-full block animate-ping" />
              <span className="w-3 h-3 bg-red-600 rounded-full block absolute inset-0" />
            </div>
            <div className="flex flex-col">
              <span className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                <span>{t('voice.listening')} ({selectedLanguage === 'mr' ? 'मराठी (mr-IN)' : selectedLanguage === 'hi' ? 'हिन्दी (hi-IN)' : 'English (en-IN)'})</span>
                {isSpeechDetected && (
                  <span className="px-1.5 py-0.2 rounded bg-emerald-200 text-emerald-800 text-[9px] font-extrabold uppercase">
                    {t('voice.speechActive')}
                  </span>
                )}
              </span>
              <span className="text-[11px] text-emerald-700 truncate max-w-[260px] sm:max-w-none">
                {isSpeechDetected
                  ? t('voice.detectingSpeech')
                  : t('voice.speakPrompt')}
              </span>
            </div>
          </div>

          {/* Waveform Animation */}
          <div className="flex items-center gap-1 px-3 py-1 bg-white/80 rounded-lg border border-emerald-200">
            <span className={`w-1 rounded-full bg-emerald-500 transition-all ${isSpeechDetected ? 'h-4 animate-bounce [animation-delay:-0.4s]' : 'h-2'}`} />
            <span className={`w-1 rounded-full bg-emerald-600 transition-all ${isSpeechDetected ? 'h-6 animate-bounce [animation-delay:-0.2s]' : 'h-3'}`} />
            <span className={`w-1 rounded-full bg-emerald-500 transition-all ${isSpeechDetected ? 'h-7 animate-bounce [animation-delay:-0.5s]' : 'h-4'}`} />
            <span className={`w-1 rounded-full bg-emerald-600 transition-all ${isSpeechDetected ? 'h-5 animate-bounce [animation-delay:-0.1s]' : 'h-3'}`} />
            <span className={`w-1 rounded-full bg-emerald-500 transition-all ${isSpeechDetected ? 'h-3 animate-bounce [animation-delay:-0.3s]' : 'h-2'}`} />
          </div>

          {/* Explicit Manual Stop Button */}
          <button
            type="button"
            onClick={stopRecording}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer"
            title={t('voice.stopRecording')}
            aria-label={t('voice.stopRecording')}
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>{t('voice.stopRecording')}</span>
          </button>
        </div>
      )}

      {lifecycleState === 'PROCESSING_TRANSCRIPT' && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs animate-in fade-in">
          <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
          <span>{t('voice.processing')}</span>
        </div>
      )}

      {lifecycleState === 'SUBMITTING' && (
        <div className="flex items-center gap-2 p-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs animate-in fade-in">
          <Loader2 className="w-3.5 h-3.5 text-indigo-600 animate-spin shrink-0" />
          <span>{t('voice.lifecycle.submitting')}</span>
        </div>
      )}

      {lifecycleState === 'RESPONDING' && (
        <div className="flex items-center gap-2 p-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs animate-in fade-in">
          <Sparkles className="w-3.5 h-3.5 text-emerald-600 animate-pulse shrink-0" />
          <span>{t('voice.lifecycle.responding')}</span>
        </div>
      )}

      {/* Sensitive PII Guardrail Warning Banner */}
      {piiWarning && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs shadow-xs animate-in fade-in">
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-bold block">{t('voice.privacyNotice')}</span>
            <span>{piiWarning}</span>
          </div>
        </div>
      )}

      {/* Clear Microphone / No-Speech Error Banner with Manual Retry */}
      {micError && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs shadow-xs animate-in fade-in">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 space-y-1">
            <span className="font-medium block leading-relaxed">{micError}</span>
            {activeMicName && (
              <span className="text-[11px] text-amber-700 block">
                {t('voice.detectedMic')} {activeMicName}
              </span>
            )}
            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={handleRetryRecord}
                className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t('voice.retryRecording')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMicError(null);
                  updateState('IDLE');
                  if (textareaRef.current) textareaRef.current.focus();
                }}
                className="px-2 py-1 rounded-md bg-white border border-amber-300 text-amber-800 hover:bg-amber-100/50 font-medium text-[11px] transition-colors cursor-pointer"
              >
                {t('voice.typeInstead')}
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMicError(null);
              if (editableTranscriptRef.current.trim().length > 0) {
                updateState('TRANSCRIPT_READY');
              } else {
                updateState('IDLE');
              }
            }}
            className="text-amber-700 hover:text-amber-950 p-0.5 cursor-pointer"
            aria-label={t('common.close')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Live Interim Transcript Bubble while speaking */}
      {interimTranscript && isRecording && (
        <div className="p-2 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 italic flex items-center gap-2 animate-in fade-in">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
          <span className="font-medium text-slate-500">{t('voice.transcribing')}</span>
          <span>"{interimTranscript}"</span>
        </div>
      )}

      {/* Primary Input Container with Live Visible Textarea */}
      <div className="relative border border-slate-300 rounded-2xl bg-white shadow-xs focus-within:ring-2 focus-within:ring-brand-blue focus-within:border-brand-blue transition-all">
        <textarea
          ref={textareaRef}
          value={editableTranscript}
          onChange={handleTextChange}
          onKeyDown={handleKeyDown}
          disabled={disabled || isLoading}
          placeholder={
            isRecording
              ? t('voice.listeningPlaceholder')
              : placeholder || t('voice.inputPlaceholder')
          }
          rows={2}
          className="w-full px-3.5 pt-3 pb-11 rounded-2xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 bg-transparent resize-none focus:outline-none leading-relaxed"
        />

        {/* Action Controls Toolbar along bottom */}
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between pointer-events-none">
          {/* Left Toolbar: Language selector pill & clear button */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            {/* Direct Language Switcher Dropdown */}
            <div className="relative flex items-center bg-slate-100 hover:bg-slate-200 rounded-lg p-0.5 border border-slate-200 transition-colors">
              <Languages className="w-3 h-3 text-slate-600 ml-1.5 pointer-events-none" />
              <select
                value={selectedLanguage}
                onChange={(e) => handleLanguageSelect(e.target.value as SupportedLanguage)}
                className="bg-transparent text-[11px] font-bold text-slate-700 py-1 pl-1 pr-2 rounded-md focus:outline-none cursor-pointer"
                title={t('voiceExtra.selectLanguageAria')}
                aria-label={t('voiceExtra.selectLanguageAria')}
              >
                {SUPPORTED_I18N_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.native} ({l.code === 'mr' ? 'mr-IN' : l.code === 'hi' ? 'hi-IN' : 'en-IN'})
                  </option>
                ))}
              </select>
            </div>

            {/* Clear Transcript Button */}
            {editableTranscript && (
              <button
                type="button"
                onClick={handleClear}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                title={t('voice.clearTranscript')}
                aria-label={t('voice.clearTranscript')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Right Toolbar: Microphone toggle & Send button */}
          <div className="flex items-center gap-1.5 pointer-events-auto">
            {/* Microphone Toggle Button */}
            {isSupported && (
              <button
                type="button"
                onClick={handleToggleRecord}
                disabled={disabled || isAssistantSpeaking || isLoading}
                className={`p-2 rounded-xl transition-all cursor-pointer shadow-xs active:scale-95 flex items-center gap-1 ${
                  isRecording
                    ? 'bg-red-600 text-white hover:bg-red-700 animate-pulse'
                    : isAssistantSpeaking || isLoading
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : 'bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
                title={isRecording ? t('voice.stopRecording') : t('voice.startRecording')}
                aria-label={isRecording ? t('voice.stopRecording') : t('voice.startRecording')}
              >
                {isRecording ? <Square className="w-4 h-4 fill-current" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            {/* Send Message Button */}
            <button
              type="button"
              onClick={handleSend}
              disabled={isSendDisabled}
              className={`p-2 rounded-xl transition-all shadow-xs active:scale-95 cursor-pointer ${
                isSendDisabled
                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                  : 'bg-brand-blue text-white hover:bg-brand-blue-hover shadow-brand-blue/20'
              }`}
              title={t('voice.sendQuery')}
              aria-label={t('voice.sendQuery')}
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
