import { directionFor, type Character } from "./storyScript";

export const DHAKA = {
  id: "dhaka-memory",
  label: "Dhaka story",
  instructions: "Speak everyday Bangladeshi Bengali (bn-BD), with a subtle urban Dhaka cadence. Keep the supplied wording. Connect phrases naturally, with short transitions. Let warmth, humour and hurt emerge gradually. Avoid recitation, forced tears and extra sounds. Read only the spoken text.",
};

export function pilotDirection(character: Character | undefined, style: string, note = "") {
  const identity = style === DHAKA.instructions && character?.id === "narrator"
    ? " Recall a personal memory for a close friend. Stay conversational and warm." : "";
  const base = character ? directionFor(character, style + identity) : style;
  const full = note.trim() ? base + " Delivery: " + note.trim() : base;
  // Respect both the route's character limit and the provider's byte limit.
  const encoder = new TextEncoder();
  if (full.length <= 3000 && encoder.encode(full).length <= 4000) return full;
  let result = "", bytes = 0;
  for (const char of full) {
    bytes += encoder.encode(char).length;
    if (bytes > 4000 || result.length + char.length > 3000) break;
    result += char;
  }
  return result;
}
