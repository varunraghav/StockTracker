/**
 * middleware.ts — Vercel Edge Middleware
 *
 * Rate limiting for AI endpoints.
 * Uses an in-memory sliding window counter per edge instance.
 * Acceptable for personal-scale MVP; upgrade to Upstash Redis for v2.
 *
 * Limits:
 *   /api/analyze      → 10 req / IP / hour
 *   /api/column-hint  → 30 req / IP / hour
 */

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

interface RateLimitEntry {
  count: number;
  windowStart: number;
}

// In-memory store — keyed by `${ip}:${route}`
const store = new Map<string, RateLimitEntry>();

const LIMITS: Record<string, { max: number; windowMs: number }> = {
  "/api/analyze": {
    max: parseInt(process.env["RATE_LIMIT_MAX_REQUESTS"] ?? "10", 10),
    windowMs: parseInt(process.env["RATE_LIMIT_WINDOW_MS"] ?? "3600000", 10),
  },
  "/api/column-hint": {
    max: 30,
    windowMs: 3600000,
  },
};

function getIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}

export function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  const limit = LIMITS[pathname];
  if (!limit) return NextResponse.next();

  const ip = getIp(req);
  const key = `${ip}:${pathname}`;
  const now = Date.now();

  const entry = store.get(key);

  if (!entry || now - entry.windowStart > limit.windowMs) {
    // New window
    store.set(key, { count: 1, windowStart: now });
    return NextResponse.next();
  }

  if (entry.count >= limit.max) {
    const retryAfter = Math.ceil((limit.windowMs - (now - entry.windowStart)) / 1000);
    return NextResponse.json(
      { error: "rate_limit_exceeded", retryAfter },
      {
        status: 429,
        headers: {
          "Retry-After": String(retryAfter),
          "X-RateLimit-Limit": String(limit.max),
          "X-RateLimit-Remaining": "0",
        },
      }
    );
  }

  entry.count++;
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/analyze", "/api/column-hint"],
};
