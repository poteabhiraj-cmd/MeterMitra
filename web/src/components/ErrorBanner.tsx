import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBannerProps {
  title: string;
  message: string;
  retryLabel: string;
  onRetry?: () => void;
}

export function ErrorBanner({
  title,
  message,
  retryLabel,
  onRetry,
}: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-[16px] border-2 border-[#D98E1A] bg-[#FFF4E3] p-3.5 text-[14px] text-[#111418]"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          size={18}
          className="mt-0.5 shrink-0 text-[#D98E1A]"
          aria-hidden="true"
        />
        <div>
          <p className="font-bold">{title}</p>
          <p className="text-[13px] text-[#5F6673]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#D98E1A] bg-white px-2.5 py-1.5 text-[13px] font-bold text-[#D98E1A]"
        >
          <RefreshCw size={13} aria-hidden="true" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}
