import { NextResponse } from "next/server";
import type { User } from "@prisma/client";
import { getAdminSessionUser, getBearerUser } from "./auth";

export class ApiError extends Error {
  status: number;
  extra?: Record<string, unknown>;
  constructor(message: string, status = 400, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Body = Record<string, any>;

export async function readBody(req: Request): Promise<Body> {
  try {
    const b = await req.json();
    return b && typeof b === "object" ? (b as Body) : {};
  } catch {
    return {};
  }
}

/** Wrap a route handler so thrown ApiErrors / crashes become JSON responses. */
export function wrap<C = unknown>(
  fn: (req: Request, ctx: C) => Promise<Response>
): (req: Request, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof ApiError) {
        return NextResponse.json({ error: e.message, ...(e.extra ?? {}) }, { status: e.status });
      }
      const err = e as { code?: string; meta?: { target?: string | string[] } };
      const code = err?.code;
      if (code === "P2002") {
        const target = err.meta?.target;
        const fields = Array.isArray(target) ? target.join(", ") : target;
        return NextResponse.json(
          {
            error: fields
              ? `A record with the same ${fields} already exists`
              : "A record with the same unique value already exists",
          },
          { status: 409 }
        );
      }
      if (code === "P2003") {
        return NextResponse.json(
          { error: "Referenced record does not exist or is in use" },
          { status: 409 }
        );
      }
      if (code === "P2025") {
        return NextResponse.json({ error: "Record not found" }, { status: 404 });
      }
      console.error("[api]", req.method, new URL(req.url).pathname, e);
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  };
}

export type IdCtx = { params: Promise<{ id: string }> };

/** Optional user: Bearer JWT first, then admin cookie. */
export async function currentUser(req: Request): Promise<User | null> {
  const bearer = await getBearerUser(req.headers.get("authorization"));
  if (bearer) return bearer;
  try {
    return await getAdminSessionUser();
  } catch {
    return null;
  }
}

export async function requireUser(req: Request): Promise<User> {
  const u = await currentUser(req);
  if (!u) throw new ApiError("Unauthorized", 401);
  return u;
}

export function str(v: unknown, max = 5000): string | undefined {
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

export function int(v: unknown, def: number, min = 0, max = 1000): number {
  const n = typeof v === "string" ? parseInt(v, 10) : typeof v === "number" ? Math.trunc(v) : NaN;
  if (Number.isNaN(n)) return def;
  return Math.min(max, Math.max(min, n));
}

export function normalizePhone(raw: string) {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return digits.startsWith("+") ? digits : `+${digits}`;
}
