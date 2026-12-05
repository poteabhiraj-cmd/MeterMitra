import { useEffect, useId, useState } from 'react';
import { Check, ChevronDown, KeyRound, X } from 'lucide-react';
import { getBrowserMapsKey, saveSessionBrowserMapsKey } from '../lib/mapsService';

interface KeyStatusResponse {
  devEditable: boolean;
  hasGeminiKey: boolean;
  hasMapsServerKey: boolean;
  hasMapsBrowserKey: boolean;
}

interface ApiKeysCornerWidgetProps {
  onBrowserMapsKeyUpdated: (newKey: string) => void;
}

export function ApiKeysCornerWidget({
  onBrowserMapsKeyUpdated,
}: ApiKeysCornerWidgetProps) {
  const [open, setOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 1024,
  );
  const [status, setStatus] = useState<KeyStatusResponse>({
    devEditable: true,
    hasGeminiKey: false,
    hasMapsServerKey: false,
    hasMapsBrowserKey: Boolean(getBrowserMapsKey()),
  });

  const [geminiInput, setGeminiInput] = useState('');
  const [mapsServerInput, setMapsServerInput] = useState('');
  const [mapsBrowserInput, setMapsBrowserInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const geminiId = useId();
  const mapsServerId = useId();
  const mapsBrowserId = useId();

  useEffect(() => {
    let active = true;
    void fetch('/api/dev/keys/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: KeyStatusResponse | null) => {
        if (!active || !data) return;
        setStatus({
          devEditable: data.devEditable,
          hasGeminiKey: data.hasGeminiKey,
          hasMapsServerKey: data.hasMapsServerKey,
          hasMapsBrowserKey: data.hasMapsBrowserKey || Boolean(getBrowserMapsKey()),
        });
      })
      .catch(() => {
        // Ignore when offline
      });
    return () => {
      active = false;
    };
  }, []);

  if (!status.devEditable) {
    return null;
  }

  const allConfigured =
    status.hasGeminiKey && status.hasMapsServerKey && status.hasMapsBrowserKey;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch('/api/dev/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          geminiApiKey: geminiInput.trim() || undefined,
          mapsServerKey: mapsServerInput.trim() || undefined,
          mapsBrowserKey: mapsBrowserInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as KeyStatusResponse & { error?: string };
      if (!res.ok) {
        setFeedback(data.error || 'Could not save keys.');
        return;
      }

      if (mapsBrowserInput.trim()) {
        saveSessionBrowserMapsKey(mapsBrowserInput.trim());
        onBrowserMapsKeyUpdated(mapsBrowserInput.trim());
      }

      setStatus((prev) => ({
        ...prev,
        hasGeminiKey: data.hasGeminiKey,
        hasMapsServerKey: data.hasMapsServerKey,
        hasMapsBrowserKey: data.hasMapsBrowserKey || Boolean(getBrowserMapsKey()),
      }));
      setGeminiInput('');
      setMapsServerInput('');
      setMapsBrowserInput('');
      setFeedback('Saved to .env & active ✓');
      window.dispatchEvent(new Event('metermitra:keys-updated'));
    } catch {
      setFeedback('Server unreachable.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside
      aria-label="API keys panel"
      className="fixed bottom-[86px] right-3 z-40 md:bottom-4 md:right-4"
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E8EC] bg-white px-3 py-2 text-[12px] font-bold text-[#111418] shadow-lg transition hover:border-[#4B1F78]"
        >
          <KeyRound size={14} className="text-[#4B1F78]" aria-hidden="true" />
          <span>API Keys</span>
          <span
            className={`h-2 w-2 rounded-full ${
              allConfigured ? 'bg-[#1E8E3E]' : 'bg-[#D98E1A]'
            }`}
          />
        </button>
      ) : (
        <div className="w-[260px] rounded-[18px] border border-[#E6E8EC] bg-white p-3.5 text-[#111418] shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-[#E6E8EC] pb-2">
            <div className="flex items-center gap-1.5 text-[13px] font-extrabold text-[#4B1F78]">
              <KeyRound size={14} aria-hidden="true" />
              <span>API Keys (.env)</span>
            </div>
            <button
              type="button"
              aria-label="Minimize API keys panel"
              onClick={() => setOpen(false)}
              className="grid h-6 w-6 place-items-center rounded-full text-[#5F6673] hover:bg-slate-100"
            >
              {open ? <ChevronDown size={15} aria-hidden="true" /> : <X size={15} />}
            </button>
          </div>

          <form onSubmit={(e) => void handleSave(e)} className="mt-2.5 space-y-2.5">
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-[#5F6673]">
                <label htmlFor={geminiId}>GEMINI_API_KEY</label>
                <span className={status.hasGeminiKey ? 'text-[#1E8E3E]' : 'text-[#D98E1A]'}>
                  {status.hasGeminiKey ? 'Set ✓' : 'Missing'}
                </span>
              </div>
              <input
                id={geminiId}
                type="password"
                autoComplete="off"
                placeholder={status.hasGeminiKey ? '•••••• (keep or replace)' : 'AIza...'}
                value={geminiInput}
                onChange={(e) => setGeminiInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E6E8EC] px-2.5 py-1.5 text-[12px]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-[#5F6673]">
                <label htmlFor={mapsServerId}>MAPS_SERVER_KEY</label>
                <span className={status.hasMapsServerKey ? 'text-[#1E8E3E]' : 'text-[#D98E1A]'}>
                  {status.hasMapsServerKey ? 'Set ✓' : 'Missing'}
                </span>
              </div>
              <input
                id={mapsServerId}
                type="password"
                autoComplete="off"
                placeholder={status.hasMapsServerKey ? '•••••• (keep or replace)' : 'AIza...'}
                value={mapsServerInput}
                onChange={(e) => setMapsServerInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E6E8EC] px-2.5 py-1.5 text-[12px]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-[#5F6673]">
                <label htmlFor={mapsBrowserId}>VITE_MAPS_BROWSER_KEY</label>
                <span className={status.hasMapsBrowserKey ? 'text-[#1E8E3E]' : 'text-[#D98E1A]'}>
                  {status.hasMapsBrowserKey ? 'Set ✓' : 'Missing'}
                </span>
              </div>
              <input
                id={mapsBrowserId}
                type="password"
                autoComplete="off"
                placeholder={status.hasMapsBrowserKey ? '•••••• (keep or replace)' : 'AIza...'}
                value={mapsBrowserInput}
                onChange={(e) => setMapsBrowserInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E6E8EC] px-2.5 py-1.5 text-[12px]"
              />
            </div>

            {feedback && (
              <p className="flex items-center gap-1 text-[11px] font-bold text-[#1E8E3E]">
                <Check size={12} aria-hidden="true" />
                <span>{feedback}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#4B1F78] py-2 text-[12px] font-bold text-white transition hover:bg-[#3A165F] disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save API Keys'}
            </button>
          </form>
        </div>
      )}
    </aside>
  );
}
