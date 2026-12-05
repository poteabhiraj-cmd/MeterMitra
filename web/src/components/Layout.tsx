import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { CheckCircle2, MessageSquareWarning, TrainFront, Users } from 'lucide-react';
import { useTrip } from '../context/TripContext';
import type { LanguageCode } from '../i18n/useI18n';
import { isDemoMode } from '../lib/sendToRto';

const LANG_OPTIONS: { code: LanguageCode; label: string }[] = [
  { code: 'en', label: 'EN' },
  { code: 'mr', label: 'मराठी' },
  { code: 'hi', label: 'हिंदी' },
];

export function Layout({ children }: { children: ReactNode }) {
  const { lang, setLang, t } = useTrip();
  const demo = isDemoMode();

  return (
    <div className="min-h-dvh bg-slate-100">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col bg-white shadow-xl">
        {/* Sticky 72px Purple Header */}
        <header
          className="sticky top-0 z-30 flex h-[72px] items-center justify-between bg-[#4B1F78] px-4 text-white"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-11 w-11 flex-col items-center justify-center rounded-[12px] bg-white text-[#4B1F78] shadow-sm">
              <TrainFront size={20} strokeWidth={2.3} aria-hidden="true" />
              <span className="text-[7px] font-bold leading-none tracking-tight">
                {t.appBadgeSub}
              </span>
            </div>
            <div>
              <span className="block text-[26px] font-extrabold leading-none tracking-tight text-white sm:text-[28px]">
                {t.appName}
              </span>
              {demo && (
                <span className="mt-0.5 inline-block rounded bg-[#FFF4E3] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#D98E1A]">
                  {t.demoMode}
                </span>
              )}
            </div>
          </div>

          <div
            className="flex items-center rounded-full bg-white/10 p-1 text-[12px]"
            role="group"
            aria-label="Language switch"
          >
            {LANG_OPTIONS.map((item, idx) => {
              const active = lang === item.code;
              return (
                <div key={item.code} className="flex items-center">
                  {idx > 0 && (
                    <span className="mx-0.5 h-3.5 w-px bg-white/25" aria-hidden="true" />
                  )}
                  <button
                    type="button"
                    onClick={() => setLang(item.code)}
                    aria-pressed={active}
                    className={`rounded-full px-2 py-1 transition ${
                      active
                        ? 'bg-white/25 font-bold text-white'
                        : 'font-medium text-white/70 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                </div>
              );
            })}
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 px-4 pb-[96px] pt-4">{children}</main>

        {/* Sticky 76px Bottom Navigation */}
        <nav
          aria-label="Primary navigation"
          className="fixed bottom-0 left-1/2 z-30 grid h-[76px] w-full max-w-[430px] -translate-x-1/2 grid-cols-3 border-t border-[#E6E8EC] bg-white"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-1 text-[12px] font-semibold ${
                isActive ? 'text-[#4B1F78]' : 'text-[#5F6673]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute top-0 h-[3px] w-16 rounded-b-full bg-[#4B1F78]" />
                )}
                <CheckCircle2 size={22} aria-hidden="true" />
                <span>{t.nav.fareCheck}</span>
              </>
            )}
          </NavLink>

          <NavLink
            to="/shared"
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-1 text-[12px] font-semibold ${
                isActive ? 'text-[#4B1F78]' : 'text-[#5F6673]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute top-0 h-[3px] w-16 rounded-b-full bg-[#4B1F78]" />
                )}
                <Users size={22} aria-hidden="true" />
                <span>{t.nav.sharedRoutes}</span>
              </>
            )}
          </NavLink>

          <NavLink
            to="/complaint"
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-1 text-[12px] font-semibold ${
                isActive ? 'text-[#4B1F78]' : 'text-[#5F6673]'
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute top-0 h-[3px] w-16 rounded-b-full bg-[#4B1F78]" />
                )}
                <MessageSquareWarning size={22} aria-hidden="true" />
                <span>{t.nav.complain}</span>
              </>
            )}
          </NavLink>
        </nav>
      </div>
    </div>
  );
}
