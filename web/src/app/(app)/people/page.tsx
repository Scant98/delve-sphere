import type { Metadata } from "next";
import { PeopleView } from "@/components/books/people";

export const metadata: Metadata = { title: "People & pay" };
export default function Page() {
  return <PeopleView />;
}
