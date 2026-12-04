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
import { voiceApi } from '../../services/api/voice';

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

// Runaway safeguard: only stop if user completely abandons recording for 3 minutes
const MAX_RECORDING_DURATION_MS = 180000;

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

  // Authoritative transcript states:
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [editableTranscript, setEditableTranscript] = useState('');

  const [micError, setMicError] = useState<string | null>(null);
  const [isSupported, setIsSupported] = useState(true);
  const [isFallbackMode, setIsFallbackMode] = useState(false);
  const [piiWarning, setPiiWarning] = useState<string | null>(null);
  const [isSpeechDetected, setIsSpeechDetected] = useState(false);
  const [activeMicName, setActiveMicName] = useState<string | null>(null);

  // Mutable refs to prevent stale closures and duplicate recognition instances
  const recognitionRef = useRef<any>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const maxDurationTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isManuallyStoppedRef = useRef(false);
  const isStartingRef = useRef(false);

  // Hardware audio recording refs for fallback mode only
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const currentSessionIdRef = useRef<string>('');
  const hadRealSpeechRef = useRef<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  // Baseline text accumulated before current recording cycle began
  const initialBaseBeforeRecordingRef = useRef('');
  const baseTranscriptRef = useRef('');
  const sessionFinalRef = useRef('');
  const sessionInterimRef = useRef('');
  const confidenceSumRef = useRef(0);
  const confidenceCountRef = useRef(0);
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

  // Check browser SpeechRecognition support and microphone devices on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        setIsSupported(true);
        setIsFallbackMode(false);
      } else {
        // Fallback mode for browsers lacking Web Speech API (e.g. Firefox desktop)
        setIsSupported(true);
        setIsFallbackMode(true);
      }

      if (navigator.mediaDevices?.enumerateDevices) {
        navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => {
            const audioInputs = devices.filter((d) => d.kind === 'audioinput');
            if (audioInputs.length > 0 && audioInputs[0].label) {
              setActiveMicName(audioInputs[0].label);
            }
          })
          .catch(() => {});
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

  // Stop physical hardware audio capture cleanly
  const stopAudioCapture = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      currentSessionIdRef.current = '';
      clearDurationTimer();
      stopAudioCapture();
      isStartingRef.current = false;
      if (recognitionRef.current) {
        isManuallyStoppedRef.current = true;
        try {
          recognitionRef.current.abort();
        } catch {}
        recognitionRef.current = null;
      }
    };
  }, [clearDurationTimer, stopAudioCapture]);

  /**
   * Fast multimodal audio transcription via Gemini STT
   * Acts as the reliable safety net when Web Speech API returns empty/no-speech
   */
  const transcribeAudioBuffer = async (sessId: string): Promise<string> => {
    if (audioChunksRef.current.length === 0) return '';

    const mime = mediaRecorderRef.current?.mimeType || 'audio/webm';
    const blob = new Blob(audioChunksRef.current, { type: mime });

    if (blob.size < 2000) {
      console.log(`[VoiceInput][${sessId}] Captured audio buffer too short (${blob.size} bytes), skipping.`);
      return '';
    }

    setIsTranscribing(true);
    updateState('PROCESSING_TRANSCRIPT');

    try {
      console.log(`[VoiceInput][${sessId}] Sending captured audio (${blob.size} bytes, ${mime}) to Gemini STT...`);
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onloadend = () => {
          const res = (reader.result as string) || '';
          const clean = res.includes(',') ? res.split(',')[1] : res;
          resolve(clean);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const base64Audio = await base64Promise;

      if (sessId !== currentSessionIdRef.current) {
        console.log(`[VoiceInput][${sessId}] Session expired during encoding, discarding.`);
        return '';
      }

      const langCode = (selectedLanguageRef.current || 'en') as 'en' | 'hi' | 'mr';
      const transcript = await voiceApi.transcribeAudio(base64Audio, mime, langCode);

      if (sessId !== currentSessionIdRef.current) return '';

      console.log('[VoiceInput] Gemini transcription result:', transcript);
      return (transcript || '').trim();
    } catch (err: any) {
      console.warn(`[VoiceInput][${sessId}] Audio transcription error:`, err.message);
      return '';
    } finally {
      setIsTranscribing(false);
    }
  };

  /**
   * Stop active recording session cleanly
   */
  const stopRecording = useCallback(async () => {
    const sessId = currentSessionIdRef.current;
    console.log(`[VoiceInput][${sessId}] stopRecording called (hadRealSpeech=${hadRealSpeechRef.current})`);
    isManuallyStoppedRef.current = true;
    isStartingRef.current = false;
    clearDurationTimer();
    setIsSpeechDetected(false);

    // Stop native SpeechRecognition instance if active
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }

    // Stop MediaRecorder if active
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }

    // Give a brief 150ms window for last ondataavailable to deliver final chunks
    await new Promise((r) => setTimeout(r, 150));

    // Check if we already have captured text from Web Speech or existing input
    const fullWebSpeechText = [
      sessionFinalRef.current,
      sessionInterimRef.current,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    const currentRecognizedText = (
      editableTranscriptRef.current.trim() ||
      fullWebSpeechText ||
      baseTranscriptRef.current.trim()
    ).trim();

    const preSessionBase = initialBaseBeforeRecordingRef.current.trim();
    const newlySpokenSegment =
      preSessionBase && currentRecognizedText.startsWith(preSessionBase)
        ? currentRecognizedText.slice(preSessionBase.length).trim()
        : currentRecognizedText;

    const avgConfidence =
      confidenceCountRef.current > 0
        ? confidenceSumRef.current / confidenceCountRef.current
        : 0.5;

    if (currentRecognizedText.length > 0) {
      editableTranscriptRef.current = currentRecognizedText;
      baseTranscriptRef.current = currentRecognizedText;
      setEditableTranscript(currentRecognizedText);
      setFinalTranscript(currentRecognizedText);
      setInterimTranscript('');
      sessionInterimRef.current = '';

      console.log(`[VoiceInput] Live speech text (avgConf=${avgConfidence.toFixed(2)}):`, currentRecognizedText);
    }

    // Dual-engine accuracy boost:
    // If real audio was recorded and EITHER:
    //  1. Web Speech yielded nothing, OR
    //  2. Active language is Hindi/Marathi (multimodal audio handles regional scheme names + Devanagari script accurately), OR
    //  3. Web Speech recognition confidence was < 0.85,
    // refine the newly spoken audio segment via Gemini STT while preserving existing live text if STT fails/empty.
    const recordedAudioBytes = audioChunksRef.current.reduce((sum, c) => sum + c.size, 0);
    const activeLang = selectedLanguageRef.current || 'en';
    const shouldRefineWithAudioAi =
      recordedAudioBytes >= 3000 &&
      (newlySpokenSegment.length === 0 ||
        activeLang === 'hi' ||
        activeLang === 'mr' ||
        avgConfidence < 0.85);

    if (shouldRefineWithAudioAi) {
      if (newlySpokenSegment.length === 0) {
        console.log(`[VoiceInput][${sessId}] Web Speech yielded no text; attempting Gemini STT...`);
      } else {
        console.log(`[VoiceInput][${sessId}] Refining ${activeLang} voice accuracy via Gemini audio STT (conf=${avgConfidence.toFixed(2)})...`);
      }
      const refinedSegment = await transcribeAudioBuffer(sessId);
      stopAudioCapture();

      if (refinedSegment) {
        const mergedText = [preSessionBase, refinedSegment].filter(Boolean).join(' ').trim();
        console.log('[VoiceInput] Refined text from Gemini STT:', mergedText);

        setEditableTranscript(mergedText);
        editableTranscriptRef.current = mergedText;
        baseTranscriptRef.current = mergedText;
        setFinalTranscript(mergedText);
        setInterimTranscript('');
        sessionFinalRef.current = refinedSegment;
        sessionInterimRef.current = '';

        const pii = checkSensitiveIdentifierViolation(mergedText, activeLang);
        if (pii.isViolated) {
          setPiiWarning(pii.refusalMessage || 'Sensitive identifier detected');
        } else {
          setPiiWarning(null);
        }

        setMicError(null);
        updateState('TRANSCRIPT_READY');
        return;
      }
    } else {
      stopAudioCapture();
    }

    if (currentRecognizedText.length > 0) {
      const pii = checkSensitiveIdentifierViolation(currentRecognizedText, activeLang);
      if (pii.isViolated) {
        setPiiWarning(pii.refusalMessage || 'Sensitive identifier detected');
      }
      updateState('TRANSCRIPT_READY');
      return;
    }

    if (baseTranscriptRef.current.length > 0) {
      updateState('TRANSCRIPT_READY');
    } else {
      setMicError(t('voice.noSpeechDetected'));
      updateState('ERROR');
    }
  }, [clearDurationTimer, stopAudioCapture, t, updateState]);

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
   * Start speech recognition session
   * Dual-engine architecture:
   * 1. MediaRecorder hardware capture records citizen audio in parallel (reliable, accurate safety net).
   * 2. Native SpeechRecognition (if supported) provides instant real-time streaming interim/final results.
   * 3. Web Speech `no-speech` events NEVER kill the session prematurely.
   */
  const startRecording = useCallback(async () => {
    if (disabled || isAssistantSpeaking || isLoading || isStartingRef.current) return;
    if (lifecycleStateRef.current === 'LISTENING') return;

    isStartingRef.current = true;
    isManuallyStoppedRef.current = false;
    hadRealSpeechRef.current = false;
    setIsSpeechDetected(false);
    setMicError(null);
    setPiiWarning(null);
    clearDurationTimer();

    const sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    currentSessionIdRef.current = sessionId;
    console.log(`[VoiceInput][${sessionId}] Initializing dual-engine recording session...`);

    // Baseline text preservation
    initialBaseBeforeRecordingRef.current = editableTranscriptRef.current.trim();
    baseTranscriptRef.current = editableTranscriptRef.current.trim();
    sessionFinalRef.current = '';
    sessionInterimRef.current = '';
    confidenceSumRef.current = 0;
    confidenceCountRef.current = 0;
    setInterimTranscript('');

    // Cancel active TTS speech immediately
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    updateState('LISTENING');

    // 1. Initialize hardware audio capture via MediaRecorder (always active as reliable backup)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      audioChunksRef.current = [];
      let mimeType = 'audio/webm;codecs=opus';
      if (typeof MediaRecorder !== 'undefined') {
        if (!MediaRecorder.isTypeSupported(mimeType)) {
          mimeType = MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
        }

        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };

        recorder.onstart = () => {
          console.log(`[VoiceInput][${sessionId}] Hardware MediaRecorder active (${mimeType || 'default'})`);
        };

        recorder.start(250); // collect chunks every 250ms
        mediaRecorderRef.current = recorder;
      }
    } catch (err: any) {
      console.warn(`[VoiceInput][${sessionId}] Hardware getUserMedia notice:`, err.message);
      // Fallback: If getUserMedia permission was denied, check if Web Speech can still run
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setMicError(t('voice.micPermissionDenied'));
        updateState('ERROR');
        isStartingRef.current = false;
        return;
      }
    }

    // Safe session limit: 3 minutes (180s) to prevent runaway background recording
    maxDurationTimerRef.current = setTimeout(() => {
      console.log(`[VoiceInput][${sessionId}] Max session duration reached (3m), finalizing.`);
      stopRecording();
    }, MAX_RECORDING_DURATION_MS);

    // 2. Initialize native Web Speech API if supported for live instant streaming text
    const SpeechRec = typeof window !== 'undefined'
      ? (window.SpeechRecognition || window.webkitSpeechRecognition)
      : null;

    if (SpeechRec) {
      try {
        if (recognitionRef.current) {
          try {
            recognitionRef.current.abort();
          } catch {}
          recognitionRef.current = null;
        }

        const recognition = new SpeechRec();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.maxAlternatives = 3;

        // Locales: en-IN, hi-IN, mr-IN
        const localeMap: Record<SupportedLanguage, string> = {
          mr: 'mr-IN',
          hi: 'hi-IN',
          en: 'en-IN',
        };
        const activeLocale = localeMap[selectedLanguageRef.current] || 'en-IN';
        recognition.lang = activeLocale;

        console.log(`[VoiceInput][${sessionId}] Starting SpeechRecognition bound to locale: ${activeLocale}`);

        recognition.onstart = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onstart (SpeechRecognition live)`);
          isStartingRef.current = false;
          setMicError(null);
        };

        recognition.onaudiostart = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onaudiostart`);
        };

        recognition.onsoundstart = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onsoundstart`);
          setIsSpeechDetected(true);
        };

        recognition.onspeechstart = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onspeechstart - Speech recognized`);
          hadRealSpeechRef.current = true;
          setIsSpeechDetected(true);
        };

        recognition.onresult = (event: any) => {
          hadRealSpeechRef.current = true;
          setIsSpeechDetected(true);

          let currentFinal = '';
          let currentInterim = '';
          let currentConfSum = 0;
          let currentConfCount = 0;

          for (let i = 0; i < event.results.length; ++i) {
            const res = event.results[i];
            let bestText = res[0]?.transcript || '';
            let bestConf = typeof res[0]?.confidence === 'number' ? res[0].confidence : 0.7;

            if (res.length > 1) {
              const isIndicLang = selectedLanguageRef.current === 'hi' || selectedLanguageRef.current === 'mr';
              for (let altIdx = 0; altIdx < res.length; altIdx++) {
                const alt = res[altIdx];
                if (!alt?.transcript) continue;
                const altConf = typeof alt.confidence === 'number' ? alt.confidence : 0.65;
                const hasDevanagari = /[\u0900-\u097F]/.test(alt.transcript);
                const bestHasDevanagari = /[\u0900-\u097F]/.test(bestText);

                if (isIndicLang && hasDevanagari && !bestHasDevanagari && altConf >= bestConf - 0.25) {
                  bestText = alt.transcript;
                  bestConf = altConf;
                } else if (altConf > bestConf + 0.05) {
                  bestText = alt.transcript;
                  bestConf = altConf;
                }
              }
            }

            if (res.isFinal) {
              currentFinal += (currentFinal ? ' ' : '') + bestText.trim();
              if (bestConf > 0) {
                currentConfSum += bestConf;
                currentConfCount += 1;
              }
            } else {
              currentInterim += (currentInterim ? ' ' : '') + bestText.trim();
            }
          }

          if (currentConfCount > 0) {
            confidenceSumRef.current = currentConfSum;
            confidenceCountRef.current = currentConfCount;
          }

          if (currentInterim) {
            console.log('[VoiceInput] Web Speech interim transcript:', currentInterim);
          }
          if (currentFinal) {
            console.log('[VoiceInput] Web Speech final transcript:', currentFinal);
          }

          sessionFinalRef.current = currentFinal;
          sessionInterimRef.current = currentInterim;
          setFinalTranscript(currentFinal);
          setInterimTranscript(currentInterim);

          // Update live visible transcript in textarea
          const base = baseTranscriptRef.current;
          const liveFull = [base, currentFinal, currentInterim].filter(Boolean).join(' ').trim();

          console.log('[VoiceInput] Live text displayed in input field:', liveFull);

          setEditableTranscript(liveFull);
          editableTranscriptRef.current = liveFull;

          const pii = checkSensitiveIdentifierViolation(liveFull, selectedLanguageRef.current);
          if (pii.isViolated) {
            setPiiWarning(pii.refusalMessage || 'Sensitive identifier detected');
          } else {
            setPiiWarning(null);
          }
        };

        recognition.onnomatch = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onnomatch`);
        };

        recognition.onspeechend = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onspeechend`);
          setIsSpeechDetected(false);
        };

        recognition.onaudioend = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onaudioend`);
          setIsSpeechDetected(false);
        };

        recognition.onerror = (event: any) => {
          console.warn(`[VoiceInput][${sessionId}] Event: onerror -`, event.error);

          if (event.error === 'not-allowed' || event.error === 'permission-denied') {
            clearDurationTimer();
            setMicError(t('voice.micPermissionDenied'));
            updateState('ERROR');
          } else if (event.error === 'audio-capture') {
            clearDurationTimer();
            setMicError(t('voice.micNotFound'));
            updateState('ERROR');
          } else if (event.error === 'no-speech') {
            // Chrome fires no-speech when user pauses or takes 1-2s to speak:
            // CRITICAL: DO NOT kill the session! Hardware MediaRecorder continues capturing!
            console.log(`[VoiceInput][${sessionId}] Web Speech silence notification; session remains active.`);
          } else if (event.error === 'network') {
            console.log(`[VoiceInput][${sessionId}] Web Speech network drop; hardware recorder continues.`);
          } else if (event.error !== 'aborted') {
            console.log(`[VoiceInput][${sessionId}] Web Speech notice: ${event.error}; hardware recorder continues.`);
          }
        };

        recognition.onend = () => {
          console.log(`[VoiceInput][${sessionId}] Event: onend, isManuallyStopped:`, isManuallyStoppedRef.current);
          recognitionRef.current = null;
          isStartingRef.current = false;

          // If still actively listening and citizen did not manually stop, seamlessly resume Web Speech
          if (!isManuallyStoppedRef.current && lifecycleStateRef.current === 'LISTENING') {
            if (sessionFinalRef.current) {
              baseTranscriptRef.current = [baseTranscriptRef.current, sessionFinalRef.current]
                .filter(Boolean)
                .join(' ')
                .trim();
              sessionFinalRef.current = '';
            }
            console.log(`[VoiceInput][${sessionId}] Sustaining active listening session...`);
            try {
              recognition.start();
              recognitionRef.current = recognition;
            } catch (err: any) {
              console.log(`[VoiceInput][${sessionId}] Resume notice:`, err.message);
            }
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err: any) {
        console.warn(`[VoiceInput][${sessionId}] SpeechRecognition start exception:`, err.message);
      }
    } else {
      isStartingRef.current = false;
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
    // Invalidate current session ID immediately so in-flight async operations are dropped
    currentSessionIdRef.current = '';
    hadRealSpeechRef.current = false;
    clearDurationTimer();
    stopAudioCapture();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {}
      recognitionRef.current = null;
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

          {/* Live Reactive Audio Wave Indicator */}
          <div className="flex items-center gap-1 px-3 py-1 bg-white/90 rounded-lg border border-emerald-200 shadow-2xs">
            <span
              className={`w-1 rounded-full bg-emerald-500 transition-all duration-150 ${
                isSpeechDetected ? 'h-5 animate-pulse' : 'h-2'
              }`}
            />
            <span
              className={`w-1 rounded-full bg-emerald-600 transition-all duration-150 ${
                isSpeechDetected ? 'h-6 animate-pulse' : 'h-3'
              }`}
            />
            <span
              className={`w-1 rounded-full bg-emerald-500 transition-all duration-150 ${
                isSpeechDetected ? 'h-7 animate-pulse' : 'h-4'
              }`}
            />
            <span
              className={`w-1 rounded-full bg-emerald-600 transition-all duration-150 ${
                isSpeechDetected ? 'h-6 animate-pulse' : 'h-3'
              }`}
            />
            <span
              className={`w-1 rounded-full bg-emerald-500 transition-all duration-150 ${
                isSpeechDetected ? 'h-5 animate-pulse' : 'h-2'
              }`}
            />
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
          <span className="font-medium">
            {isTranscribing
              ? selectedLanguage === 'mr'
                ? 'AI द्वारे तुमचे बोलणे अचूक मजकुरात रूपांतरित करत आहे...'
                : selectedLanguage === 'hi'
                ? 'AI से आवाज़ को सटीक पाठ में बदला जा रहा है...'
                : 'Refining voice transcription accuracy with AI...'
              : t('voice.processing')}
          </span>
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
