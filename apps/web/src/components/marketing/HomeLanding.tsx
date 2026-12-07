import Image from "next/image";
import { BrandLockup } from "@/components/Logo";

const PLAY_DEFAULT =
  "https://play.google.com/store/apps/details?id=com.infacts.reader";

type Props = {
  playUrl?: string;
  year?: number;
};

/** Public marketing homepage — download-focused; no desk chrome. */
export function HomeLanding({
  playUrl = PLAY_DEFAULT,
  year = new Date().getFullYear(),
}: Props) {
  return (
    <div className="site-home">
      <header className="site-home-top">
        <BrandLockup size={40} tone="dark" subtitle="NEWS" />
      </header>

      <section className="site-home-hero" aria-label="Infacts">
        <div className="site-home-hero-copy site-home-rise">
          <p className="site-home-brand-signal">Infacts</p>
          <h1>Short local news you can finish in a minute.</h1>
          <p className="site-home-lede">
            Fact-checked stories from your city and state — built for the phone, not the scroll.
          </p>
          <div className="site-home-cta">
            <a className="site-home-btn-primary" href={playUrl} rel="noopener noreferrer">
              Get it on Google Play
            </a>
            <a className="site-home-btn-ghost" href="#how">
              How it works
            </a>
          </div>
        </div>

        <div className="site-home-hero-visual site-home-float" aria-hidden="true">
          <div className="site-home-phone">
            <div className="site-home-phone-bezel">
              <div className="site-home-phone-notch" />
              <div className="site-home-story">
                <div className="site-home-story-hero">
                  <Image
                    src="/brand/infacts-brand-cover.webp"
                    alt=""
                    fill
                    sizes="280px"
                    className="site-home-story-img"
                    priority
                  />
                  <div className="site-home-story-scrim" />
                  <span className="site-home-story-place">Hyderabad</span>
                </div>
                <div className="site-home-story-body">
                  <span className="site-home-story-chip">Local</span>
                  <p className="site-home-story-title">
                    City opens new flood relief centre after overnight rains
                  </p>
                  <p className="site-home-story-text">
                    Officials said shelters will run through the week for families in low-lying
                    areas. Relief kits and medical teams are already on site.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="site-home-section site-home-how">
        <h2>Built for how you actually read news</h2>
        <p className="site-home-section-lede">
          One short card at a time — who, what, where, and what happened next.
        </p>
        <ul className="site-home-features">
          <li>
            <strong>Minute-long cards</strong>
            <span>Headlines and summaries sized for a glance, not a rabbit hole.</span>
          </li>
          <li>
            <strong>Local first</strong>
            <span>Stories from your places — cities, districts, and states that matter to you.</span>
          </li>
          <li>
            <strong>Checked before it flips</strong>
            <span>Every story is reviewed by the Infacts newsroom before it reaches the feed.</span>
          </li>
        </ul>
      </section>

      <section className="site-home-section site-home-trust">
        <h2>A product of Repute Media Group</h2>
        <p className="site-home-section-lede">
          Infacts is published by Repute Media Private Limited — a newsroom focused on short,
          reliable local reporting across Indian languages.
        </p>
      </section>

      <section className="site-home-download">
        <h2>Start reading today</h2>
        <p>Install Infacts on Android and open a story that fits in one minute.</p>
        <a className="site-home-btn-primary" href={playUrl} rel="noopener noreferrer">
          Download from Play Store
        </a>
      </section>

      <footer className="site-home-foot">
        <BrandLockup size={28} tone="dark" />
        <p>
          © {year} Repute Media Private Limited
          {" · "}
          <a href="mailto:grievance@infacts.net">Grievance</a>
        </p>
      </footer>
    </div>
  );
}
