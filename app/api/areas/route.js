import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

let cached = null;
export async function GET() {
  cached ??= fs.readFileSync(path.join(process.cwd(), "data", "processed", "areas.json"), "utf8");
  return new NextResponse(cached, { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=3600" } });
}
