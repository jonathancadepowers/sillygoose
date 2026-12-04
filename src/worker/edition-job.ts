// A draft of Field Notes started from /admin/drafts (src/web/editionJobs.ts), written here, in the
// worker. It is written exactly as the command writes one (src/edition/run.ts) and ends one of two
// ways: a draft saved, which then shows as an ordinary draft, or the reason it was not written,
// which the row shows. Whatever happens it is not tried again: pressing the button again is the
// only way to a second attempt.
import { STOPPED, writeEdition } from "../edition/run.js";
import { jobDone, jobFailed, jobToWrite } from "../web/editionJobs.js";

export async function runEditionJob(id: string): Promise<void> {
  const days = await jobToWrite(id);
  // Put down as failed after an hour, or removed, while it waited: nothing to write for.
  if (!days) return;
  try {
    const made = await writeEdition({ ...days, say: (line) => console.log(`[edition] ${line}`) });
    if (!made.ok) {
      console.warn(`[edition] ${days.from} to ${days.to} was not written: ${made.why}`);
      for (const p of made.problems) console.warn(`[edition]   - ${p}`);
      await jobFailed(id, made.reason);
      return;
    }
    console.log(`[edition] ${days.from} to ${days.to} written: /report/${made.slug}`);
    await jobDone(id, made.slug);
  } catch (err) {
    console.error(`[edition] ${days.from} to ${days.to} stopped:`, err);
    await jobFailed(id, STOPPED);
  }
}
