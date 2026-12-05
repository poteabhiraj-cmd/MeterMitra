import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  ImagePlus,
  Mic,
  Pause,
  RefreshCw,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { ErrorBanner } from '../components/ErrorBanner';
import { useTrip } from '../context/TripContext';
import { useRecorder } from '../hooks/useRecorder';
import { formatMessage } from '../i18n/useI18n';
import {
  extractEvidenceMultipart,
  type ExtractApiResponse,
  type ExtractedPayload,
} from '../lib/apiClient';

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const ISSUE_LABELS: Record<ExtractedPayload['issue_type'], string> = {
  overcharged: 'Overcharging & refusal',
  refused_meter: 'Refusal to use meter',
  refused_to_go: 'Refusal to ply',
  rude: 'Rude behaviour',
  other: 'Fare discrepancy',
};

export function RecordEvidencePage() {
  const navigate = useNavigate();
  const {
    lang,
    setLang,
    t,
    fromPlace,
    toPlace,
    routeSummary,
    fareBreakdown,
    departureTime,
    bigBags,
    setRecordedEvidence,
  } = useTrip();

  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const cameraRollId = useId();

  const [isAnalysing, setIsAnalysing] = useState(false);
  const [extractResult, setExtractResult] = useState<ExtractApiResponse | null>(null);
  const [geminiError, setGeminiError] = useState<string | null>(null);

  const runServerExtraction = useCallback(
    async (payload: {
      videoBlob: Blob | null;
      voiceBlob: Blob | null;
      photoBlob: Blob | null;
      durationSec: number;
    }) => {
      if (!payload.videoBlob && !payload.voiceBlob && !payload.photoBlob) return;
      setIsAnalysing(true);
      setGeminiError(null);
      try {
        const res = await extractEvidenceMultipart({
          video: payload.videoBlob,
          voice: payload.voiceBlob,
          photo: payload.photoBlob,
          context: {
            from: fromPlace.shortName,
            to: toPlace.shortName,
            km: routeSummary?.distanceKm ?? 4.8,
            rtoFare: fareBreakdown.total,
            rangeHigh: fareBreakdown.rangeHigh,
            tripTime: departureTime,
            bags: bigBags,
            language: lang,
          },
        });
        setExtractResult(res);
        setRecordedEvidence({
          videoBlob: payload.videoBlob,
          photoBlob: payload.photoBlob,
          videoDurationSec: payload.durationSec,
          voiceBlob: payload.voiceBlob,
          extraction: res.extracted,
        });
      } catch (err) {
        setGeminiError(
          err instanceof Error
            ? err.message
            : 'Could not reach Gemini extraction service.',
        );
        setRecordedEvidence({
          videoBlob: payload.videoBlob,
          photoBlob: payload.photoBlob,
          videoDurationSec: payload.durationSec,
          voiceBlob: payload.voiceBlob,
          extraction: null,
        });
      } finally {
        setIsAnalysing(false);
      }
    },
    [
      bigBags,
      departureTime,
      fareBreakdown.rangeHigh,
      fareBreakdown.total,
      fromPlace.shortName,
      lang,
      routeSummary?.distanceKm,
      setRecordedEvidence,
      toPlace.shortName,
    ],
  );

  const recorder = useRecorder((captured) => {
    void runServerExtraction(captured);
  });

  useEffect(() => {
    void recorder.startVideoRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (liveVideoRef.current && recorder.liveStream) {
      liveVideoRef.current.srcObject = recorder.liveStream;
    }
  }, [recorder.liveStream]);

  const handleStopOrStart = () => {
    if (recorder.isRecordingVideo) {
      recorder.stopVideoRecording();
    } else {
      setExtractResult(null);
      setGeminiError(null);
      void recorder.startVideoRecording();
    }
  };

  return (
    <div className="min-h-dvh bg-slate-900">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-[#111418] text-white shadow-2xl">
        {/* Purple Header */}
        <header
          className="flex h-[64px] items-center justify-between bg-[#4B1F78] px-4"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          <button
            type="button"
            aria-label="Close camera"
            onClick={() => navigate(-1)}
            className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white"
          >
            <X size={20} aria-hidden="true" />
          </button>

          <span className="text-[20px] font-extrabold tracking-tight">
            {t.appName}
          </span>

          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'mr' : 'en')}
            className="rounded-full bg-white/20 px-3 py-1 text-[12px] font-bold uppercase text-white"
          >
            {lang.toUpperCase()}
          </button>
        </header>

        {/* Sub-bar */}
        <div className="flex items-center justify-between bg-[#3A165F] px-4 py-2 text-[12px] font-bold tracking-wider uppercase">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full bg-[#E53935] ${
                recorder.isRecordingVideo ? 'animate-pulse' : 'opacity-50'
              }`}
            />
            <span>
              {recorder.isRecordingVideo
                ? t.record.liveBanner
                : t.record.readyBanner}
            </span>
          </div>
          <span className="font-mono">
            {formatTimer(recorder.videoSeconds)} /{' '}
            {formatTimer(recorder.maxVideoSeconds)}
          </span>
        </div>

        {/* Full-bleed Camera Preview or Recorded Clip Preview */}
        <div className="relative flex-1 overflow-hidden bg-black">
          {recorder.previewUrl && !recorder.isRecordingVideo ? (
            <video
              src={recorder.previewUrl}
              controls
              playsInline
              className="h-full w-full object-contain bg-black"
            />
          ) : (
            <video
              ref={liveVideoRef}
              autoPlay
              muted
              playsInline
              className="h-full w-full object-cover opacity-85"
            />
          )}

          {/* Center Alignment Bracket */}
          {!recorder.previewUrl && (
            <div className="pointer-events-none absolute inset-x-0 top-[14%] flex flex-col items-center px-8">
              <div className="relative h-32 w-full max-w-[280px]">
                <span className="absolute left-0 top-0 h-6 w-6 rounded-tl-md border-l-4 border-t-4 border-white" />
                <span className="absolute right-0 top-0 h-6 w-6 rounded-tr-md border-r-4 border-t-4 border-white" />
                <span className="absolute bottom-0 left-0 h-6 w-6 rounded-bl-md border-b-4 border-l-4 border-white" />
                <span className="absolute bottom-0 right-0 h-6 w-6 rounded-br-md border-b-4 border-r-4 border-white" />
              </div>
              <span className="mt-2 rounded-full bg-black/60 px-3 py-1 text-[13px] font-semibold text-white">
                {t.record.alignPlate}
              </span>
            </div>
          )}

          {/* Animated Audio Waveform + Center Mic Button */}
          <div className="pointer-events-none absolute inset-x-0 top-[53%] flex items-center justify-center gap-2 px-6">
            <div className="flex h-10 items-center gap-1" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((bar) => (
                <span
                  key={bar}
                  style={{ animationDelay: `${bar * 120}ms` }}
                  className={`w-1 rounded-full bg-[#12A7C4] ${
                    recorder.isRecordingVideo || recorder.isRecordingVoice
                      ? 'wave-bar h-8'
                      : 'h-2 opacity-60'
                  }`}
                />
              ))}
            </div>
            <div className="grid h-14 w-14 place-items-center rounded-full bg-white text-[#4B1F78] shadow-lg">
              <Mic size={24} aria-hidden="true" />
            </div>
            <div className="flex h-10 items-center gap-1" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((bar) => (
                <span
                  key={bar}
                  style={{ animationDelay: `${(5 - bar) * 120}ms` }}
                  className={`w-1 rounded-full bg-[#12A7C4] ${
                    recorder.isRecordingVideo || recorder.isRecordingVoice
                      ? 'wave-bar h-8'
                      : 'h-2 opacity-60'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Dark Translucent Instruction Box */}
          <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-[16px] bg-black/70 px-4 py-3 text-center text-[14px] text-white backdrop-blur-sm">
            {t.record.instruction}
          </div>

          {/* Camera Denied State */}
          {recorder.cameraDenied && (
            <div className="absolute inset-x-4 top-4">
              <ErrorBanner
                title={t.record.cameraDeniedTitle}
                message={t.record.cameraDeniedMsg}
                retryLabel={t.fareCheck.retry}
                onRetry={() => void recorder.startVideoRecording()}
              />
            </div>
          )}
        </div>

        {/* Post-stop Analysis / Results Drawer */}
        {(isAnalysing || extractResult || geminiError) && (
          <section className="space-y-3 border-t border-white/10 bg-[#1B1F26] p-4">
            {isAnalysing && (
              <div className="space-y-2.5 rounded-[16px] bg-white/10 p-4" aria-live="polite">
                <div className="text-[15px] font-bold text-[#12A7C4]">
                  {t.record.analysing}
                </div>
                <div className="h-3 w-3/4 animate-pulse rounded bg-white/20" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-white/20" />
              </div>
            )}

            {geminiError && (
              <div className="space-y-2">
                <ErrorBanner
                  title={t.record.geminiErrorTitle}
                  message={geminiError}
                  retryLabel={t.fareCheck.retry}
                  onRetry={() =>
                    void runServerExtraction({
                      videoBlob: recorder.videoBlob,
                      voiceBlob: recorder.voiceBlob,
                      photoBlob: recorder.photoBlob,
                      durationSec: recorder.videoSeconds || 14,
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() => navigate('/complaint')}
                  className="flex h-[52px] w-full items-center justify-center rounded-[16px] bg-[#1E8E3E] px-4 text-[15px] font-bold text-white"
                >
                  {t.record.continueManual}
                </button>
              </div>
            )}

            {extractResult && !isAnalysing && (
              <div className="space-y-3">
                {extractResult.extracted.needs_retake && (
                  <div className="flex items-center justify-between gap-2 rounded-[14px] border-2 border-[#D98E1A] bg-[#FFF4E3] p-3 text-[#111418]">
                    <span className="text-[13px] font-bold">
                      {t.record.retakeBanner}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setExtractResult(null);
                        recorder.resetPreview();
                        void recorder.startVideoRecording();
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#D98E1A] px-3 py-1.5 text-[12px] font-bold text-white"
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      {t.record.retakeBtn}
                    </button>
                  </div>
                )}

                <div className="rounded-[16px] bg-white p-3.5 text-[#111418]">
                  <p className="text-[14px] font-medium">
                    👂 <span className="font-bold">{t.record.heard}:</span> “
                    {extractResult.extracted.transcript_summary}”
                  </p>
                  {extractResult.extracted.vehicle_number && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[14px] font-extrabold text-[#1E8E3E]">
                      <Check size={16} aria-hidden="true" />
                      {t.record.identified}: {extractResult.extracted.vehicle_number}
                    </p>
                  )}
                </div>

                <p className="text-[13px] text-white/80">
                  {formatMessage(t.record.summaryLine, {
                    duration: `${formatTimer(recorder.videoSeconds)}s`,
                    plate: extractResult.extracted.vehicle_number || 'Pending',
                    incident: ISSUE_LABELS[extractResult.extracted.issue_type],
                  })}
                </p>

                <button
                  type="button"
                  onClick={() => navigate('/complaint')}
                  className="flex h-[56px] w-full items-center justify-center rounded-[16px] bg-[#1E8E3E] px-4 text-[16px] font-extrabold text-white shadow-lg"
                >
                  {t.record.generateComplaint}
                </button>
              </div>
            )}
          </section>
        )}

        {/* Bottom Controls Row */}
        <footer
          className="grid grid-cols-3 items-center gap-2 border-t border-white/10 bg-[#111418] px-4 py-4"
          style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
        >
          {/* Left: Camera Roll */}
          <div className="flex flex-col items-center gap-1">
            <label
              htmlFor={cameraRollId}
              className="grid h-14 w-14 cursor-pointer place-items-center rounded-full bg-white text-[#111418] shadow-md"
            >
              <ImagePlus size={22} aria-hidden="true" />
            </label>
            <input
              id={cameraRollId}
              type="file"
              accept="video/*,image/*"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void recorder.handleCameraRollFile(f);
                e.currentTarget.value = '';
              }}
            />
            <span className="text-[11px] font-semibold text-white/85">
              {t.record.cameraRoll}
            </span>
          </div>

          {/* Center: Big Red->Purple Stop/Start Button */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={handleStopOrStart}
              aria-label={
                recorder.isRecordingVideo
                  ? t.record.tapToStop
                  : t.record.tapToStart
              }
              className="relative grid h-[70px] w-[70px] place-items-center rounded-full border-4 border-white shadow-xl"
              style={{
                background: 'linear-gradient(135deg, #E53935 0%, #4B1F78 100%)',
              }}
            >
              {recorder.isRecordingVideo ? (
                <Pause size={26} fill="#FFFFFF" color="#FFFFFF" aria-hidden="true" />
              ) : (
                <RefreshCw size={24} color="#FFFFFF" aria-hidden="true" />
              )}
              <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-[#E53935]" />
            </button>
            <span className="text-[11px] font-extrabold tracking-wide text-white">
              {recorder.isRecordingVideo
                ? t.record.tapToStop
                : t.record.tapToStart}
            </span>
          </div>

          {/* Right: Add Voice Note (audio-only, max 60s) */}
          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              onClick={() => void recorder.toggleVoiceRecording()}
              className={`grid h-14 w-14 place-items-center rounded-full shadow-md ${
                recorder.isRecordingVoice
                  ? 'bg-[#E53935] text-white'
                  : 'bg-white text-[#111418]'
              }`}
            >
              {recorder.isRecordingVoice ? (
                <Square size={20} aria-hidden="true" />
              ) : (
                <Mic size={22} aria-hidden="true" />
              )}
            </button>
            <span className="text-[11px] font-semibold text-white/85">
              {recorder.isRecordingVoice
                ? `${t.record.stopVoiceNote} (${formatTimer(recorder.voiceSeconds)})`
                : t.record.addVoiceNote}
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
