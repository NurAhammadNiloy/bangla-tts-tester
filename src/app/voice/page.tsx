import type { Metadata } from "next";
import StoryVoice from "@/components/StoryVoice";

export const metadata: Metadata = { title: "Golpo Voice · Story to voice" };

export default function VoicePage() {
  return (
    <main className="flex-1">
      <StoryVoice />
    </main>
  );
}
