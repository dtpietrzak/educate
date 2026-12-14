// Minimal ISO/IEC 18004 QR Code Model 2 encoder (Byte mode, ECC Level L, versions 1-14).
// Zero dependencies; renders to a crisp canvas so dark-mode extensions can't invert its colors.
import { h } from "./dom.ts";

// [ecPerBlock, group1Blocks, group1DataCW, group2Blocks, group2DataCW] for ECC Level L, versions 1..14.
const SPEC: readonly [number, number, number, number, number][] = [
  [7, 1, 19, 0, 0],     // V1  (21x21)  17 bytes max
  [10, 1, 34, 0, 0],    // V2  (25x25)  32 bytes
  [15, 1, 55, 0, 0],    // V3  (29x29)  53 bytes
  [20, 1, 80, 0, 0],    // V4  (33x33)  78 bytes
  [26, 1, 108, 0, 0],   // V5  (37x37)  106 bytes
  [18, 2, 68, 0, 0],    // V6  (41x41)  134 bytes
  [20, 2, 78, 0, 0],    // V7  (45x45)  154 bytes
  [24, 2, 97, 0, 0],    // V8  (49x49)  192 bytes
  [30, 2, 116, 0, 0],   // V9  (53x53)  230 bytes
  [18, 2, 68, 2, 69],   // V10 (57x57)  271 bytes
  [20, 4, 81, 0, 0],    // V11 (61x61)  321 bytes
  [24, 2, 92, 2, 93],   // V12 (65x65)  367 bytes
  [26, 4, 107, 0, 0],   // V13 (69x69)  425 bytes
  [30, 3, 115, 1, 116], // V14 (73x73)  458 bytes
];

const ALIGN: readonly (readonly number[])[] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
];

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d).
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}

const gfMul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function rsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenerator(ecLen);
  const rem = new Uint8Array(ecLen);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor) {
      for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function formatBits(mask: number): number {
  // ECC Level L = 01
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if (rem & (1 << i)) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function versionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if (rem & (1 << i)) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

function maskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penalty(grid: Uint8Array, n: number): number {
  let score = 0;
  const at = (r: number, c: number) => grid[r * n + c];

  // Rule 1: 5+ consecutive same-color modules in a row or column.
  for (let r = 0; r < n; r++) {
    let runR = 1, runC = 1;
    for (let c = 1; c < n; c++) {
      if (at(r, c) === at(r, c - 1)) runR++;
      else { if (runR >= 5) score += runR - 2; runR = 1; }
      if (at(c, r) === at(c - 1, r)) runC++;
      else { if (runC >= 5) score += runC - 2; runC = 1; }
    }
    if (runR >= 5) score += runR - 2;
    if (runC >= 5) score += runC - 2;
  }

  // Rule 2: 2x2 blocks of the same color.
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = at(r, c);
      if (v === at(r, c + 1) && v === at(r + 1, c) && v === at(r + 1, c + 1)) score += 3;
    }
  }

  // Rule 4: balance of dark vs light modules.
  let dark = 0;
  for (let i = 0; i < grid.length; i++) dark += grid[i];
  const pct = (dark * 100) / grid.length;
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

export interface QrMatrix {
  version: number;
  size: number;
  /** Row-major 0/1 modules (size * size). */
  modules: Uint8Array;
}

/** Encodes a UTF-8 string into a QR Code matrix. Throws if longer than 458 UTF-8 bytes. */
export function encodeQr(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  let version = 0;
  for (let v = 1; v <= SPEC.length; v++) {
    const [, g1n, g1d, g2n, g2d] = SPEC[v - 1];
    const dataCW = g1n * g1d + g2n * g2d;
    const countBits = v < 10 ? 8 : 16;
    const totalBits = 4 + countBits + bytes.length * 8;
    if (totalBits <= dataCW * 8) { version = v; break; }
  }
  if (!version) throw new Error("Text is too long for a QR code");

  const [ecPerBlock, g1n, g1d, g2n, g2d] = SPEC[version - 1];
  const dataCW = g1n * g1d + g2n * g2d;

  // Build bit stream: mode (0100 = Byte), length, payload, terminator, pad to bytes, pad bytes.
  const bits: number[] = [];
  const push = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const cap = dataCW * 8;
  push(0, Math.min(4, cap - bits.length));
  while (bits.length % 8) bits.push(0);
  const pad = [0xec, 0x11];
  for (let i = 0; bits.length < cap; i++) push(pad[i & 1], 8);

  const dataBytes = new Uint8Array(dataCW);
  for (let i = 0; i < dataCW; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    dataBytes[i] = b;
  }

  // Split into RS blocks and compute EC codewords.
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < g1n; i++) {
    const block = dataBytes.subarray(offset, offset + g1d);
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, ecPerBlock));
    offset += g1d;
  }
  for (let i = 0; i < g2n; i++) {
    const block = dataBytes.subarray(offset, offset + g2d);
    dataBlocks.push(block);
    ecBlocks.push(rsRemainder(block, ecPerBlock));
    offset += g2d;
  }

  // Interleave data codewords, then EC codewords.
  const codewords: number[] = [];
  const maxData = Math.max(g1d, g2d);
  for (let i = 0; i < maxData; i++) {
    for (const b of dataBlocks) if (i < b.length) codewords.push(b[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const b of ecBlocks) codewords.push(b[i]);
  }

  // Build function-pattern matrix and reservation mask.
  const n = 17 + 4 * version;
  const base = new Uint8Array(n * n);
  const fixed = new Uint8Array(n * n);
  const setFixed = (r: number, c: number, v: number) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    base[r * n + c] = v;
    fixed[r * n + c] = 1;
  };

  // Finder patterns + 1-module separators.
  const finder = (tr: number, tc: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const dark =
          r >= 0 && r <= 6 && c >= 0 && c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFixed(tr + r, tc + c, dark ? 1 : 0);
      }
    }
  };
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);

  // Timing patterns.
  for (let i = 8; i < n - 8; i++) {
    setFixed(6, i, (i & 1) === 0 ? 1 : 0);
    setFixed(i, 6, (i & 1) === 0 ? 1 : 0);
  }

  // Alignment patterns.
  const centers = ALIGN[version - 1];
  for (const cr of centers) {
    for (const cc of centers) {
      // Skip only the three corners occupied by finder patterns (intermediate centers sit on timing patterns).
      if ((cr === 6 && cc === 6) || (cr === 6 && cc === n - 7) || (cr === n - 7 && cc === 6)) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
          setFixed(cr + r, cc + c, dark ? 1 : 0);
        }
      }
    }
  }

  // Dark module and format info reservations.
  setFixed(n - 8, 8, 1);
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      if (!fixed[8 * n + i]) fixed[8 * n + i] = 1;
      if (!fixed[i * n + 8]) fixed[i * n + 8] = 1;
    }
  }
  for (let i = 0; i < 8; i++) {
    fixed[8 * n + (n - 1 - i)] = 1;
    fixed[(n - 1 - i) * n + 8] = 1;
  }

  // Version info for versions >= 7.
  if (version >= 7) {
    const vb = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vb >>> i) & 1;
      const r = Math.floor(i / 3);
      const c = n - 11 + (i % 3);
      setFixed(r, c, bit);
      setFixed(c, r, bit);
    }
  }

  // Place data + EC bits in standard upward/downward zigzag.
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let col = n - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (fixed[r * n + c]) continue;
        const bit = bitIdx < totalBits ? (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1 : 0;
        base[r * n + c] = bit;
        bitIdx++;
      }
    }
    upward = !upward;
  }

  const writeFormat = (grid: Uint8Array, mask: number) => {
    const fb = formatBits(mask);
    for (let i = 0; i < 15; i++) {
      const bit = (fb >>> i) & 1;
      // Copy 1: around top-left finder.
      if (i < 6) grid[i * n + 8] = bit;
      else if (i < 8) grid[(i + 1) * n + 8] = bit;
      else if (i === 8) grid[8 * n + 7] = bit;
      else grid[8 * n + (14 - i)] = bit;
      // Copy 2: bottom-left and top-right.
      if (i < 8) grid[8 * n + (n - 1 - i)] = bit;
      else grid[(n - 15 + i) * n + 8] = bit;
    }
  };

  // Try all 8 masks and choose the lowest-penalty result.
  let best: Uint8Array | null = null;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    const cand = base.slice();
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!fixed[r * n + c] && maskBit(m, r, c)) cand[r * n + c] ^= 1;
      }
    }
    writeFormat(cand, m);
    const sc = penalty(cand, n);
    if (sc < bestScore) { bestScore = sc; best = cand; }
  }

  return { version, size: n, modules: best! };
}

/** Renders a QR Code canvas with a baked-in white quiet zone (immune to CSS/Dark Reader inversion). */
export function qrCanvas(text: string, label = "QR code"): HTMLCanvasElement {
  const { size, modules } = encodeQr(text);
  const quiet = 4;
  const full = size + quiet * 2;
  const scale = Math.max(4, Math.ceil(320 / full));
  const px = full * scale;
  const canvas = h("canvas", {
    class: "qr",
    width: px,
    height: px,
    role: "img",
    "aria-label": label,
  });
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (modules[r * size + c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
  return canvas;
}
