import Image from "next/image";

/** Real Infacts logo assets (design/assets → public/brand). */
export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <Image
      src="/brand/infacts-mark.png"
      alt=""
      width={size}
      height={size}
      className="brand-mark"
      style={{ width: size, height: size, objectFit: "contain" }}
      priority
    />
  );
}

/** `tone="light"` = white wordmark for dark surfaces, `tone="dark"` = ink wordmark for light surfaces. */
export function Wordmark({ height = 18, tone = "light" }: { height?: number; tone?: "light" | "dark" }) {
  // source PNG is 419 x 96 ≈ 4.36 : 1
  const width = Math.round(height * 4.36);
  return (
    <Image
      src={tone === "light" ? "/brand/infacts-wordmark-light.png" : "/brand/infacts-wordmark-dark.png"}
      alt="infacts"
      width={width}
      height={height}
      className="brand-wordmark"
      style={{ height, width: "auto", objectFit: "contain" }}
      priority
    />
  );
}

/** Mark + wordmark lockup with consistent optical alignment. */
export function BrandLockup({
  size = 34,
  tone = "light",
  subtitle,
  className,
}: {
  size?: number;
  tone?: "light" | "dark";
  subtitle?: string;
  className?: string;
}) {
  const wordH = Math.max(14, Math.round(size * 0.53));
  return (
    <span className={["brand-lockup", className].filter(Boolean).join(" ")}>
      <LogoMark size={size} />
      <span className="brand-text">
        <Wordmark height={wordH} tone={tone} />
        {subtitle ? <span className="brand-sub">{subtitle}</span> : null}
      </span>
    </span>
  );
}
