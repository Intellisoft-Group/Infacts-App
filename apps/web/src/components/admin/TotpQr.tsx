"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** Local QR for authenticator setup — no third-party image host. */
export default function TotpQr({ uri }: { uri: string }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(uri, { width: 160, margin: 1, color: { dark: "#111111", light: "#ffffff" } }).then((url) => {
      if (!cancelled) setSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [uri]);

  if (!src) {
    return <div style={{ width: 160, height: 160, background: "var(--surface-2, #f3f3f3)", borderRadius: 8 }} aria-hidden />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return (
    <img
      src={src}
      alt="Authenticator QR code"
      width={160}
      height={160}
      style={{ borderRadius: 8, border: "1px solid var(--line)", alignSelf: "flex-start" }}
    />
  );
}
