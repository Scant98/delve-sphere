"use client";
import { useState } from "react";
import type { BooksInfo } from "@/lib/books";
import { useStore } from "../store";
import { useApi } from "../use-api";
import { ErrorState, Loading, Notice, PageHeader } from "../ui";
import { fmtMonth, Tabs } from "./bits";
import { Chart } from "./chart";
import { BooksSettings, SetupForm, Started } from "./setup";

const TABS = [["chart", "Accounts"], ["settings", "Settings"], ["opening", "Opening balances"]] as const;

export function BooksView() {
  const r = useStore().me?.role, owner = r === "owner" || r === "accountant";
  const { data: info, error, reload } = useApi<BooksInfo>("/books");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("chart");
  const [saved, setSaved] = useState(0);

  const header = <PageHeader title="Accounts & set-up" sub={info && !info.from ? "Two things to start: a date, and what the business had and owed that day." : "The accounts behind the statements, and how the books are kept."} />;
  if (error && !info) return <>{header}<ErrorState message={error} onRetry={reload} /></>;
  if (!info) return <>{header}<Loading /></>;
  const done = () => { setSaved((n) => n + 1); setTab("chart"); window.scrollTo(0, 0); reload(); };
  if (!info.from) return <>{header}{owner ? <SetupForm info={info} onDone={done} /> : <Notice>The books have not been set up. The owner or the accountant starts them here.</Notice>}</>;

  return (
    <>
      {header}
      <div className="space-y-5">
        {error && <Notice tone="crit">{error}</Notice>}
        {saved > 0 && <Started onClose={() => setSaved(0)} />}
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {tab === "chart" ? <Chart info={info} reload={reload} />
          : tab === "settings" ? <BooksSettings info={info} owner={owner} reload={reload} />
          : !owner ? <Notice>Only the owner or the accountant can change the opening balances.</Notice>
          : info.closedThrough ? <Notice>{fmtMonth(info.closedThrough)} is closed, so the opening balances are fixed. Reopen the closed months on Month end to change them.</Notice>
          : <SetupForm info={info} onDone={done} />}
      </div>
    </>
  );
}
