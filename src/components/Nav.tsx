import Link from "next/link";

/** Golpo Studio is now one tool (the Voice studio), so the top bar is just the name. */
export default function Nav() {
  return (
    <nav aria-label="Main" className="sticky top-0 z-20 border-b border-line bg-bg">
      <div className="mx-auto flex h-[52px] max-w-2xl items-center gap-2 px-4">
        <Link href="/voice" className="flex items-center gap-2 whitespace-nowrap text-[15px] font-semibold tracking-tight">
          <span className="h-2.5 w-2.5 rounded-full bg-rec" aria-hidden />
          Golpo Voice
        </Link>
      </div>
    </nav>
  );
}
