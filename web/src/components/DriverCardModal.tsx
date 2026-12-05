import { useEffect, useId, useRef } from 'react';
import { Volume2, X } from 'lucide-react';
import { formatMessage } from '../i18n/useI18n';
import { useTrip } from '../context/TripContext';

export function DriverCardModal() {
  const { driverModalOpen, setDriverModalOpen, fareBreakdown, t } = useTrip();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const fareVal = fareBreakdown.total;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (driverModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!driverModalOpen && dialog.open) {
      dialog.close();
    }
  }, [driverModalOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      dialog.returnValue = '';
      setDriverModalOpen(false);
    };
    dialog.addEventListener('close', onClose);
    return () => dialog.removeEventListener('close', onClose);
  }, [setDriverModalOpen]);

  const speakMarathi = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(
      formatMessage(t.driverCard.mrLine, { fare: fareVal }),
    );
    utterance.lang = 'mr-IN';
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto w-[calc(100vw-24px)] max-w-[410px] rounded-[24px] border border-[#E6E8EC] bg-white p-6 text-[#111418] shadow-2xl"
    >
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-[#EAF7EE] px-3 py-1 text-[13px] font-bold text-[#1E8E3E]">
          Pune RTO Tariff
        </span>
        <button
          type="button"
          aria-label={t.driverCard.close}
          onClick={() => dialogRef.current?.close()}
          className="grid h-10 w-10 place-items-center rounded-full border border-[#E6E8EC] bg-white text-[#111418]"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="mt-5 text-center">
        <h2
          id={titleId}
          className="text-[36px] font-extrabold leading-tight text-[#4B1F78]"
        >
          {formatMessage(t.driverCard.title, { fare: fareVal })}
        </h2>
        <p className="mt-1 text-[13px] font-semibold text-[#5F6673]">
          {formatMessage(t.fareCheck.fairRange, {
            low: fareBreakdown.rangeLow,
            high: fareBreakdown.rangeHigh,
          })}
        </p>
        <p className="mt-4 text-[22px] font-bold leading-snug text-[#111418]">
          {formatMessage(t.driverCard.mrLine, { fare: fareVal })}
        </p>

        <div className="mt-5 space-y-2.5 rounded-[16px] border border-[#E6E8EC] bg-slate-50 p-4 text-left">
          <p className="text-[14px] font-medium text-[#111418]">
            {formatMessage(t.driverCard.hiLine, { fare: fareVal })}
          </p>
          <p className="text-[13px] text-[#5F6673]">
            {formatMessage(t.driverCard.enLine, { fare: fareVal })}
          </p>
        </div>

        <button
          type="button"
          onClick={speakMarathi}
          className="mm-btn-primary mt-6 inline-flex w-full items-center justify-center gap-2"
        >
          <Volume2 size={20} aria-hidden="true" />
          {t.driverCard.speakBtn}
        </button>
      </div>
    </dialog>
  );
}
