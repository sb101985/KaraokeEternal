// Baylor Lab: a printable sign with the room's QR code, so it doesn't have to stay on the TV
import { MARK } from 'components/Logo/mark'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))

export default async function printQRSign ({ url, roomName }: { url: string, roomName?: string }) {
  // open the window first (pop-up blockers allow it only straight from the click), fill it once the QR library loads
  const win = window.open('', 'bl-qr-sign', 'popup=yes,width=900,height=1000')
  if (!win) {
    alert('Allow pop-ups for this site to print the sign.')
    return
  }
  const { default: qrcode } = await import('qrcode-generator')
  const qr = qrcode(0, 'M')
  qr.addData(url)
  qr.make()
  const svg = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true })
  const host = new URL(url).host

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Baylor Lab Karaoke — scan to join</title>
<style>
@page { size: letter portrait; margin: 0; } /* no browser header/footer (URL, date) */
* { box-sizing: border-box; }
html, body { margin: 0; background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; color: #0f172a; font-family: "Exo 2", "Segoe UI", system-ui, -apple-system, sans-serif; }
.sheet { min-height: 11in; padding: 0.5in; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 0.18in; }
.logo { width: 1.5in; height: 1.5in; }
h1 { margin: 0; font-size: 44pt; font-weight: 800; letter-spacing: -0.01em;
  background: linear-gradient(135deg, #1fbfff, #6870ff, #9650fa); -webkit-background-clip: text; background-clip: text; color: transparent;
  /* descender room: keeps the tails of g, j, p, q, y from being cut off (Dec 13 2026) */ padding-bottom: .18em; margin-bottom: -.18em; -webkit-box-decoration-break: clone; box-decoration-break: clone;
}
.kicker { margin: -0.08in 0 0; font-size: 13pt; font-weight: 800; letter-spacing: 0.5em; text-transform: uppercase; color: #475569; }
.qr { width: 4.6in; height: 4.6in; padding: 0.12in; border: 3px solid #c7d2fe; border-radius: 0.28in; margin-top: 0.12in; }
.qr svg { width: 100%; height: 100%; display: block; }
.cta { margin: 0.06in 0 0; font-size: 22pt; font-weight: 800; }
.steps { margin: 0; font-size: 13pt; color: #334155; }
.url { margin-top: 0.06in; font-size: 18pt; font-weight: 700; color: #4f46e5; }
.room { font-size: 11pt; color: #64748b; }
@media screen { body { background: #e2e8f0; } .sheet { width: 8.5in; margin: 0.3in auto; background: #fff; box-shadow: 0 10px 40px rgba(0,0,0,.2); } }
/* printers often drop backgrounds, which would hide gradient text: print the title in solid color */
@media print { h1 { background: none; color: #4f46e5; -webkit-text-fill-color: #4f46e5; } .sheet { min-height: 10.9in; } }
</style></head><body>
<div class="sheet">
  <img class="logo" src="${MARK}" alt="">
  <h1>Baylor Lab Karaoke</h1>
  <p class="kicker">Sing with us</p>
  <div class="qr">${svg}</div>
  <p class="cta">Scan to join and queue up a song</p>
  <p class="steps">Point your phone’s camera at the code, sign in, then pick your songs.</p>
  <div class="url">${esc(host)}</div>
  ${roomName ? `<div class="room">Room: ${esc(roomName)}</div>` : ''}
</div>
<script>window.onload = () => setTimeout(() => window.print(), 300)</script>
</body></html>`

  win.document.open()
  win.document.write(html)
  win.document.close()
}
