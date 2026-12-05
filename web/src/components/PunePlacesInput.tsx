import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { PunePlace } from '../lib/mapsService';

interface PlaceSuggestion {
  placeId: string;
  label: string;
  shortName: string;
  lat?: number;
  lng?: number;
}

interface PunePlacesInputProps {
  id: string;
  listId?: string;
  value: string;
  placeholder: string;
  className?: string;
  autoFocus?: boolean;
  hasMapsKey?: boolean;
  onBlur?: () => void;
  onChangeText: (text: string) => void;
  onSelectPlace: (place: PunePlace) => void;
}

export function PunePlacesInput({
  id,
  value,
  placeholder,
  className,
  autoFocus,
  onBlur,
  onChangeText,
  onSelectPlace,
}: PunePlacesInputProps) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  const userTypedRef = useRef(false);

  useEffect(() => {
    if (!userTypedRef.current) return;
    const q = value.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/places/autocomplete?q=${encodeURIComponent(q)}`,
        );
        if (!res.ok) return;
        const json = (await res.json()) as { suggestions?: PlaceSuggestion[] };
        setSuggestions(json.suggestions ?? []);
        setDropdownOpen((json.suggestions ?? []).length > 0);
      } catch {
        // Ignore transient autocomplete error
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [value]);

  const pickSuggestion = async (item: PlaceSuggestion) => {
    userTypedRef.current = false;
    setDropdownOpen(false);
    setSuggestions([]);

    if (item.lat != null && item.lng != null) {
      onSelectPlace({
        label: item.label,
        shortName: item.shortName,
        lat: item.lat,
        lng: item.lng,
      });
      return;
    }

    setResolving(true);
    try {
      const res = await fetch(
        `/api/places/details?placeId=${encodeURIComponent(item.placeId)}&q=${encodeURIComponent(item.label)}`,
      );
      if (res.ok) {
        const place = (await res.json()) as PunePlace;
        onSelectPlace(place);
      } else {
        onChangeText(item.label);
      }
    } catch {
      onChangeText(item.label);
    } finally {
      setResolving(false);
    }
  };

  const resolveTypedQueryOnEnterOrBlur = async () => {
    const q = value.trim();
    if (!userTypedRef.current || q.length < 3) return;
    userTypedRef.current = false;
    try {
      const res = await fetch(
        `/api/places/details?q=${encodeURIComponent(q)}`,
      );
      if (res.ok) {
        const place = (await res.json()) as PunePlace;
        onSelectPlace(place);
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div className="relative flex-1">
      <input
        id={id}
        type="text"
        value={value}
        autoFocus={autoFocus}
        autoComplete="off"
        onChange={(e) => {
          userTypedRef.current = true;
          onChangeText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (suggestions.length > 0) {
              void pickSuggestion(suggestions[0]);
            } else {
              void resolveTypedQueryOnEnterOrBlur();
            }
          }
        }}
        onBlur={() => {
          window.setTimeout(() => {
            setDropdownOpen(false);
            void resolveTypedQueryOnEnterOrBlur();
            onBlur?.();
          }, 180);
        }}
        placeholder={placeholder}
        aria-busy={resolving}
        className={`w-full ${className ?? ''}`}
      />

      {dropdownOpen && suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label="Pune & PCMC place suggestions"
          className="absolute left-0 right-0 top-full z-30 mt-1.5 max-h-56 overflow-y-auto rounded-[14px] border border-[#E6E8EC] bg-white py-1 shadow-xl"
        >
          {suggestions.map((item) => (
            <li key={item.placeId}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void pickSuggestion(item);
                }}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-[13px] text-[#111418] hover:bg-slate-50"
              >
                <MapPin
                  size={14}
                  className="mt-0.5 shrink-0 text-[#4B1F78]"
                  aria-hidden="true"
                />
                <span className="font-medium leading-snug">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
