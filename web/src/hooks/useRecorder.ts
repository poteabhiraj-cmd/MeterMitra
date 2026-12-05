import { useCallback, useEffect, useRef, useState } from 'react';
import { loadEvidenceFromDb, saveEvidenceToDb } from '../lib/evidenceDb';

const MAX_VIDEO_SECONDS = 30;
const MAX_VOICE_SECONDS = 60;
const VIDEO_BITRATE_BPS = 1_500_000;

function pickVideoMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const order = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
  return order.find((m) => MediaRecorder.isTypeSupported(m));
}

export interface RecorderState {
  cameraDenied: boolean;
  isRecordingVideo: boolean;
  isRecordingVoice: boolean;
  videoSeconds: number;
  voiceSeconds: number;
  maxVideoSeconds: number;
  maxVoiceSeconds: number;
  videoBlob: Blob | null;
  voiceBlob: Blob | null;
  photoBlob: Blob | null;
  previewUrl: string | null;
  photoPreviewUrl: string | null;
  liveStream: MediaStream | null;
  startVideoRecording: () => Promise<void>;
  stopVideoRecording: () => void;
  toggleVoiceRecording: () => Promise<void>;
  handleCameraRollFile: (file: File) => Promise<void>;
  resetPreview: () => void;
}

export function useRecorder(
  onCaptureComplete?: (payload: {
    videoBlob: Blob | null;
    voiceBlob: Blob | null;
    photoBlob: Blob | null;
    durationSec: number;
  }) => void,
): RecorderState {
  const [cameraDenied, setCameraDenied] = useState(false);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [videoSeconds, setVideoSeconds] = useState(0);
  const [voiceSeconds, setVoiceSeconds] = useState(0);

  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [liveStream, setLiveStream] = useState<MediaStream | null>(null);

  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const videoTimerRef = useRef<number | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const voiceChunksRef = useRef<Blob[]>([]);
  const previewUrlRef = useRef<string | null>(null);
  const photoUrlRef = useRef<string | null>(null);

  // Restore persisted blobs from IndexedDB on mount
  useEffect(() => {
    let active = true;
    void loadEvidenceFromDb().then((stored) => {
      if (!active || !stored) return;
      if (stored.videoBlob) {
        const url = URL.createObjectURL(stored.videoBlob);
        previewUrlRef.current = url;
        setVideoBlob(stored.videoBlob);
        setPreviewUrl(url);
        setVideoSeconds(stored.durationSec);
      }
      if (stored.voiceBlob) setVoiceBlob(stored.voiceBlob);
      if (stored.photoBlob) {
        const pUrl = URL.createObjectURL(stored.photoBlob);
        photoUrlRef.current = pUrl;
        setPhotoBlob(stored.photoBlob);
        setPhotoPreviewUrl(pUrl);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const stopStreams = useCallback(() => {
    if (videoTimerRef.current !== null) {
      window.clearInterval(videoTimerRef.current);
      videoTimerRef.current = null;
    }
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    videoStreamRef.current?.getTracks().forEach((t) => t.stop());
    videoStreamRef.current = null;
    voiceStreamRef.current?.getTracks().forEach((t) => t.stop());
    voiceStreamRef.current = null;
    setLiveStream(null);
  }, []);

  useEffect(() => {
    return () => {
      if (videoRecorderRef.current?.state === 'recording') {
        videoRecorderRef.current.onstop = null;
        videoRecorderRef.current.stop();
      }
      if (voiceRecorderRef.current?.state === 'recording') {
        voiceRecorderRef.current.onstop = null;
        voiceRecorderRef.current.stop();
      }
      stopStreams();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    };
  }, [stopStreams]);

  const startVideoRecording = useCallback(async () => {
    setCameraDenied(false);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
      setPreviewUrl(null);
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setCameraDenied(true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: 1280, height: 720 },
        audio: true,
      });
      videoStreamRef.current = stream;
      setLiveStream(stream);
      videoChunksRef.current = [];

      const mimeType = pickVideoMimeType();
      const options: MediaRecorderOptions = {
        videoBitsPerSecond: VIDEO_BITRATE_BPS,
      };
      if (mimeType) options.mimeType = mimeType;

      const recorder = new MediaRecorder(stream, options);
      videoRecorderRef.current = recorder;
      let count = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) videoChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        if (videoTimerRef.current !== null) {
          window.clearInterval(videoTimerRef.current);
          videoTimerRef.current = null;
        }
        setIsRecordingVideo(false);
        stream.getTracks().forEach((t) => t.stop());
        videoStreamRef.current = null;
        setLiveStream(null);

        const durationSec = Math.max(1, count);
        const blob = new Blob(videoChunksRef.current, {
          type: recorder.mimeType || mimeType || 'video/webm',
        });
        const nextUrl = URL.createObjectURL(blob);
        previewUrlRef.current = nextUrl;
        setVideoBlob(blob);
        setPreviewUrl(nextUrl);
        setVideoSeconds(durationSec);

        void saveEvidenceToDb({
          videoBlob: blob,
          voiceBlob,
          photoBlob,
          durationSec,
          updatedAt: Date.now(),
        });

        onCaptureComplete?.({
          videoBlob: blob,
          voiceBlob,
          photoBlob,
          durationSec,
        });
      };

      setVideoSeconds(0);
      recorder.start(500);
      setIsRecordingVideo(true);

      videoTimerRef.current = window.setInterval(() => {
        count += 1;
        setVideoSeconds(count);
        if (count >= MAX_VIDEO_SECONDS && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 1000);
    } catch {
      setCameraDenied(true);
    }
  }, [onCaptureComplete, photoBlob, voiceBlob]);

  const stopVideoRecording = useCallback(() => {
    if (videoRecorderRef.current?.state === 'recording') {
      videoRecorderRef.current.stop();
    }
  }, []);

  const toggleVoiceRecording = useCallback(async () => {
    if (isRecordingVoice && voiceRecorderRef.current?.state === 'recording') {
      voiceRecorderRef.current.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      voiceChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      voiceRecorderRef.current = recorder;
      let count = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        if (voiceTimerRef.current !== null) {
          window.clearInterval(voiceTimerRef.current);
          voiceTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        voiceStreamRef.current = null;
        setIsRecordingVoice(false);

        const blob = new Blob(voiceChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        setVoiceBlob(blob);
        void saveEvidenceToDb({
          videoBlob,
          voiceBlob: blob,
          photoBlob,
          durationSec: videoSeconds || count,
          updatedAt: Date.now(),
        });
      };

      setVoiceSeconds(0);
      recorder.start(500);
      setIsRecordingVoice(true);

      voiceTimerRef.current = window.setInterval(() => {
        count += 1;
        setVoiceSeconds(count);
        if (count >= MAX_VOICE_SECONDS && recorder.state === 'recording') {
          recorder.stop();
        }
      }, 1000);
    } catch {
      setIsRecordingVoice(false);
    }
  }, [isRecordingVoice, photoBlob, videoBlob, videoSeconds]);

  const handleCameraRollFile = useCallback(
    async (file: File) => {
      if (videoRecorderRef.current?.state === 'recording') {
        videoRecorderRef.current.onstop = null;
        videoRecorderRef.current.stop();
      }
      stopStreams();
      setIsRecordingVideo(false);

      if (file.type.startsWith('image/')) {
        if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
        const url = URL.createObjectURL(file);
        photoUrlRef.current = url;
        setPhotoBlob(file);
        setPhotoPreviewUrl(url);
        await saveEvidenceToDb({
          videoBlob,
          voiceBlob,
          photoBlob: file,
          durationSec: videoSeconds || 0,
          updatedAt: Date.now(),
        });
        onCaptureComplete?.({
          videoBlob,
          voiceBlob,
          photoBlob: file,
          durationSec: videoSeconds || 0,
        });
      } else {
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const url = URL.createObjectURL(file);
        previewUrlRef.current = url;
        setVideoBlob(file);
        setPreviewUrl(url);
        setVideoSeconds(14);
        await saveEvidenceToDb({
          videoBlob: file,
          voiceBlob,
          photoBlob,
          durationSec: 14,
          updatedAt: Date.now(),
        });
        onCaptureComplete?.({
          videoBlob: file,
          voiceBlob,
          photoBlob,
          durationSec: 14,
        });
      }
    },
    [onCaptureComplete, photoBlob, stopStreams, videoBlob, videoSeconds, voiceBlob],
  );

  const resetPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setVideoBlob(null);
    setVideoSeconds(0);
  }, []);

  return {
    cameraDenied,
    isRecordingVideo,
    isRecordingVoice,
    videoSeconds,
    voiceSeconds,
    maxVideoSeconds: MAX_VIDEO_SECONDS,
    maxVoiceSeconds: MAX_VOICE_SECONDS,
    videoBlob,
    voiceBlob,
    photoBlob,
    previewUrl,
    photoPreviewUrl,
    liveStream,
    startVideoRecording,
    stopVideoRecording,
    toggleVoiceRecording,
    handleCameraRollFile,
    resetPreview,
  };
}
