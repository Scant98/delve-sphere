import { PosApp } from "@/components/pos/app";

// Runs before, and without, the app's own files. If they cannot start (an old iPad or browser, or a broken download), the page says so
// instead of loading for ever. Written in old JavaScript on purpose. The app removes the note by marking <html data-pos> when it starts.
const GUARD = `(function () {
  function show() {
    var d = document, n = d.getElementById("pos-stuck");
    if (n && !d.documentElement.hasAttribute("data-pos")) n.style.display = "block";
  }
  window.addEventListener("error", function (e) { if (e.message && /SyntaxError/.test(e.message)) setTimeout(show, 1500); });
  setTimeout(show, 12000);
})();`;

export default function Page() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: GUARD }} />
      <PosApp />
      <div id="pos-stuck" role="alert" suppressHydrationWarning style={{ display: "none", position: "fixed", left: 16, right: 16, bottom: 24, zIndex: 50, padding: 20, borderRadius: 16, background: "#fff", color: "#10201c", fontFamily: "system-ui, sans-serif", fontSize: 16, lineHeight: 1.5 }}>
        <strong>DELVE POS could not start on this device.</strong>
        <p style={{ margin: "8px 0" }}>Check the internet, then <a href="/pos" style={{ textDecoration: "underline" }}>try again</a>. On an iPad or iPhone, open Settings, General, Software Update. DELVE POS needs version 15.4 or newer.</p>
        <p lang="sw" style={{ margin: 0 }}>Angalia intaneti, kisha <a href="/pos" style={{ textDecoration: "underline" }}>jaribu tena</a>. Kwenye iPad au iPhone, fungua Settings, General, Software Update. Inahitaji toleo la 15.4 au jipya zaidi.</p>
      </div>
    </>
  );
}
