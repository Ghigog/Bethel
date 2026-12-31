import fs from "node:fs";
import path from "node:path";
import { safeVaultPath } from "@/lib/server/paths";
import { tr } from "@/lib/i18n";

const TYPES: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".pdf": "application/pdf", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
};

export async function GET(req: Request) {
  const rel = new URL(req.url).searchParams.get("path") || "";
  let full: string;
  try {
    full = safeVaultPath(rel);
  } catch {
    return new Response(tr("Not found"), { status: 404 });
  }
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return new Response(tr("Not found"), { status: 404 });
  const ext = path.extname(full).toLowerCase();
  const type = TYPES[ext] || "application/octet-stream";
  const headers: Record<string, string> = { "Content-Type": type, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" };
  // SVG can carry script: never render it inline as a document
  if (ext === ".svg") headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'";
  if (!TYPES[ext]) headers["Content-Disposition"] = `attachment; filename="${encodeURIComponent(path.basename(full))}"`;
  return new Response(new Uint8Array(fs.readFileSync(full)), { headers });
}
