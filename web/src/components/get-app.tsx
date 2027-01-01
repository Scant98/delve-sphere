import Image from "next/image";
import { androidApp } from "@/server/app-file";
import { LINK_MAIN, LINK_QUIET } from "./office-bits";
import { Card } from "./ui";

const LINK = "https://delve.africa/get-app";
const Sw = ({ children }: { children: React.ReactNode }) => <p lang="sw" className="text-sm text-signal">{children}</p>;

/** Both ways to get DELVE POS on a device. Shown to staff on /get-app and to managers in the back office. */
export function GetApp({ share }: { share?: boolean }) {
  const app = androidApp();
  return (
    <div className={`grid gap-4 *:min-w-0 *:space-y-3 ${share ? "lg:grid-cols-2" : ""}`}>
      <Card>
        <h2 className="text-lg font-medium">Android phone or tablet</h2>
        {app ? <>
          <a href={`/downloads/${app.file}`} download className={`${LINK_MAIN} w-full sm:w-auto`}>Download the Android app</a>
          <p className="tnum text-sm text-signal">Version {app.version}, {(app.bytes / 1e6).toFixed(1)} MB</p>
        </> : <p className="text-warn">The download is not available on this server.</p>}
        <p>Open the file after it downloads. If Android asks, allow your browser to install apps, then tap Install.</p>
        <Sw>Fungua faili likishapakuliwa. Android ikiuliza, ruhusu kivinjari kuweka programu, kisha gusa Install.</Sw>
      </Card>
      <Card>
        <h2 className="text-lg font-medium">iPhone, iPad or computer</h2>
        <a href="/pos" className={`${LINK_MAIN} w-full sm:w-auto`}>Open DELVE POS</a>
        <p>It does the same work in the browser and keeps selling when the internet drops. To keep it on the home screen, open it first, then:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong className="font-semibold">iPhone and iPad:</strong> in Safari, tap Share, then Add to Home Screen.</li>
          <li><strong className="font-semibold">Computer:</strong> in Chrome or Edge, choose Install in the address bar.</li>
        </ul>
        <Sw>iPhone na iPad: kwenye Safari gusa Share, kisha Add to Home Screen. Kompyuta: kwenye Chrome au Edge chagua Install.</Sw>
      </Card>
      {share && (
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center gap-6">
            <Image src="/pos/get-app-qr.svg" alt="QR code for delve.africa/get-app" width={160} height={160} unoptimized className="rounded-xl bg-white" />
            <div className="min-w-56 flex-1 space-y-3">
              <h2 className="text-lg font-medium">Give it to your staff</h2>
              <p>They scan this with the phone’s camera, or open the link you send. They sign in with your business code, their username and their PIN.</p>
              <p className="font-semibold select-all">delve.africa/get-app</p>
              <a href={`https://wa.me/?text=${encodeURIComponent(`Get DELVE POS on your phone: ${LINK}`)}`} target="_blank" rel="noopener" className={LINK_QUIET}>Send on WhatsApp</a>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
