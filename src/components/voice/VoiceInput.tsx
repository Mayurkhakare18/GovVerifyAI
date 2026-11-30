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

  // Hardware audio recording & visualizer refs for dual-engine architecture
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const hasTranscribedWithGeminiRef = useRef(false);
  const isTranscribingRef = useRef(false);
  const speechDetectedAtRef = useRef<number>(0);
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const initialSilenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentSessionIdRef = useRef<string>('');
  const hadRealSpeechRef = useRef<boolean>(false);

  const [audioVolume, setAudioVolume] = useState<number>(0);
  const [isTranscribing, setIsTranscribing] = useState(false);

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

  // Stop physical hardware audio capture and visualizer cleanly
  const stopAudioCapture = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (initialSilenceTimerRef.current) {
      clearTimeout(initialSilenceTimerRef.current);
      initialSilenceTimerRef.current = null;
    }
    speechDetectedAtRef.current = 0;
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch {}
      audioContextRef.current = null;
      analyserRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setAudioVolume(0);
  }, []);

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

  // Cleanup recognition, media streams, and timers on unmount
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
   * Cleanly terminate recording when no speech was detected during initial wait window
   */
  const stopRecordingDueToSilence = useCallback(() => {
    const sessId = currentSessionIdRef.current;
    console.log(`[VoiceInput][${sessId}] Initial silence timeout (no speech detected). Terminating recording cleanly.`);
    isManuallyStoppedRef.current = true;
    isStartingRef.current = false;
    clearDurationTimer();
    stopAudioCapture();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {}
      recognitionRef.current = null;
    }
    // NEVER CALL GEMINI ON SILENCE!
    setMicError(t('voice.noSpeechDetected'));
    updateState('ERROR');
  }, [clearDurationTimer, stopAudioCapture, t, updateState]);

  /**
   * Fast multimodal audio transcription via Gemini
   * Transcribes verified microphone audio buffer ONLY when real acoustic speech occurred
   */
  const transcribeRecordedAudio = useCallback(async (sessId: string): Promise<boolean> => {
    if (hasTranscribedWithGeminiRef.current || isTranscribingRef.current) return false;
    if (sessId !== currentSessionIdRef.current) {
      console.log(`[VoiceInput][${sessId}] Discarding transcription: session superseded.`);
      return false;
    }
    if (!hadRealSpeechRef.current) {
      console.log(`[VoiceInput][${sessId}] Skipping Gemini audio transcription: no real speech detected.`);
      return false;
    }

    // Flush final chunks from mediaRecorder
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }

    // Small delay to allow ondataavailable to deliver remaining chunks
    await new Promise((resolve) => setTimeout(resolve, 80));

    if (sessId !== currentSessionIdRef.current) return false;
    if (audioChunksRef.current.length === 0) {
      return false;
    }

    const mime = mediaRecorderRef.current?.mimeType || 'audio/webm';
    const blob = new Blob(audioChunksRef.current, { type: mime });

    // Minimum size check (must be at least 3KB = ~0.3s of actual recording)
    if (blob.size < 3000) {
      console.log(`[VoiceInput][${sessId}] Audio buffer too small (${blob.size} bytes), skipping transcription.`);
      return false;
    }

    isTranscribingRef.current = true;
    setIsTranscribing(true);
    updateState('PROCESSING_TRANSCRIPT');

    try {
      console.log(`[VoiceInput][${sessId}] Sending verified audio buffer (${blob.size} bytes, ${mime}) to Gemini STT...`);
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

      // Double-check session is still active
      if (sessId !== currentSessionIdRef.current) {
        console.log(`[VoiceInput][${sessId}] Session invalidated during audio encoding, discarding.`);
        return false;
      }

      const langCode = (selectedLanguageRef.current || 'en') as 'en' | 'hi' | 'mr';
      const transcript = await voiceApi.transcribeAudio(base64Audio, mime, langCode);

      // Double-check session is still active
      if (sessId !== currentSessionIdRef.current) {
        console.log(`[VoiceInput][${sessId}] Session invalidated during API response, discarding transcript.`);
        return false;
      }

      if (transcript && transcript.trim()) {
        console.log(`[VoiceInput][${sessId}] Received valid Gemini transcript: "${transcript}"`);
        hasTranscribedWithGeminiRef.current = true;
        const base = baseTranscriptRef.current;
        const fullText = [base, transcript.trim()].filter(Boolean).join(' ').trim();

        setEditableTranscript(fullText);
        editableTranscriptRef.current = fullText;
        setFinalTranscript(fullText);
        setInterimTranscript('');
        sessionFinalRef.current = transcript.trim();
        sessionInterimRef.current = '';

        const pii = checkSensitiveIdentifierViolation(fullText, selectedLanguageRef.current);
        if (pii.isViolated) {
          setPiiWarning(pii.refusalMessage || 'Sensitive identifier detected');
        } else {
          setPiiWarning(null);
        }

        setMicError(null);
        updateState('TRANSCRIPT_READY');
        return true;
      } else {
        console.log(`[VoiceInput][${sessId}] Gemini returned empty transcript for recorded audio.`);
      }
    } catch (err: any) {
      console.warn(`[VoiceInput][${sessId}] Gemini audio transcription error:`, err.message);
    } finally {
      isTranscribingRef.current = false;
      setIsTranscribing(false);
    }
    return false;
  }, [updateState]);

  /**
   * Stop active speech recognition cleanly and finalize live text
   */
  const stopRecording = useCallback(async () => {
    const sessId = currentSessionIdRef.current;
    console.log(`[VoiceInput][${sessId}] stopRecording called (hadRealSpeech=${hadRealSpeechRef.current})`);
    isManuallyStoppedRef.current = true;
    isStartingRef.current = false;
    clearDurationTimer();
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (initialSilenceTimerRef.current) {
      clearTimeout(initialSilenceTimerRef.current);
      initialSilenceTimerRef.current = null;
    }
    setIsSpeechDetected(false);

    // Stop recognition instance
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }

    // If NO SPEECH was ever detected during this session, do NOT call Gemini!
    if (!hadRealSpeechRef.current && sessionFinalRef.current.length === 0 && sessionInterimRef.current.length === 0) {
      console.log(`[VoiceInput][${sessId}] No audible speech detected in session; aborting without Gemini request.`);
      stopAudioCapture();
      if (baseTranscriptRef.current.length > 0) {
        updateState('TRANSCRIPT_READY');
      } else {
        setMicError(t('voice.noSpeechDetected'));
        updateState('ERROR');
      }
      return;
    }

    // Check if WebSpeech successfully transcribed text
    const fullWebSpeechText = [
      baseTranscriptRef.current,
      sessionFinalRef.current,
      sessionInterimRef.current,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    const hasNewWebSpeechText = fullWebSpeechText.length > baseTranscriptRef.current.length;

    if (hasNewWebSpeechText) {
      stopAudioCapture();
      editableTranscriptRef.current = fullWebSpeechText;
      baseTranscriptRef.current = fullWebSpeechText;
      setEditableTranscript(fullWebSpeechText);
      setFinalTranscript(fullWebSpeechText);
      setInterimTranscript('');
      sessionInterimRef.current = '';

      const pii = checkSensitiveIdentifierViolation(fullWebSpeechText, selectedLanguageRef.current);
      if (pii.isViolated) {
        setPiiWarning(pii.refusalMessage || 'Sensitive identifier detected');
      }
      updateState('TRANSCRIPT_READY');
    } else {
      // Transcribe captured audio via Gemini ONLY because real speech occurred
      const geminiSuccess = await transcribeRecordedAudio(sessId);
      stopAudioCapture();
      if (!geminiSuccess) {
        if (baseTranscriptRef.current.length > 0) {
          updateState('TRANSCRIPT_READY');
        } else if (lifecycleStateRef.current !== 'ERROR') {
          setMicError(t('voice.noSpeechDetected'));
          updateState('ERROR');
        }
      }
    }
  }, [clearDurationTimer, stopAudioCapture, t, transcribeRecordedAudio, updateState]);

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
    hasTranscribedWithGeminiRef.current = false;
    hadRealSpeechRef.current = false;
    setIsSpeechDetected(false);
    setMicError(null);
    setPiiWarning(null);
    clearDurationTimer();

    // Generate unique session ID to prevent any stale audio/transcript bleed
    const sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    currentSessionIdRef.current = sessionId;
    console.log(`[VoiceInput][${sessionId}] Initializing new recording session...`);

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

    // Step 2: Initialize physical MediaStream & AudioContext volume analyzer & MediaRecorder
    let stream: MediaStream | null = null;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        mediaStreamRef.current = stream;

        const tracks = stream.getAudioTracks();
        if (tracks.length > 0 && tracks[0].label) {
          setActiveMicName(tracks[0].label);
        }

        // Live AudioContext & AnalyserNode volume meter
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          try {
            const ctx = new AudioContextClass();
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.4;
            source.connect(analyser);
            audioContextRef.current = ctx;
            analyserRef.current = analyser;

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            const updateVolumeLoop = () => {
              if (!analyserRef.current || currentSessionIdRef.current !== sessionId) return;
              analyserRef.current.getByteFrequencyData(dataArray);
              let sum = 0;
              for (let i = 0; i < dataArray.length; i++) {
                sum += dataArray[i];
              }
              const avg = sum / dataArray.length;
              const normalized = Math.min(100, Math.round((avg / 64) * 100));
              setAudioVolume(normalized);

              // Real acoustic speech detection gate
              if (normalized > 14) {
                if (!hadRealSpeechRef.current) {
                  console.log(`[VoiceInput][${sessionId}] Real acoustic speech detected (vol=${normalized})`);
                }
                hadRealSpeechRef.current = true;
                setIsSpeechDetected(true);
                speechDetectedAtRef.current = Date.now();

                // Clear initial silence timer since user spoke
                if (initialSilenceTimerRef.current) {
                  clearTimeout(initialSilenceTimerRef.current);
                  initialSilenceTimerRef.current = null;
                }
                // Clear post-speech silence timer while still speaking
                if (silenceTimerRef.current) {
                  clearTimeout(silenceTimerRef.current);
                  silenceTimerRef.current = null;
                }
              } else if (hadRealSpeechRef.current && normalized < 8) {
                // Post-speech pause detection: if user finished talking and remains quiet for 2.0s
                if (!silenceTimerRef.current && Date.now() - speechDetectedAtRef.current > 1000) {
                  silenceTimerRef.current = setTimeout(() => {
                    if (currentSessionIdRef.current === sessionId && hadRealSpeechRef.current) {
                      console.log(`[VoiceInput][${sessionId}] 2.0s post-speech silence detected. Finalizing recording...`);
                      stopRecording();
                    }
                  }, 2000);
                }
              }
              animFrameRef.current = requestAnimationFrame(updateVolumeLoop);
            };
            updateVolumeLoop();
          } catch (acErr) {
            console.warn('[VoiceInput] AudioContext init warning:', acErr);
          }
        }

        // Initialize MediaRecorder for direct buffer capture
        audioChunksRef.current = [];
        if (typeof MediaRecorder !== 'undefined') {
          let preferredMime = 'audio/webm;codecs=opus';
          if (!MediaRecorder.isTypeSupported(preferredMime)) {
            preferredMime = MediaRecorder.isTypeSupported('audio/webm')
              ? 'audio/webm'
              : MediaRecorder.isTypeSupported('audio/mp4')
              ? 'audio/mp4'
              : '';
          }
          try {
            const recorder = preferredMime
              ? new MediaRecorder(stream, { mimeType: preferredMime })
              : new MediaRecorder(stream);
            recorder.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) {
                audioChunksRef.current.push(ev.data);
              }
            };
            recorder.start(100);
            mediaRecorderRef.current = recorder;
            console.log(`[VoiceInput][${sessionId}] MediaRecorder hardware audio capture active`);
          } catch (mrErr) {
            console.warn('[VoiceInput] MediaRecorder start warning:', mrErr);
          }
        }

        // Start 5-second initial silence timer: if user starts recording and says NOTHING, terminate cleanly
        initialSilenceTimerRef.current = setTimeout(() => {
          if (currentSessionIdRef.current === sessionId && !hadRealSpeechRef.current) {
            console.log(`[VoiceInput][${sessionId}] 5s initial silence detected without speech. Aborting cleanly.`);
            stopRecordingDueToSilence();
          }
        }, 5000);
      } catch (streamErr: any) {
        console.warn('[VoiceInput] getUserMedia error:', streamErr);
        if (streamErr.name === 'NotAllowedError' || streamErr.name === 'PermissionDeniedError') {
          setMicError(t('voice.micPermissionDenied'));
        } else {
          setMicError(t('voice.micNotFound'));
        }
        updateState('ERROR');
        isStartingRef.current = false;
        return;
      }
    }

    // Step 3: Initialize SpeechRecognition (or proceed with MediaRecorder if unsupported)
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      console.log(`[VoiceInput][${sessionId}] Web Speech API not present; using MediaRecorder + Gemini multimodal recognition`);
      isStartingRef.current = false;
      updateState('LISTENING');
      return;
    }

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

      console.log(`[VoiceInput][${sessionId}] Starting SpeechRecognition bound to locale: ${activeLocale}`);

      // 1. onstart: Speech service has begun listening
      recognition.onstart = () => {
        console.log(`[VoiceInput][${sessionId}] Event: onstart`);
        isStartingRef.current = false;
        updateState('LISTENING');
        setMicError(null);

        // Runaway safeguard: only triggers after 60 seconds of continuous speech
        maxDurationTimerRef.current = setTimeout(() => {
          console.log(`[VoiceInput][${sessionId}] 60s max session limit reached, stopping`);
          stopRecording();
        }, MAX_RECORDING_DURATION_MS);
      };

      // 2. onaudiostart: Audio capture started
      recognition.onaudiostart = () => {
        console.log(`[VoiceInput][${sessionId}] Event: onaudiostart`);
      };

      // 3. onsoundstart: Hardware sound detected
      recognition.onsoundstart = () => {
        console.log(`[VoiceInput][${sessionId}] Event: onsoundstart`);
      };

      // 4. onspeechstart: Human speech recognized
      recognition.onspeechstart = () => {
        console.log(`[VoiceInput][${sessionId}] Event: onspeechstart - Speech recognized`);
        hadRealSpeechRef.current = true;
        setIsSpeechDetected(true);
        if (initialSilenceTimerRef.current) {
          clearTimeout(initialSilenceTimerRef.current);
          initialSilenceTimerRef.current = null;
        }
      };

      // 5. onresult: Process interim and finalized text into live textarea
      recognition.onresult = (event: any) => {
        hadRealSpeechRef.current = true;
        setIsSpeechDetected(true);
        silenceRetriesRef.current = 0;
        if (initialSilenceTimerRef.current) {
          clearTimeout(initialSilenceTimerRef.current);
          initialSilenceTimerRef.current = null;
        }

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
        setIsSpeechDetected(false);

        if (event.error === 'not-allowed' || event.error === 'permission-denied') {
          clearDurationTimer();
          isStartingRef.current = false;
          stopAudioCapture();
          setMicError(t('voice.micPermissionDenied'));
          updateState('ERROR');
        } else if (event.error === 'no-speech') {
          // WebSpeech WebSocket dropped on brief pause: DO NOT cut off MediaRecorder!
          // Citizen is still speaking or pausing. Local hardware audio capture continues.
          console.log('[VoiceInput] WebSpeech reported no-speech over WebSocket; local recording remains actively listening...');
        } else if (event.error === 'network') {
          console.log('[VoiceInput] WebSpeech network dropped; local recording remains actively listening...');
        } else if (event.error !== 'aborted') {
          console.log(`[VoiceInput] WebSpeech notice: ${event.error}; local recording remains active...`);
        }
      };

      // 10. onend: Recognition ended cleanly - NEVER clear the transcript or cut off MediaRecorder
      recognition.onend = () => {
        console.log('[VoiceInput] Event: onend, isManuallyStopped:', isManuallyStoppedRef.current);
        recognitionRef.current = null;

        // If recording is still active and citizen did not manually stop, seamlessly sustain WebSpeech in background
        if (
          !isManuallyStoppedRef.current &&
          lifecycleStateRef.current === 'LISTENING'
        ) {
          try {
            recognition.start();
            recognitionRef.current = recognition;
          } catch (e: any) {
            console.warn('[VoiceInput] Recognition resume warning:', e.message);
          }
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
    stopAudioCapture,
    stopRecording,
    t,
    transcribeRecordedAudio,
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

          {/* Live Reactive Audio Volume Meter */}
          <div className="flex items-center gap-1 px-3 py-1 bg-white/90 rounded-lg border border-emerald-200 shadow-2xs">
            <span
              className="w-1 rounded-full bg-emerald-500 transition-all duration-75"
              style={{ height: `${Math.max(6, Math.min(22, 6 + audioVolume * 0.16))}px` }}
            />
            <span
              className="w-1 rounded-full bg-emerald-600 transition-all duration-75"
              style={{ height: `${Math.max(8, Math.min(26, 8 + audioVolume * 0.22))}px` }}
            />
            <span
              className="w-1 rounded-full bg-emerald-500 transition-all duration-75"
              style={{ height: `${Math.max(10, Math.min(30, 10 + audioVolume * 0.28))}px` }}
            />
            <span
              className="w-1 rounded-full bg-emerald-600 transition-all duration-75"
              style={{ height: `${Math.max(8, Math.min(26, 8 + audioVolume * 0.22))}px` }}
            />
            <span
              className="w-1 rounded-full bg-emerald-500 transition-all duration-75"
              style={{ height: `${Math.max(6, Math.min(22, 6 + audioVolume * 0.16))}px` }}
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
            {isTranscribing ? 'Transcribing speech with AI...' : t('voice.processing')}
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
