import { BrandLockup } from "@/components/Logo";

const PLAY_DEFAULT =
  "https://play.google.com/store/apps/details?id=com.infacts.reader";

type Props = {
  playUrl?: string;
  year?: number;
};

/** Corporate publisher homepage — no demo phone / fake story UI. */
export function HomeLanding({
  playUrl = PLAY_DEFAULT,
  year = new Date().getFullYear(),
}: Props) {
  return (
    <div className="site-home">
      <div className="site-home-atmosphere" aria-hidden="true" />

      <header className="site-home-top">
        <BrandLockup size={36} tone="dark" />
        <a className="site-home-top-link" href={playUrl} rel="noopener noreferrer">
          Get the app
        </a>
      </header>

      <section className="site-home-hero" aria-label="Infacts">
        <div className="site-home-hero-inner site-home-rise">
          <p className="site-home-kicker">A Repute Media Group publication</p>
          <h1 className="site-home-brand">Infacts</h1>
          <p className="site-home-headline">
            Short, fact-checked local news for India.
          </p>
          <p className="site-home-lede">
            Infacts delivers verified local reporting in a minute-long format —
            published by Repute Media Private Limited for readers who want clarity,
            not noise.
          </p>
          <div className="site-home-cta">
            <a className="site-home-btn-primary" href={playUrl} rel="noopener noreferrer">
              Get it on Google Play
            </a>
            <a className="site-home-btn-ghost" href="#about">
              About Infacts
            </a>
          </div>
        </div>
      </section>

      <section id="about" className="site-home-section site-home-rise-delay">
        <h2>What Infacts is</h2>
        <p>
          Infacts is a mobile news product focused on local stories across Indian
          cities, districts, and states. Each story is written to be finished quickly
          and reviewed by the Infacts newsroom before it reaches readers.
        </p>
        <p>
          The service is available on Android through the Google Play Store. Editorial
          operations and publishing are managed by Repute Media Private Limited.
        </p>
      </section>

      <section className="site-home-section site-home-publisher">
        <h2>Publisher</h2>
        <p>
          <strong>Repute Media Private Limited</strong>
          <br />
          Infacts is a product of Repute Media Group. We publish short-form local news
          with an emphasis on accuracy, place, and accountability.
        </p>
      </section>

      <section className="site-home-download">
        <h2>Download Infacts</h2>
        <p>Available on Google Play for Android.</p>
        <a className="site-home-btn-primary" href={playUrl} rel="noopener noreferrer">
          Open in Play Store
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
