import type { ReactNode } from "react";
import type { SiteLink } from "@/lib/site";
import { BigScreen, DemoBand, DemoStrip, Faq, Heading, MoreGrid, Section, SplitRows, Triplet, type Row } from "./blocks";
import { btn, DEMO_HREF } from "./parts";
import { SceneHero, type SceneName } from "./scene-hero";
import { FeatureSteps, type Step } from "./steps";
import { SubNav } from "./subnav";

export interface TopicPage {
  hero: { scene: SceneName; eyebrow: string; title: string; body: string; secondary?: { href: string; label: string } };
  steps: { title: string; body?: string; items: Step[] };
  rows?: { title: string; body?: string; items: Row[] };
  triplet?: { title: string; items: { icon: string; title: string; body: string }[] };
  faq: [string, string][];
  more: { title: string; items: SiteLink[] };
  showcase?: { eyebrow?: string; title: string; body: string; img: string; alt: string; path: string };   // a big screen that grows on scroll
  extra?: ReactNode;          // an optional page-specific section after the rows
}

/** Product and business pages share one rhythm: motion hero, sticky section menu, a numbered auto-advancing tour,
 *  alternating detail rows with a demo strip, a three-up strip, questions, the rest of the platform, and the demo band. */
export function TopicPageView({ page }: { page: TopicPage }) {
  const nav = [
    { id: "tour", label: "Overview" },
    ...(page.rows ? [{ id: "details", label: "Details" }] : []),
    ...(page.triplet ? [{ id: "built", label: "Built in" }] : []),
    { id: "questions", label: "Questions" },
    { id: "more", label: "Explore more" },
  ];
  return (
    <>
      <SceneHero scene={page.hero.scene} eyebrow={{ label: page.hero.eyebrow }} title={page.hero.title} body={page.hero.body}>
        <a href={DEMO_HREF} className={btn.brand}>Book a demo</a>
        {page.hero.secondary && <a href={page.hero.secondary.href} className={btn.ghostLight}>{page.hero.secondary.label}</a>}
      </SceneHero>
      <SubNav items={nav} />

      <Section id="tour" tone="ink">
        <Heading title={page.steps.title} body={page.steps.body} light />
        <div data-reveal className="mt-12 md:mt-16"><FeatureSteps steps={page.steps.items} /></div>
      </Section>

      {page.rows && (
        <Section id="details">
          <Heading title={page.rows.title} body={page.rows.body} />
          <div className="mt-14 md:mt-20"><SplitRows rows={page.rows.items} /></div>
          <div className="mt-20"><DemoStrip /></div>
        </Section>
      )}

      {page.showcase && <BigScreen {...page.showcase} />}

      {page.extra}

      {page.triplet && (
        <Section id="built" tone="band">
          <Heading title={page.triplet.title} center />
          <div className="mt-14"><Triplet items={page.triplet.items} /></div>
        </Section>
      )}

      <Section id="questions">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <Heading title="Questions owners ask" />
          <Faq items={page.faq} />
        </div>
      </Section>

      <Section id="more" tone="band">
        <MoreGrid title={page.more.title} items={page.more.items} />
      </Section>

      <DemoBand />
    </>
  );
}
