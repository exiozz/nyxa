// Scanner de QR code (caméra) + saisie manuelle
import { html, modal, $ } from '../ui.js';

export function scanModal(onResult) {
  let stream = null, raf = 0;
  const stop = () => { cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); };
  modal(html`<h2>Scanner le QR code</h2>
    <p class="small muted">Sur ton autre appareil : Réglages → Synchro → « Afficher le QR code ».</p>
    <video class="scan" id="v" playsinline muted></video>
    <p id="err" class="small warn"></p>
    <label>Ou colle le lien / la clé</label>
    <form id="pf" class="row"><input type="text" id="pv" placeholder="https://…#link/…" autocomplete="off" style="flex:1"><button class="btn pri">OK</button></form>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn ghost" data-close>Fermer</button></div>`,
  async (d, close) => {
    const done = txt => { stop(); close(); onResult(txt); };
    $('[data-close]', d).addEventListener('click', stop);
    $('#pf', d).onsubmit = e => { e.preventDefault(); if ($('#pv', d).value.trim()) done($('#pv', d).value.trim()); };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const v = $('#v', d); v.srcObject = stream; await v.play();
      const c = document.createElement('canvas'); const ctx = c.getContext('2d', { willReadFrequently: true });
      const tick = () => {
        if (!document.body.contains(v)) return stop();
        if (v.readyState >= 2) {
          c.width = v.videoWidth; c.height = v.videoHeight;
          ctx.drawImage(v, 0, 0);
          const img = ctx.getImageData(0, 0, c.width, c.height);
          const r = window.jsQR?.(img.data, c.width, c.height, { inversionAttempts: 'dontInvert' });
          if (r?.data) return done(r.data);
        }
        raf = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) { $('#err', d).textContent = 'Caméra indisponible (' + (e.name || e.message) + '). Colle le lien à la place.'; $('#v', d).hidden = true; }
  });
}

export function qrSvg(text) {
  const q = window.qrcode(0, 'M');
  q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
}
