"use client";

import { useEffect, useState } from "react";

const BRAND_COVER = "/brand/infacts-brand-cover.webp";
/** Brand cover only after this wait if the main hero is still loading. */
const FALLBACK_DELAY_MS = 600;

/** Tint while loading; brand cover only if slow or unavailable (missing/error). */
export default function DelayedHeroImg({
  src,
  tint,
  className = "scard-hero-img",
}: {
  src?: string | null;
  tint?: string;
  className?: string;
}) {
  const url = (src || "").trim();
  const hasUrl = Boolean(url);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    setSlow(false);
    if (!hasUrl) return;
    const t = window.setTimeout(() => setSlow(true), FALLBACK_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [url, hasUrl]);

  // Unavailable (no url / error) or slow-still-loading → brand. Fast load → main only.
  const unavailable = !hasUrl || failed;
  const showBrand = unavailable || (slow && !loaded);
  const tintBg = tint || "var(--brand-tint, #c45c26)";

  return (
    <>
      <div className={className} style={{ background: tintBg }} aria-hidden="true" />
      {showBrand ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={className} src={BRAND_COVER} alt="" decoding="async" />
      ) : null}
      {hasUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={className}
          src={url}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          style={{
            opacity: loaded ? 1 : 0,
            transition: "opacity 200ms ease",
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
    </>
  );
}
