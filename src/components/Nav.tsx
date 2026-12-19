import Link from "next/link";

/** Golpo Studio is now one tool (the Voice studio), so the top bar is just the name. */
export default function Nav() {
  return (
    <nav aria-label="Main" className="sticky top-0 z-20 border-b border-line bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-[52px] max-w-2xl items-center gap-2 px-4">
        <Link href="/voice" className="flex items-center gap-2 whitespace-nowrap font-display text-lg font-extrabold">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-sm text-accent-ink" aria-hidden>
            গ
          </span>
          Golpo Voice
        </Link>
      </div>
    </nav>
  );
}
