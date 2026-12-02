// Постын зураг — профайл зургаас ялгаатай нь дөрвөлжин таслахгүй,
// харьцааг нь хадгалж, их талыг нь 1200px болгон жижигрүүлнэ.
// Дэлгэрэнгүй зураг 1200px JPEG (чанар 0.82) үед ч 1 MB-аас хэтэрч
// сервер 400 буцаадаг байсан тул чанар + хэмжээг шатаар бууруулж
// 1 MB-д багтаах loop хийдэг (2026-12-02 засвар). Багтахгүй бол
// хамгийн жижиг хувилбарыг буцаана — сервер эцсийн шалгалт хийнэ.
const MAX_DATA_URL_LENGTH = 1024 * 1024;

function renderAt(img: HTMLImageElement, maxSide: number, quality: number): string {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Зураг боловсруулж чадсангүй');
  }
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

export function resizePostImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Зураг уншиж чадсангүй'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Зураг нээж чадсангүй'));
      img.onload = () => {
        try {
          // Эхлээд 1200px / 0.82 — ихэнх зурагт хангалттай. Багтахгүй бол
          // чанарыг, дараа нь хэмжээг бууруулна.
          const attempts: Array<{ maxSide: number; quality: number }> = [
            { maxSide: 1200, quality: 0.82 },
            { maxSide: 1200, quality: 0.7 },
            { maxSide: 1200, quality: 0.55 },
            { maxSide: 1000, quality: 0.55 },
            { maxSide: 1000, quality: 0.4 },
            { maxSide: 800, quality: 0.4 },
          ];
          let result = '';
          for (const a of attempts) {
            result = renderAt(img, a.maxSide, a.quality);
            if (result.length <= MAX_DATA_URL_LENGTH) {
              resolve(result);
              return;
            }
          }
          // Бүх оролдлого 1 MB-аас хэтэрсэн — хамгийн жижгийг нь буцаана.
          resolve(result);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Зураг боловсруулж чадсангүй'));
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
