import { config } from "../../config.js";
import { TranscriptError, type TranscriptProvider, type TranscriptResult, type VideoMetadata } from "./types.js";

const BASE = "https://api.supadata.ai/v1";

type SupadataSegment = { text: string; offset: number; duration: number; lang?: string };
type SupadataTranscript = { content: SupadataSegment[] | string; lang?: string; availableLangs?: string[] };
type SupadataJob = SupadataTranscript & { status: "queued" | "active" | "completed" | "failed"; error?: unknown };
type SupadataError = { error?: string; message?: string; details?: string };

// Hosted transcript API. Docs: https://docs.supadata.ai
// Native captions cost 1 credit; videos over 20 minutes may return 202 + jobId
// which we poll. Segment offsets and durations arrive in milliseconds.
// The service takes about one request a second from an account, however many
// videos are being worked on. So every request this process makes waits its
// turn in one line, a little over a second apart: ten videos submitted
// together are slower to start, and none of them is turned away.
const SPACING_MS = 1200;
let line: Promise<void> = Promise.resolve();
function turn(): Promise<void> {
  const mine = line.then(() => new Promise<void>((r) => setTimeout(r, SPACING_MS)));
  line = mine.catch(() => undefined);
  return mine;
}

export class SupadataProvider implements TranscriptProvider {
  readonly name = "supadata";

  constructor(private readonly apiKey = config.SUPADATA_API_KEY) {
    if (!apiKey) throw new Error("SUPADATA_API_KEY is not set");
  }

  async fetchTranscript(videoId: string, opts?: { preferredLang?: string }): Promise<TranscriptResult> {
    const params = new URLSearchParams({
      url: `https://www.youtube.com/watch?v=${videoId}`,
      text: "false",
      mode: "native", // existing captions only; AI generation costs 2 credits/minute
    });
    if (opts?.preferredLang) params.set("lang", opts.preferredLang);

    const res = await this.request(`/transcript?${params}`);
    let body: SupadataTranscript;
    if (res.status === 202) {
      const { jobId } = (await res.json()) as { jobId: string };
      body = await this.pollJob(jobId);
    } else {
      body = (await res.json()) as SupadataTranscript;
    }
    return this.toResult(body);
  }

  async fetchMetadata(videoId: string): Promise<VideoMetadata> {
    const res = await this.request(`/youtube/video?id=${encodeURIComponent(videoId)}`);
    const raw = (await res.json()) as Record<string, unknown>;
    const channel = raw.channel as { name?: string } | undefined;
    return {
      title: typeof raw.title === "string" ? raw.title : null,
      channelName: channel?.name ?? null,
      // A live stream that has only just ended reports a length of 0 for a while: that is "not known yet", not a length.
      durationSeconds: typeof raw.duration === "number" && raw.duration > 0 ? raw.duration : null,
      raw,
    };
  }

  private async pollJob(jobId: string): Promise<SupadataTranscript> {
    const deadline = Date.now() + 10 * 60_000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await this.request(`/transcript/${jobId}`);
      const job = (await res.json()) as SupadataJob;
      if (job.status === "completed") return job;
      if (job.status === "failed") {
        throw new TranscriptError("provider_error", `Supadata job failed: ${JSON.stringify(job.error)}`);
      }
    }
    throw new TranscriptError("provider_error", "Supadata job timed out after 10 minutes");
  }

  private toResult(body: SupadataTranscript): TranscriptResult {
    if (typeof body.content === "string" || body.content.length === 0) {
      throw new TranscriptError("no_transcript", "No speech or captions found", false);
    }
    return {
      provider: this.name,
      language: body.lang ?? null,
      segments: body.content.map((s) => ({
        start: s.offset / 1000,
        duration: s.duration / 1000,
        text: s.text.replace(/\s+/g, " ").trim(),
      })),
    };
  }

  private async request(path: string): Promise<Response> {
    // The service allows only so many requests a second, and the pipeline
    // asks for a video's details and its transcript at the same moment. A
    // request turned away for that reason is simply asked again shortly.
    let res: Response;
    for (let attempt = 1; ; attempt++) {
      await turn();
      res = await fetch(`${BASE}${path}`, {
        headers: { "x-api-key": this.apiKey },
        signal: AbortSignal.timeout(60_000),
      });
      if (res.status !== 429 || attempt === 8) break;
      await res.body?.cancel().catch(() => undefined);
      // Wait as long as the service asks (a second, usually), a little longer
      // each time, and not in step with the other jobs waiting on it.
      const asked = Number(res.headers.get("retry-after")) || 1;
      await new Promise((r) => setTimeout(r, asked * 1000 + attempt * 500 + Math.random() * 1500));
    }
    if (res.ok || res.status === 202) return res;

    let err: SupadataError = {};
    try {
      err = (await res.json()) as SupadataError;
    } catch {
      /* non-JSON error body */
    }
    const msg = `Supadata ${res.status} ${err.error ?? ""}: ${err.message ?? err.details ?? res.statusText}`;
    switch (res.status) {
      case 206:
        throw new TranscriptError("no_transcript", msg, false);
      case 404:
        throw new TranscriptError("not_found", msg, false);
      case 403:
        throw new TranscriptError("forbidden", msg, false);
      case 429:
        throw new TranscriptError("rate_limited", msg);
      case 400:
      case 401:
      case 402:
        throw new TranscriptError("provider_error", msg, false);
      default:
        throw new TranscriptError("provider_error", msg);
    }
  }
}
