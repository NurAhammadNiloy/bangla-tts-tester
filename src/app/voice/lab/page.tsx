import type { Metadata } from "next";
import TtsTester from "@/components/TtsTester";

export const metadata: Metadata = { title: "Voice lab · Golpo Voice" };

export default function VoiceLabPage() {
  return (
    <main className="flex-1">
      <TtsTester />
    </main>
  );
}
