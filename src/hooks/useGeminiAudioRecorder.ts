import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';

export interface UseGeminiAudioRecorderOptions {
  languageHint?: string;
  onTranscribed: (transcript: string, modelUsed: string) => void;
  onError?: (message: string) => void;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read recorded audio data.'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio recording.'));
    reader.readAsDataURL(blob);
  });
}

export function formatRecordingTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function useGeminiAudioRecorder({
  languageHint = 'en-IN',
  onTranscribed,
  onError,
}: UseGeminiAudioRecorderOptions) {
  const { apiFetch } = useApp();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const stopTracks = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore teardown errors
      }
      stopTracks();
    };
  }, [stopTracks]);

  const transcribeBlob = useCallback(
    async (blob: Blob, explicitMime?: string) => {
      setTranscribing(true);
      try {
        if (blob.size < 100) {
          throw new Error('Recording was too short. Please speak clearly for at least 1 second.');
        }
        if (blob.size > 10 * 1024 * 1024) {
          throw new Error('Audio clip exceeds the 10 MB limit. Please use a shorter recording.');
        }
        const audioBase64 = await blobToBase64(blob);
        const rawMime = explicitMime || blob.type || 'audio/webm';
        const mimeType = rawMime.split(';')[0].trim() || 'audio/webm';

        const res = await apiFetch<{ transcript: string; modelUsed: string }>(
          '/api/ai/voice/transcribe',
          {
            method: 'POST',
            body: JSON.stringify({
              audioBase64,
              mimeType,
              languageHint,
            }),
          }
        );

        if (!res.transcript || !res.transcript.trim()) {
          throw new Error('No clear speech was detected in the recording.');
        }
        onTranscribed(res.transcript.trim(), res.modelUsed || 'gemini-3.5-transcribe');
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Audio transcription failed. Please try again.';
        onError?.(message);
      } finally {
        setTranscribing(false);
      }
    },
    [apiFetch, languageHint, onTranscribed, onError]
  );

  const startRecording = useCallback(async () => {
    if (recording || transcribing) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      onError?.(
        'Microphone recording is not available in this browser. You can upload an audio file or type your description.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime =
        preferredTypes.find((type) => MediaRecorder.isTypeSupported(type)) || '';

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const mime = recorder.mimeType || supportedMime || 'audio/webm';
        const audioBlob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        stopTracks();
        setRecording(false);
        setElapsedSeconds(0);
        void transcribeBlob(audioBlob, mime);
      };

      recorder.onerror = () => {
        stopTracks();
        setRecording(false);
        setElapsedSeconds(0);
        onError?.('Microphone recording encountered an error. Please try again.');
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecording(true);
      setElapsedSeconds(0);

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      stopTracks();
      setRecording(false);
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Microphone access was denied. Please allow microphone permission in your browser to transcribe audio.'
          : 'Could not access microphone. Please check your device settings or upload an audio clip.';
      onError?.(msg);
    }
  }, [recording, transcribing, stopTracks, transcribeBlob, onError]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopTracks();
      setRecording(false);
    }
  }, [stopTracks]);

  const toggleRecording = useCallback(() => {
    if (recording) {
      stopRecording();
    } else {
      void startRecording();
    }
  }, [recording, startRecording, stopRecording]);

  const transcribeFile = useCallback(
    async (file: File) => {
      if (recording || transcribing) return;
      const mime = file.type || 'audio/mp3';
      await transcribeBlob(file, mime);
    },
    [recording, transcribing, transcribeBlob]
  );

  return {
    recording,
    transcribing,
    elapsedSeconds,
    startRecording,
    stopRecording,
    toggleRecording,
    transcribeFile,
  };
}
