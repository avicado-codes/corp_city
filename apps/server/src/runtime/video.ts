// Known-good promo video recipe (tested with ffmpeg 9: 13 s, 1280x720, renders in ~1-2 s).
import { spawn } from "node:child_process";
import { config } from "../config.ts";

const SEGMENT_SECONDS = 5;
const FADE = 1;

function segment(i: number, captionFile: string | null): string {
  const text = captionFile
    ? `,drawtext=fontfile=${config.fontFile}:textfile=${captionFile}:fontcolor=white:fontsize=46:x=(w-text_w)/2:y=h-130:box=1:boxcolor=black@0.45:boxborderw=18`
    : "";
  return (
    `[${i}:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,` +
    `zoompan=z='min(zoom+0.0012,1.12)':d=${SEGMENT_SECONDS * 25}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=25` +
    `${text},setsar=1,format=yuv420p[v${i}]`
  );
}

/** ffmpeg argv for a crossfaded Ken Burns slideshow of 1-3 photos with optional caption files. */
export function promoArgs(photos: string[], captionFiles: (string | null)[], out: string): string[] {
  const n = photos.length;
  const parts = photos.map((_, i) => segment(i, captionFiles[i] ?? null));
  let last = "v0";
  for (let i = 1; i < n; i++) {
    const label = i === n - 1 ? "out" : `x${i}`;
    parts.push(`[${last}][v${i}]xfade=transition=fade:duration=${FADE}:offset=${i * (SEGMENT_SECONDS - FADE)}[${label}]`);
    last = label;
  }
  if (n === 1) parts[0] = parts[0].replace("[v0]", "[out]");
  return [
    "-v", "error", "-y",
    ...photos.flatMap((p) => ["-i", p]),
    "-filter_complex", parts.join(";"),
    "-map", "[out]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-movflags", "+faststart",
    out,
  ];
}

/** The same recipe as a copy-pasteable shell command, for the Video Producer's prompt. */
export function promoCommandForPrompt(photos: string[]): string {
  const caps = photos.map((_, i) => `caption-${i + 1}.txt`);
  const args = promoArgs(photos, caps, "promo.mp4");
  return (
    "ffmpeg " +
    args
      .map((a) => (/[\s;'()\[\]]/.test(a) ? `"${a}"` : a))
      .join(" ")
  );
}

export function runFfmpeg(args: string[], cwd: string, signal?: AbortSignal): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const p = spawn(config.ffmpegBin, args, { cwd, signal });
    let stderr = "";
    p.stderr.on("data", (d) => (stderr += d));
    p.on("error", (err) => resolve({ ok: false, stderr: String(err) }));
    p.on("close", (code) => resolve({ ok: code === 0, stderr }));
  });
}
