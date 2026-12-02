import type { Metadata } from "next";
import { TopicPageView } from "@/components/site/topic-page";
import { PAGES } from "../content";

const page = PAGES["payments"];
export const metadata: Metadata = { title: { absolute: `${page.hero.title} · DELVE` }, description: page.hero.body };

export default function Page() {
  return <TopicPageView page={page} />;
}
