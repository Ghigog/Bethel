import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import JSZip from "jszip";
import { vaultDir } from "./paths";
import { getDb } from "./db";

/** Zip the whole vault so it opens in Obsidian as-is, plus the app's own record of your progress
 *  (study events, Viva sessions, reading places, settings) as "Bethel data/app.db", so the zip is a
 *  full backup. The API key is taken out of that copy. */
export async function exportZip(): Promise<Buffer> {
  const zip = new JSZip();
  const root = vaultDir();
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      const rel = path.relative(root, full).split(path.sep).join("/");
      if (e.isDirectory()) walk(full);
      else zip.file(`University/${rel}`, fs.readFileSync(full));
    }
  };
  walk(root);
  zip.file("Bethel data/app.db", await progressSnapshot());
  zip.file(
    "Bethel data/README.txt",
    "app.db is Bethel's record of your progress: what you read and practised, Viva results, open Vivas,\n" +
      "where you were in each lesson, paused courses, settings and any problems reported. Your API key is not in it.\n" +
      "To restore, put it back as DATA_DIR/app.db beside DATA_DIR/vault (the University folder).\n",
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

/** A consistent copy of app.db (SQLite's own backup, safe while the app runs), without secrets. */
async function progressSnapshot(): Promise<Buffer> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bethel-backup-"));
  const file = path.join(dir, "app.db");
  try {
    await getDb().backup(file);
    const copy = new Database(file);
    copy.prepare(`DELETE FROM settings WHERE key LIKE 'secret:%'`).run();
    copy.pragma("journal_mode = DELETE");
    copy.exec("VACUUM");
    copy.close();
    return fs.readFileSync(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
