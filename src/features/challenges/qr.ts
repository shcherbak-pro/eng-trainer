import qrcode from 'qrcode-generator';
import { LIMITS } from './format';

/** Byte-mode payloads are ASCII. Four clear modules surround every side. */
export function drawQR(canvas: HTMLCanvasElement, url: string) {
  if (!url || url.length > LIMITS.qr || /[^\x20-\x7e]/.test(url)) throw new Error('Unsupported QR size.');
  const code = qrcode(0, 'M');
  code.addData(url, 'Byte');
  code.make();
  const count = code.getModuleCount();
  const scale = 6;
  canvas.width = canvas.height = (count + 8) * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Cannot display QR.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (code.isDark(y, x)) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
    }
  }
  return count + 8;
}
