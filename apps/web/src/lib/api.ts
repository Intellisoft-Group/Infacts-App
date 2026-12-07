import { NextResponse } from "next/server";

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function wordCount(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Headline + body word total for Infacts cards (max 60 combined). */
export function editionWordTotal(headline: string, body: string) {
  return wordCount(headline) + wordCount(body);
}
