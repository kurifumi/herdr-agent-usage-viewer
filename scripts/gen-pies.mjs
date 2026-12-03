// Generates mods/agent-usage-viewer/pie/pie-<0..100 step 5>.svg for the footer's pie style.
// The filled wedge uses currentColor (tinted per threshold by the mod); the track is the same colour at 25%.
import { writeFileSync } from "node:fs";

const dir = new URL("../mods/agent-usage-viewer/pie/", import.meta.url);
const C = 8, R = 7;
for (let pct = 0; pct <= 100; pct += 5) {
  let wedge = "";
  if (pct === 100) wedge = `<circle cx="${C}" cy="${C}" r="${R}" fill="currentColor"/>`;
  else if (pct > 0) {
    const a = (pct / 100) * 2 * Math.PI;
    const x = (C + R * Math.sin(a)).toFixed(3), y = (C - R * Math.cos(a)).toFixed(3);
    wedge = `<path d="M${C} ${C}L${C} ${C - R}A${R} ${R} 0 ${pct > 50 ? 1 : 0} 1 ${x} ${y}Z" fill="currentColor"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="${C}" cy="${C}" r="${R}" fill="currentColor" fill-opacity="0.25"/>${wedge}</svg>\n`;
  writeFileSync(new URL(`pie-${pct}.svg`, dir), svg);
}
