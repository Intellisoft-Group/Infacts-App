import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { tokens } from "./tokens";

export async function getSetting<T = unknown>(key: string, fallback: T): Promise<T> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  if (!row || row.value === null || row.value === undefined) return fallback;
  return row.value as T;
}

export async function setSetting(key: string, value: unknown) {
  const json = value as Prisma.InputJsonValue;
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value: json },
    update: { value: json },
  });
}

export async function getAdEveryN(): Promise<number> {
  const n = await getSetting<number>("ads.oneAdEveryNCards", tokens.ads.oneAdEveryNCards);
  const [lo, hi] = tokens.ads.adminRange;
  return Math.min(hi, Math.max(lo, Number(n) || tokens.ads.oneAdEveryNCards));
}

export type PayRules = {
  perThousandViewsINR: number;
  viewMinSeconds: number;
  countWindowDays: number;
  minPayoutINR: number;
  payoutDay: string;
};

export const DEFAULT_PAY_RULES: PayRules = {
  perThousandViewsINR: tokens.pay.perThousandViewsINR,
  viewMinSeconds: tokens.pay.viewMinSeconds,
  countWindowDays: tokens.pay.countWindowDays,
  minPayoutINR: tokens.pay.minPayoutINR,
  payoutDay: tokens.pay.payoutDay,
};

export async function getPayRules(): Promise<PayRules> {
  const v = await getSetting<Partial<PayRules>>("pay.rules", {});
  return { ...DEFAULT_PAY_RULES, ...v };
}

/** Public legal / contact copy controlled from admin Settings. */
export type LegalDoc = { title: string; body: string };

const ENTITY =
  "Infacts is the short-news product of Repute Media Group, operated by Repute Media Private Limited (CIN: U63910AP2026PTC125205).";

export const DEFAULT_LEGAL = {
  about: {
    title: "About us",
    body:
      `${ENTITY}\n\n` +
      `## Our mission\n\n` +
      `Infacts publishes concise, verified local and national updates you can finish in about a minute. Short form is an editorial choice — not a reason to skip verification. Every story is written for clarity, speed and trust.\n\n` +
      `## Editorial standards\n\n` +
      `• Accuracy — claims are checked before a story goes live\n` +
      `• Independence — news judgement is free of advertiser influence\n` +
      `• Transparency — news is clearly separated from paid or branded content\n` +
      `• Accountability — corrections are published promptly when we err\n` +
      `• Public interest — readers come before convenience or traffic\n\n` +
      `## The Group\n\n` +
      `Repute Media Private Limited was incorporated on 8 April 2026. Under one editorial policy the Group publishes Repute Today, The Repute and Infacts.\n\n` +
      `## Registered details\n\n` +
      `| Field | Detail |\n` +
      `| --- | --- |\n` +
      `| Legal name | Repute Media Private Limited |\n` +
      `| Brand | Repute Media Group |\n` +
      `| Product | Infacts |\n` +
      `| Incorporated | 8 April 2026 |\n` +
      `| CIN | U63910AP2026PTC125205 |\n\n` +
      `## Leadership\n\n` +
      `| Role | Name |\n` +
      `| --- | --- |\n` +
      `| Chairman | Abdul Rasheed |\n` +
      `| CEO | Mahammad Rafi |\n\n` +
      `## Online\n\n` +
      `| Channel | Detail |\n` +
      `| --- | --- |\n` +
      `| Website | www.infacts.net |\n` +
      `| Group website | www.reputemediagroup.com |\n` +
      `| Support | hello@infacts.net |`,
  } satisfies LegalDoc,
  privacy: {
    title: "Privacy policy",
    body:
      `${ENTITY}\n\n` +
      `This Privacy policy describes how Repute Media Private Limited (“we”, “us”) collects, uses and protects information when you use the Infacts app and related services.\n\n` +
      `## Information we collect\n\n` +
      `| Category | Examples |\n` +
      `| --- | --- |\n` +
      `| Account | Mobile number; optional display name |\n` +
      `| Preferences | Language, place, notification topics |\n` +
      `| Usage | Stories opened, saved or liked; security and reliability signals |\n` +
      `| Device | App version, basic device type for delivery and abuse prevention |\n\n` +
      `## How we use information\n\n` +
      `| Purpose | Description |\n` +
      `| --- | --- |\n` +
      `| Personalisation | Feed, language and place settings |\n` +
      `| Notifications | Alerts you choose to receive |\n` +
      `| Security | Account protection and fraud prevention |\n` +
      `| Product quality | Aggregate analytics to improve Infacts |\n` +
      `| Legal | Compliance with applicable law |\n\n` +
      `We do not sell your personal data.\n\n` +
      `## Sharing\n\n` +
      `We may share limited data with trusted processors who host the service, send OTPs or provide aggregate analytics, under appropriate contracts. We may disclose information when required by law, or to protect users and the integrity of our journalism.\n\n` +
      `## Retention and your rights\n\n` +
      `We retain information only as long as needed for the purposes above, or as required by law. You may update language and place in the app. To request access, correction or deletion of your account and related personal data, use Contact us. We respond within applicable legal timelines.\n\n` +
      `## Children\n\n` +
      `Infacts is intended for a general audience. If you believe a child has provided personal data without appropriate consent, contact us so we can take suitable action.\n\n` +
      `## Changes\n\n` +
      `We may update this policy from time to time. Material changes will appear in the app. Continued use after an update means you accept the revised policy.\n\n` +
      `## Governing law\n\n` +
      `This policy is governed by the laws of India.\n\n` +
      `## Questions\n\n` +
      `| Channel | Detail |\n` +
      `| --- | --- |\n` +
      `| Support | hello@infacts.net |\n` +
      `| Privacy / grievance | grievance@infacts.net |\n` +
      `| Website | www.infacts.net |`,
  } satisfies LegalDoc,
  terms: {
    title: "Terms of use",
    body:
      `${ENTITY}\n\n` +
      `By downloading or using the Infacts app you agree to these Terms of use. If you do not agree, please discontinue use.\n\n` +
      `## Licence\n\n` +
      `We grant you a limited, non-exclusive, non-transferable licence to use Infacts for personal, non-commercial reading and sharing of published stories, subject to these terms and applicable law.\n\n` +
      `## Content and review\n\n` +
      `| Type | Standard |\n` +
      `| --- | --- |\n` +
      `| Staff stories | May carry verification markers |\n` +
      `| Contributor stories | Desk-reviewed before publishing |\n` +
      `| Corrections | Follow Repute Media Group editorial policy |\n\n` +
      `We may edit, withhold or remove content for accuracy, legality, safety or editorial standards.\n\n` +
      `## Acceptable use\n\n` +
      `• Do not misuse the service or attempt unauthorised access\n` +
      `• Do not scrape Infacts at scale or interfere with delivery\n` +
      `• Do not use Infacts content in a way that misrepresents Infacts or Repute Media Group\n\n` +
      `## Intellectual property\n\n` +
      `Infacts branding, software and published content remain the property of Repute Media Private Limited or its licensors. Personal sharing of story links is allowed. Wholesale reproduction requires prior written permission.\n\n` +
      `## Disclaimer\n\n` +
      `Short news is provided for general information. While we strive for accuracy, Infacts is provided on an “as is” basis. To the fullest extent permitted by law, Repute Media Private Limited is not liable for indirect or consequential loss arising from use of the service.\n\n` +
      `## Governing law\n\n` +
      `These terms are governed by the laws of India. Disputes are subject to the exclusive jurisdiction of competent courts in India.\n\n` +
      `## Contact\n\n` +
      `| Channel | Detail |\n` +
      `| --- | --- |\n` +
      `| Support | hello@infacts.net |\n` +
      `| Website | www.infacts.net |\n` +
      `| Group website | www.reputemediagroup.com |`,
  } satisfies LegalDoc,
  contact: {
    title: "Contact us",
    body:
      `Use the channels below for product support, privacy requests and formal grievances. Leadership details are listed for transparency and statutory redressal.\n\n` +
      `## Registered entity\n\n` +
      `| Field | Detail |\n` +
      `| --- | --- |\n` +
      `| Legal name | Repute Media Private Limited |\n` +
      `| Brand | Repute Media Group |\n` +
      `| Product | Infacts |\n` +
      `| CIN | U63910AP2026PTC125205 |\n\n` +
      `## Leadership\n\n` +
      `| Role | Name |\n` +
      `| --- | --- |\n` +
      `| Chairman | Abdul Rasheed |\n` +
      `| CEO | Mahammad Rafi |\n\n` +
      `## Reach us\n\n` +
      `| Channel | Detail |\n` +
      `| --- | --- |\n` +
      `| Website | www.infacts.net |\n` +
      `| Group website | www.reputemediagroup.com |\n` +
      `| Support | hello@infacts.net |\n` +
      `| Grievance | grievance@infacts.net |\n` +
      `| Hours | Monday–Saturday, 10:00–18:00 IST |\n\n` +
      `## Grievance redressal\n\n` +
      `| Field | Detail |\n` +
      `| --- | --- |\n` +
      `| Email | grievance@infacts.net |\n` +
      `| Acknowledgement | Within 24 hours on working days |\n` +
      `| Resolution target | Within 15 days where practicable |\n\n` +
      `Submit a grievance in the app using the form below, or write to grievance@infacts.net. Use Support for general product or account help; use Grievance for privacy, content or statutory complaints.`,
  } satisfies LegalDoc,
} as const;

/** Bump when DEFAULT_LEGAL copy must overwrite stored admin settings. */
const LEGAL_COPY_VERSION = 5;

export async function getLegalDocs() {
  const version = await getSetting<number>("legal.copyVersion", 0);
  if (version < LEGAL_COPY_VERSION) {
    await writeLegalDefaults();
    await setSetting("legal.copyVersion", LEGAL_COPY_VERSION);
  }
  const [about, privacy, terms, contact] = await Promise.all([
    getSetting<LegalDoc>("legal.about", DEFAULT_LEGAL.about),
    getSetting<LegalDoc>("legal.privacy", DEFAULT_LEGAL.privacy),
    getSetting<LegalDoc>("legal.terms", DEFAULT_LEGAL.terms),
    getSetting<LegalDoc>("legal.contact", DEFAULT_LEGAL.contact),
  ]);
  return {
    about: { ...DEFAULT_LEGAL.about, ...about },
    privacy: { ...DEFAULT_LEGAL.privacy, ...privacy },
    terms: { ...DEFAULT_LEGAL.terms, ...terms },
    contact: { ...DEFAULT_LEGAL.contact, ...contact },
  };
}

/** Overwrite stored legal copy with the current DEFAULT_LEGAL (infacts.net handles). */
export async function writeLegalDefaults() {
  await Promise.all([
    setSetting("legal.about", DEFAULT_LEGAL.about),
    setSetting("legal.privacy", DEFAULT_LEGAL.privacy),
    setSetting("legal.terms", DEFAULT_LEGAL.terms),
    setSetting("legal.contact", DEFAULT_LEGAL.contact),
  ]);
}
