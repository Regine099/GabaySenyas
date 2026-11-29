// Public site header shared by the Landing, Sign in and Create account pages.
import { getToken } from '../lib/session';

const WRAP = 'mx-auto max-w-6xl px-5 sm:px-8';

export default function SiteHeader({ homeHref = '/' }: { homeHref?: string }) {
  // Signed-in users go to their courses; everyone else creates an account first.
  const startPath = getToken() ? '/home' : '/register';

  return (
    <header className="border-b border-[#e5edef] bg-white">
      <div className={`${WRAP} flex items-center justify-between py-4`}>
        <a href={homeHref} aria-label="GabaySenyas home">
          <img className="block h-10 w-auto sm:h-16" src="/logo.png" alt="GabaySenyas" />
        </a>
        <nav className="hidden gap-7 text-sm font-bold text-[#526a80] md:flex" aria-label="Main navigation">
          <a className="hover:text-[#079a9f]" href="/#features">Features</a>
          <a className="hover:text-[#079a9f]" href="/#how">How it works</a>
          <a className="hover:text-[#079a9f]" href="/#about">About</a>
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          <a className="whitespace-nowrap rounded-lg px-2.5 py-2.5 text-sm font-bold text-[#082d5b] hover:text-[#079a9f] sm:px-3" href="/login">
            Sign in
          </a>
          <a className="whitespace-nowrap rounded-lg bg-[#079a9f] px-3 py-2.5 text-sm font-bold text-white hover:bg-[#07858a] sm:px-4" href={startPath}>
            Get started
          </a>
        </div>
      </div>
    </header>
  );
}
