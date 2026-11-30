import type { Metadata } from "next";
import { BooksView } from "@/components/books/books";

export const metadata: Metadata = { title: "Accounts & set-up" };
export default function Page() {
  return <BooksView />;
}
