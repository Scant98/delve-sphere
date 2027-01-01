"use client";
import Image from "next/image";
import photo from "@/app/brand/sign-in.webp";
import { BACK_OFFICE, type Business, type Mate, type Staff } from "@/lib/types";
import { api, ApiRequestError, errMsg } from "@/lib/client";
import { keepCrew } from "@/lib/crew";
import { translator } from "@/lib/pos/text";
import { SignIn } from "./sign-in";
import { ThemePicker } from "./theme";

const t = translator("en");

async function signIn(businessCode: string, username: string, pin: string, known: boolean) {
  try {
    const r = await api<{ staff: Staff; business: Business; team?: Mate[] }>("/auth/login", { method: "POST", body: { businessCode, username, pin } });
    keepCrew(r.business, r.team);
    const next = new URLSearchParams(location.search).get("next");
    const target = next && /^\/[a-z0-9/-]+$/i.test(next) && !next.startsWith("//") ? next : "/home";
    window.location.replace(BACK_OFFICE.includes(r.staff.role) || target === "/pos" ? target : "/my-work");
    return null;
  } catch (e) {
    return e instanceof ApiRequestError && e.status === 401 ? t(known ? "err_wrong_pin" : "err_invalid_credentials") : errMsg(e);
  }
}

export function LoginForm() {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(28rem,1fr)_1.2fr]">
      <div className="mx-auto flex w-full max-w-md flex-col gap-8 px-6 py-8 sm:py-10">
        <span role="img" aria-label="DELVE" className="brand-logo h-5 self-start" />
        <div className="my-auto"><SignIn t={t} onSignIn={signIn}><p className="text-signal">Back office and My work</p></SignIn></div>
        <div className="space-y-2 text-sm">
          <p className="flex flex-wrap gap-x-6"><a href="/pos" className="py-2 font-medium text-teal-hi hover:underline">Take orders and payments</a><a href="/clock" className="py-2 font-medium text-teal-hi hover:underline">Clock in or out</a></p>
          <details><summary className="cursor-pointer py-1 text-signal">Theme</summary><div className="mt-2"><ThemePicker compact /></div></details>
        </div>
      </div>
      <div className="relative hidden lg:block"><Image src={photo} alt="" fill sizes="55vw" loading="lazy" className="object-cover" /></div>
    </main>
  );
}
