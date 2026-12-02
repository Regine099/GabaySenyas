// Shared layout and form pieces for the Sign in and Create account pages.
// Uses the same palette, type scale, and button shapes as the Landing page.
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { SignUpRole } from '../api/auth';
import SiteHeader from './SiteHeader';

const FOCUS =
  '[&_:is(a,button,input):focus-visible]:outline [&_:is(a,button,input):focus-visible]:outline-[3px] [&_:is(a,button,input):focus-visible]:outline-offset-2 [&_:is(a,button,input):focus-visible]:outline-[#079a9f]';

export const INPUT =
  'mt-2 block w-full rounded-lg border border-[#cddce1] bg-white px-4 py-3 text-[#082d5b] placeholder:text-[#9aabba] hover:border-[#9fc3c9] focus:border-[#079a9f] focus:outline-none aria-[invalid=true]:border-[#d92d20]';
export const LABEL = 'block text-sm font-bold';
export const PRIMARY_BTN =
  'mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#082d5b] px-6 py-3.5 font-bold text-white hover:bg-[#0d4078] disabled:opacity-70';
export const TEXT_LINK = 'rounded font-bold text-[#079a9f] hover:text-[#07858a]';

export type Message = { tone: 'error' | 'info'; text: string } | null;

interface LayoutProps {
  eyebrow: string;
  headline: ReactNode;
  points: string[];
  title: string;
  subtitle: string;
  children: ReactNode;
}

export default function AuthLayout({ eyebrow, headline, points, title, subtitle, children }: LayoutProps) {
  return (
    <div className={`flex min-h-screen min-w-[320px] flex-col bg-[#f5fbfb] text-[#082d5b] antialiased ${FOCUS}`}>
      <SiteHeader />

      <div className="mx-auto grid w-full max-w-6xl flex-1 items-stretch gap-8 px-5 py-10 sm:px-8 sm:py-14 lg:grid-cols-[1fr_minmax(0,34rem)] lg:gap-10">
        {/* brand panel */}
        <aside className="relative hidden flex-col justify-center overflow-hidden rounded-3xl bg-gradient-to-br from-[#082d5b] via-[#0a3d6e] to-[#07858a] p-10 text-white shadow-sm lg:flex xl:p-12">
          {/* dot grid, fading out toward the bottom-left */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.14)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom_left,black,transparent_70%)]"
          />

          <div className="relative">
            <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-extrabold uppercase tracking-[0.14em] text-[#5dd9d3] ring-1 ring-white/15">
              {eyebrow}
            </span>
            <h1 className="mt-5 max-w-md text-4xl font-extrabold leading-tight tracking-tight">{headline}</h1>
            <div className="mt-6 h-1 w-14 rounded-full bg-[#f8b934]" />

            <ul className="mt-8 flex max-w-md flex-col gap-4">
              {points.map((p) => (
                <li className="flex items-center gap-3 font-semibold text-white/90" key={p}>
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/15 text-[#5dd9d3]">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m5 12 4 4L19 6" />
                    </svg>
                  </span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>

            <p className="mt-10 text-sm text-white/60">Guiding every sign. Building every connection.</p>
          </div>
        </aside>

        {/* form card */}
        <main className="mx-auto flex w-full max-w-xl lg:max-w-none">
          <div className="flex w-full flex-col justify-center rounded-3xl border border-[#dce9ea] bg-white p-6 shadow-[0_10px_30px_-12px_rgba(8,45,91,0.18)] sm:p-10">
            <p className="text-sm font-extrabold uppercase tracking-[0.14em] text-[#079a9f] lg:hidden">{eyebrow}</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight lg:mt-0">{title}</h2>
            <p className="mt-2 text-[#60768a]">{subtitle}</p>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

interface PasswordProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  placeholder: string;
  invalid?: boolean;
  describedBy?: string;
}

export function PasswordInput({ id, value, onChange, autoComplete, placeholder, invalid, describedBy }: PasswordProps) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? 'text' : 'password'}
        autoComplete={autoComplete}
        placeholder={placeholder}
        className={`${INPUT} pr-20`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
      />
      <button
        type="button"
        className="absolute right-2 top-[calc(50%+4px)] -translate-y-1/2 rounded-md px-3 py-1.5 text-xs font-bold text-[#526a80] hover:bg-[#f5fbfb] hover:text-[#079a9f]"
        onClick={() => setShow((s) => !s)}
        aria-pressed={show}
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  );
}

export function FormMessage({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p
      role={message.tone === 'error' ? 'alert' : 'status'}
      className={`mt-5 rounded-lg px-4 py-3 text-sm font-semibold ${
        message.tone === 'error' ? 'bg-[#fdecec] text-[#b42318]' : 'bg-[#e7f6f6] text-[#07696d]'
      }`}
    >
      {message.text}
    </p>
  );
}

const ACCOUNT_TYPES: { value: SignUpRole; label: string; hint: string }[] = [
  { value: 'learner', label: 'Signer', hint: 'Learn and practice FSL' },
  { value: 'teacher', label: 'FSL Teacher', hint: 'Teach and guide signers' },
];

// Selected account type; `?as=teacher` in the URL preselects FSL Teacher.
export function useAccountType() {
  const [searchParams] = useSearchParams();
  return useState<SignUpRole>(searchParams.get('as') === 'teacher' ? 'teacher' : 'learner');
}

export function AccountTypePicker({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: SignUpRole;
  onChange: (role: SignUpRole) => void;
}) {
  return (
    <fieldset>
      <legend className={LABEL}>{legend}</legend>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {ACCOUNT_TYPES.map((t) => (
          <label
            key={t.value}
            className={`cursor-pointer rounded-xl border-2 px-4 py-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#079a9f]/40 ${
              value === t.value ? 'border-[#079a9f] bg-[#e8f7f6]' : 'border-[#cddce1] bg-white hover:border-[#9fcfcf]'
            }`}
          >
            <input
              type="radio"
              name="account-type"
              value={t.value}
              checked={value === t.value}
              onChange={() => onChange(t.value)}
              className="sr-only"
            />
            <span className="block font-bold text-[#082d5b]">{t.label}</span>
            <span className="mt-0.5 block text-xs font-semibold text-[#60768a]">{t.hint}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
