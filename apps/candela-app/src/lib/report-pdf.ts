import { getFontEmbedCSS, toCanvas } from 'html-to-image';

/** An A4 page, in the units a PDF uses. */
const PAGE = { width: 595, height: 842, margin: 34, footer: 20 };
const TEXT_WIDTH = PAGE.width - PAGE.margin * 2;
const TEXT_HEIGHT = PAGE.height - PAGE.margin * 2 - PAGE.footer;
const GAP = 10;
/** Twice the size on screen, so that it prints sharply. */
const SHARP = 2;
const ROWS_TOGETHER = 3;

interface Piece {
  jpeg: Uint8Array;
  pixels: { width: number; height: number };
  height: number;
  top: number;
}

/** Buttons and other things that only make sense on screen carry `data-no-picture`. */
const wanted = (node: HTMLElement) => !(node instanceof HTMLElement && node.dataset.noPicture !== undefined);

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Some phones read the file only after a moment.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** A name that every computer accepts, such as "kandela-anitha-rao-insights". */
export const fileName = (...parts: string[]) =>
  ['kandela', ...parts]
    .map((part) => part.toLowerCase().replace(/[^a-z0-9\u00a0-\uffff]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean)
    .join('-');

const asBlob = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))), type, 0.92),
  );

/** Saves one graph as a picture. `heading` is written above it when the graph does not name itself. */
export async function savePicture(node: HTMLElement, name: string, heading?: string): Promise<void> {
  const graph = await toCanvas(node, { pixelRatio: SHARP, backgroundColor: '#ffffff', filter: wanted, style: { margin: '0', border: '0', boxShadow: 'none', borderRadius: '0' } });
  const edge = 20 * SHARP;
  const top = heading ? 34 * SHARP : 0;
  const canvas = document.createElement('canvas');
  canvas.width = graph.width + edge * 2;
  canvas.height = graph.height + edge * 2 + top;
  const draw = canvas.getContext('2d')!;
  draw.fillStyle = '#ffffff';
  draw.fillRect(0, 0, canvas.width, canvas.height);
  if (heading) {
    draw.fillStyle = getComputedStyle(node).color;
    draw.font = `600 ${16 * SHARP}px ${getComputedStyle(node).fontFamily}`;
    draw.textBaseline = 'top';
    draw.fillText(heading, edge, edge, graph.width);
  }
  draw.drawImage(graph, edge, edge + top);
  save(await asBlob(canvas, 'image/png'), `${name}.png`);
}

/** Saves every part marked `data-report-part` as one PDF. A part moves to the next page instead of being cut. */
export async function saveReport(report: HTMLElement, name: string): Promise<void> {
  const parts = Array.from(report.querySelectorAll<HTMLElement>('[data-report-part]'));
  await document.fonts.ready;
  const fontEmbedCSS = await getFontEmbedCSS(report);
  const options = { pixelRatio: SHARP, backgroundColor: '#ffffff', fontEmbedCSS };
  // Safari leaves pictures out of the very first capture.
  await toCanvas(parts[0], options);

  const pages: Piece[][] = [[]];
  let top = 0;
  const newPage = () => {
    pages.push([]);
    top = 0;
  };
  for (const part of parts) {
    const canvas = await toCanvas(part, options);
    const scale = TEXT_WIDTH / canvas.width;
    const add = async (from: number, to: number) => {
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = to - from;
      slice.getContext('2d')!.drawImage(canvas, 0, -from);
      const jpeg = new Uint8Array(await (await asBlob(slice, 'image/jpeg')).arrayBuffer());
      const height = slice.height * scale;
      pages[pages.length - 1].push({ jpeg, pixels: { width: slice.width, height: slice.height }, height, top });
      top += height;
    };

    const edge = part.getBoundingClientRect().top;
    const sharp = (y: number) => Math.round((y - edge) * SHARP);
    const head = part.querySelector('thead')?.getBoundingClientRect();
    const rows = Array.from(part.querySelectorAll('[data-report-part] > table > tbody > tr'), (row) => sharp(row.getBoundingClientRect().bottom));
    let from = 0;
    while (from < canvas.height) {
      const room = from + Math.floor((TEXT_HEIGHT - top) / scale);
      if (canvas.height <= room) {
        await add(from, canvas.height);
        break;
      }
      const fitting = rows.filter((row) => row > from && row <= room);
      // A table never starts with only a row or two at the bottom of a page.
      if (fitting.length >= ROWS_TOGETHER || (fitting.length > 0 && from > 0)) {
        const to = fitting[fitting.length - 1];
        await add(from, to);
        from = to;
        newPage();
        if (head && from < rows[rows.length - 1]) await add(sharp(head.top), sharp(head.bottom));
      } else if (top > 0) newPage();
      else {
        // Taller than a page, with nowhere good to cut.
        await add(from, room);
        from = room;
      }
    }
    top += GAP;
  }
  save(writePdf(pages), `${name}.pdf`);
}

/** Only pictures and page numbers are needed, which is little enough to write without a library. */
function writePdf(pages: Piece[][]): Blob {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const starts: number[] = [];
  let length = 0;
  const add = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, dictionary: string, stream?: Uint8Array) => {
    starts[id] = length;
    add(`${id} 0 obj\n`);
    if (stream) {
      add(`<< ${dictionary} /Length ${stream.length} >>\nstream\n`);
      add(stream);
      add('\nendstream');
    } else add(`<< ${dictionary} >>`);
    add('\nendobj\n');
  };

  add('%PDF-1.4\n');
  let next = 4;
  const kids: number[] = [];
  pages.forEach((pieces, index) => {
    const page = next++;
    const content = next++;
    const pictures = pieces.map(() => next++);
    kids.push(page);
    const names = pictures.map((id, at) => `/P${at} ${id} 0 R`).join(' ');
    object(
      page,
      `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Contents ${content} 0 R /Resources << /Font << /F 3 0 R >> /XObject << ${names} >> >>`,
    );
    const drawing = pieces.map((piece, at) => {
      const bottom = PAGE.height - PAGE.margin - piece.top - piece.height;
      return `q ${TEXT_WIDTH} 0 0 ${piece.height.toFixed(2)} ${PAGE.margin} ${bottom.toFixed(2)} cm /P${at} Do Q`;
    });
    const number = `BT /F 8 Tf 0.4 g ${PAGE.margin} ${PAGE.margin - 8} Td (Kandela   Page ${index + 1} of ${pages.length}) Tj ET`;
    object(content, '', encoder.encode([...drawing, number].join('\n')));
    pieces.forEach((piece, at) =>
      object(
        pictures[at],
        `/Type /XObject /Subtype /Image /Width ${piece.pixels.width} /Height ${piece.pixels.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
        piece.jpeg,
      ),
    );
  });
  object(1, '/Type /Catalog /Pages 2 0 R');
  object(2, `/Type /Pages /Count ${kids.length} /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}]`);
  object(3, '/Type /Font /Subtype /Type1 /BaseFont /Helvetica');
  const table = length;
  const entries = Array.from({ length: next - 1 }, (_, id) => `${String(starts[id + 1]).padStart(10, '0')} 00000 n \n`);
  add(`xref\n0 ${next}\n0000000000 65535 f \n${entries.join('')}trailer\n<< /Size ${next} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}
