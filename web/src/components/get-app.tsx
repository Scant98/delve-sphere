import Image from "next/image";
import { androidApp } from "@/server/app-file";

const LINK = "https://delve.africa/get-app";
const BTN = "inline-flex min-h-12 items-center justify-center rounded-xl px-5 font-semibold";
const Sw = ({ children }: { children: React.ReactNode }) => <p lang="sw" className="text-sm text-signal">{children}</p>;

/** Both ways to get DELVE POS on a device. Shown to staff on /get-app and to managers in the back office. */
export function GetApp({ share }: { share?: boolean }) {
  const app = androidApp();
  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">Android phone or tablet</h2>
        {app ? <>
          <a href={`/downloads/${app.file}`} download className={`${BTN} bg-teal text-on-accent`}>Download the Android app</a>
          <p className="tnum text-sm text-signal">Version {app.version}, {(app.bytes / 1e6).toFixed(1)} MB</p>
        </> : <p className="text-warn">The download is not available on this server.</p>}
        <p>Open the file after it downloads. If Android asks, allow your browser to install apps, then tap Install.</p>
        <Sw>Fungua faili likishapakuliwa. Android ikiuliza, ruhusu kivinjari kuweka programu, kisha gusa Install.</Sw>
      </section>
      <section className="space-y-3 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">iPhone, iPad or computer</h2>
        <a href="/pos" className={`${BTN} bg-teal text-on-accent`}>Open DELVE POS</a>
        <p>It does the same work in the browser and keeps selling when the internet drops. To keep it on the home screen, open it first, then:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>iPhone and iPad:</strong> in Safari, tap Share, then Add to Home Screen.</li>
          <li><strong>Computer:</strong> in Chrome or Edge, choose Install in the address bar.</li>
        </ul>
        <Sw>iPhone na iPad: kwenye Safari gusa Share, kisha Add to Home Screen. Kompyuta: kwenye Chrome au Edge chagua Install.</Sw>
      </section>
      {share && (
        <section className="flex flex-wrap items-center gap-5 rounded-2xl border border-line bg-surface p-5">
          <Image src="/pos/get-app-qr.svg" alt="QR code for delve.africa/get-app" width={160} height={160} unoptimized className="rounded-lg bg-white" />
          <div className="min-w-56 flex-1 space-y-3">
            <h2 className="text-lg font-semibold">Give it to your staff</h2>
            <p>They scan this with the phone’s camera, or open the link you send. They sign in with your business code, their username and their PIN.</p>
            <p className="font-medium select-all">delve.africa/get-app</p>
            <a href={`https://wa.me/?text=${encodeURIComponent(`Get DELVE POS on your phone: ${LINK}`)}`} target="_blank" rel="noopener" className={`${BTN} border border-line bg-raised`}>Send on WhatsApp</a>
          </div>
        </section>
      )}
    </div>
  );
}
