import Link from "next/link";

/** Golpo Studio is now one tool (the Voice studio), so the top bar is just the name. */
export default function Nav() {
  return (
    <nav aria-label="Main" className="sticky top-0 z-20 border-b border-line bg-bg">
      <div className="mx-auto flex h-[52px] max-w-2xl items-center gap-2 px-4">
        <Link href="/voice" className="flex items-center gap-2 whitespace-nowrap text-[15px] font-semibold tracking-tight">
          <svg viewBox="0 0 64 64" className="h-7 w-7" aria-hidden>
            <rect width="64" height="64" rx="14" fill="var(--ink)" />
            <circle cx="20" cy="26" r="7" fill="var(--bg)" />
            <path d="M26.6 27.5c0 9-4.6 14.8-11.6 17.3l-1.6-3c4.6-2.2 7-5.8 7-10.4z" fill="var(--bg)" />
            <rect x="33" y="24" width="4.5" height="16" rx="2.25" fill="var(--bg)" />
            <rect x="41" y="17" width="4.5" height="30" rx="2.25" fill="var(--bg)" />
            <rect x="49" y="26" width="4.5" height="12" rx="2.25" fill="var(--bg)" />
            <circle cx="51.5" cy="12.5" r="3.5" fill="var(--rec)" />
          </svg>
          Golpo Voice
        </Link>
      </div>
    </nav>
  );
}
