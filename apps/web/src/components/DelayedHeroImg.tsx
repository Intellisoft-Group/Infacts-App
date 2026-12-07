"use client";

import { useEffect, useState } from "react";

const BRAND_COVER = "/brand/infacts-brand-cover.webp";

/** Tint while loading; brand cover only when the main image is unavailable. */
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

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [url]);

  const unavailable = !hasUrl || failed;
  const tintBg = tint || "var(--brand-tint, #c45c26)";

  return (
    <>
      <div className={className} style={{ background: tintBg }} aria-hidden="true" />
      {unavailable ? (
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
            transition: loaded ? "opacity 180ms ease" : undefined,
          }}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
    </>
  );
}
