/**
 * Gerador puro TypeScript de QR Code (ISO/IEC 18004) em SVG inline, zero dependências externas.
 * Suporta modo Byte (UTF-8), correção de erro Nível M (15%), versões 1 a 10 (até 213 bytes).
 */

export interface QrCodeSvgOptions {
  size?: number;
  margin?: number;
  darkColor?: string;
  lightColor?: string;
  title?: string;
  className?: string;
}

interface VersionSpec {
  version: number;
  totalDataCodewords: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1Data: number;
  g2Blocks: number;
  g2Data: number;
  alignmentCoords: number[];
}

// Tabela ISO/IEC 18004 para Nível M (ECC ~15%), Versões 1 a 10
const VERSION_SPECS_M: VersionSpec[] = [
  { version: 1, totalDataCodewords: 16, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, alignmentCoords: [] },
  { version: 2, totalDataCodewords: 28, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, alignmentCoords: [6, 18] },
  { version: 3, totalDataCodewords: 44, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, alignmentCoords: [6, 22] },
  { version: 4, totalDataCodewords: 64, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, alignmentCoords: [6, 26] },
  { version: 5, totalDataCodewords: 86, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, alignmentCoords: [6, 30] },
  { version: 6, totalDataCodewords: 108, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, alignmentCoords: [6, 34] },
  { version: 7, totalDataCodewords: 124, ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, alignmentCoords: [6, 22, 38] },
  { version: 8, totalDataCodewords: 154, ecPerBlock: 22, g1Blocks: 2, g1Data: 38, g2Blocks: 2, g2Data: 39, alignmentCoords: [6, 24, 42] },
  { version: 9, totalDataCodewords: 182, ecPerBlock: 22, g1Blocks: 3, g1Data: 36, g2Blocks: 2, g2Data: 37, alignmentCoords: [6, 26, 46] },
  { version: 10, totalDataCodewords: 216, ecPerBlock: 26, g1Blocks: 4, g1Data: 43, g2Blocks: 1, g2Data: 44, alignmentCoords: [6, 28, 50] },
];

// Aritmética em GF(256) com polinômio primitivo 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function buildRsGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeRsRemainder(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = buildRsGenerator(ecCount);
  const work = new Uint8Array(data.length + ecCount);
  work.set(data, 0);

  for (let i = 0; i < data.length; i++) {
    const factor = work[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        work[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return work.slice(data.length);
}

function selectVersion(byteLength: number): VersionSpec {
  for (const spec of VERSION_SPECS_M) {
    const countBits = spec.version <= 9 ? 8 : 16;
    const totalBitsNeeded = 4 + countBits + byteLength * 8;
    if (totalBitsNeeded <= spec.totalDataCodewords * 8) {
      return spec;
    }
  }
  throw new Error(
    `Texto excede a capacidade máxima do QR Code (213 bytes UTF-8; recebido ${byteLength} bytes).`
  );
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bitBuffer: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bitBuffer.push((val >>> i) & 1);
    }
  };

  // Mode indicator: Byte (0100)
  pushBits(0b0100, 4);
  // Character count indicator
  pushBits(bytes.length, spec.version <= 9 ? 8 : 16);

  for (const b of bytes) {
    pushBits(b, 8);
  }

  const maxDataBits = spec.totalDataCodewords * 8;
  const terminatorLen = Math.min(4, maxDataBits - bitBuffer.length);
  pushBits(0, terminatorLen);

  while (bitBuffer.length % 8 !== 0) {
    bitBuffer.push(0);
  }

  const codewords = new Uint8Array(spec.totalDataCodewords);
  for (let i = 0; i < bitBuffer.length / 8; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | bitBuffer[i * 8 + b];
    }
    codewords[i] = byte;
  }

  // Pad bytes alternados 0xEC e 0x11
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  for (let i = bitBuffer.length / 8; i < spec.totalDataCodewords; i++) {
    codewords[i] = padBytes[padIdx % 2];
    padIdx++;
  }

  return codewords;
}

function buildFinalBitStream(dataCodewords: Uint8Array, spec: VersionSpec): number[] {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < spec.g1Blocks; i++) {
    const block = dataCodewords.slice(offset, offset + spec.g1Data);
    offset += spec.g1Data;
    dataBlocks.push(block);
    ecBlocks.push(computeRsRemainder(block, spec.ecPerBlock));
  }
  for (let i = 0; i < spec.g2Blocks; i++) {
    const block = dataCodewords.slice(offset, offset + spec.g2Data);
    offset += spec.g2Data;
    dataBlocks.push(block);
    ecBlocks.push(computeRsRemainder(block, spec.ecPerBlock));
  }

  const interleaved: number[] = [];
  const maxDataLen = Math.max(spec.g1Data, spec.g2Data);
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) interleaved.push(block[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      if (i < ec.length) interleaved.push(ec[i]);
    }
  }

  const bits: number[] = [];
  for (const byte of interleaved) {
    for (let b = 7; b >= 0; b--) {
      bits.push((byte >>> b) & 1);
    }
  }

  // Remainder bits (versões 2..6 possuem 7 bits extras)
  const remainderCount = spec.version >= 2 && spec.version <= 6 ? 7 : 0;
  for (let i = 0; i < remainderCount; i++) {
    bits.push(0);
  }

  return bits;
}

function createMatrix(size: number): { modules: Int8Array; isFunction: Uint8Array } {
  return {
    modules: new Int8Array(size * size), // 0 = claro, 1 = escuro
    isFunction: new Uint8Array(size * size),
  };
}

function setFunctionModule(
  modules: Int8Array,
  isFunction: Uint8Array,
  size: number,
  row: number,
  col: number,
  dark: boolean
) {
  const idx = row * size + col;
  modules[idx] = dark ? 1 : 0;
  isFunction[idx] = 1;
}

function drawFinderPattern(
  modules: Int8Array,
  isFunction: Uint8Array,
  size: number,
  topRow: number,
  leftCol: number
) {
  for (let dr = -1; dr <= 7; dr++) {
    for (let dc = -1; dc <= 7; dc++) {
      const r = topRow + dr;
      const c = leftCol + dc;
      if (r < 0 || r >= size || c < 0 || c >= size) continue;
      const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
      const dark = dist !== 2 && dist !== 4;
      setFunctionModule(modules, isFunction, size, r, c, dark);
    }
  }
}

function drawAlignmentPattern(
  modules: Int8Array,
  isFunction: Uint8Array,
  size: number,
  centerRow: number,
  centerCol: number
) {
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dist = Math.max(Math.abs(dr), Math.abs(dc));
      setFunctionModule(modules, isFunction, size, centerRow + dr, centerCol + dc, dist !== 1);
    }
  }
}

function computeFormatBits(maskPattern: number): number {
  // ECC Level M = 00
  const data = (0b00 << 3) | maskPattern;
  let rem = data << 10;
  const gen = 0b10100110111;
  for (let bit = 14; bit >= 10; bit--) {
    if ((rem >>> bit) & 1) {
      rem ^= gen << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function drawFormatBits(
  modules: Int8Array,
  isFunction: Uint8Array,
  size: number,
  maskPattern: number
) {
  const bits = computeFormatBits(maskPattern);

  for (let i = 0; i <= 5; i++) {
    setFunctionModule(modules, isFunction, size, 8, i, Boolean((bits >>> i) & 1));
  }
  setFunctionModule(modules, isFunction, size, 8, 7, Boolean((bits >>> 6) & 1));
  setFunctionModule(modules, isFunction, size, 8, 8, Boolean((bits >>> 7) & 1));
  setFunctionModule(modules, isFunction, size, 7, 8, Boolean((bits >>> 8) & 1));
  for (let i = 9; i < 15; i++) {
    setFunctionModule(modules, isFunction, size, 14 - i, 8, Boolean((bits >>> i) & 1));
  }

  for (let i = 0; i < 8; i++) {
    setFunctionModule(modules, isFunction, size, 8, size - 1 - i, Boolean((bits >>> i) & 1));
  }
  for (let i = 8; i < 15; i++) {
    setFunctionModule(modules, isFunction, size, size - 15 + i, 8, Boolean((bits >>> i) & 1));
  }
  setFunctionModule(modules, isFunction, size, size - 8, 8, true); // Dark module
}

function drawVersionBits(
  modules: Int8Array,
  isFunction: Uint8Array,
  size: number,
  version: number
) {
  if (version < 7) return;
  let rem = version << 12;
  const gen = 0b1111100100101;
  for (let bit = 17; bit >= 12; bit--) {
    if ((rem >>> bit) & 1) {
      rem ^= gen << (bit - 12);
    }
  }
  const bits = (version << 12) | rem;
  for (let i = 0; i < 18; i++) {
    const bitVal = Boolean((bits >>> i) & 1);
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    setFunctionModule(modules, isFunction, size, a, b, bitVal);
    setFunctionModule(modules, isFunction, size, b, a, bitVal);
  }
}

function shouldInvertMask(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function computePenaltyScore(modules: Int8Array, size: number): number {
  let penalty = 0;

  // Regra 1: 5+ módulos consecutivos da mesma cor em linha/coluna
  for (let r = 0; r < size; r++) {
    let runColor = -1;
    let runLen = 0;
    for (let c = 0; c < size; c++) {
      const color = modules[r * size + c];
      if (color === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = color;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  for (let c = 0; c < size; c++) {
    let runColor = -1;
    let runLen = 0;
    for (let r = 0; r < size; r++) {
      const color = modules[r * size + c];
      if (color === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = color;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Regra 2: blocos 2x2 da mesma cor
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const color = modules[r * size + c];
      if (
        color === modules[r * size + c + 1] &&
        color === modules[(r + 1) * size + c] &&
        color === modules[(r + 1) * size + c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Regra 3: padrão finder 1:1:3:1:1 com 4 claros antes ou depois
  const checkLinePattern = (getBit: (idx: number) => number) => {
    for (let i = 0; i <= size - 11; i++) {
      const patternA =
        getBit(i) === 1 &&
        getBit(i + 1) === 0 &&
        getBit(i + 2) === 1 &&
        getBit(i + 3) === 1 &&
        getBit(i + 4) === 1 &&
        getBit(i + 5) === 0 &&
        getBit(i + 6) === 1 &&
        getBit(i + 7) === 0 &&
        getBit(i + 8) === 0 &&
        getBit(i + 9) === 0 &&
        getBit(i + 10) === 0;
      const patternB =
        getBit(i) === 0 &&
        getBit(i + 1) === 0 &&
        getBit(i + 2) === 0 &&
        getBit(i + 3) === 0 &&
        getBit(i + 4) === 1 &&
        getBit(i + 5) === 0 &&
        getBit(i + 6) === 1 &&
        getBit(i + 7) === 1 &&
        getBit(i + 8) === 1 &&
        getBit(i + 9) === 0 &&
        getBit(i + 10) === 1;
      if (patternA || patternB) penalty += 40;
    }
  };

  for (let r = 0; r < size; r++) {
    checkLinePattern((c) => modules[r * size + c]);
  }
  for (let c = 0; c < size; c++) {
    checkLinePattern((r) => modules[r * size + c]);
  }

  // Regra 4: proporção de módulos escuros vs 50%
  let darkCount = 0;
  for (let i = 0; i < modules.length; i++) {
    darkCount += modules[i];
  }
  const total = size * size;
  const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
  penalty += k * 10;

  return penalty;
}

export function encodeQrCodeMatrix(text: string): { size: number; modules: Int8Array } {
  const bytes = new TextEncoder().encode(text);
  const spec = selectVersion(bytes.length);
  const size = 17 + 4 * spec.version;
  const dataCodewords = encodeDataCodewords(bytes, spec);
  const bits = buildFinalBitStream(dataCodewords, spec);

  const { modules, isFunction } = createMatrix(size);

  // Finder patterns
  drawFinderPattern(modules, isFunction, size, 0, 0);
  drawFinderPattern(modules, isFunction, size, 0, size - 7);
  drawFinderPattern(modules, isFunction, size, size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    setFunctionModule(modules, isFunction, size, 6, i, dark);
    setFunctionModule(modules, isFunction, size, i, 6, dark);
  }

  // Alignment patterns
  const coords = spec.alignmentCoords;
  for (let i = 0; i < coords.length; i++) {
    for (let j = 0; j < coords.length; j++) {
      const isCornerFinder =
        (i === 0 && j === 0) ||
        (i === 0 && j === coords.length - 1) ||
        (i === coords.length - 1 && j === 0);
      if (!isCornerFinder) {
        drawAlignmentPattern(modules, isFunction, size, coords[i], coords[j]);
      }
    }
  }

  // Reserva áreas de formato e versão antes da inserção zigue-zague
  drawFormatBits(modules, isFunction, size, 0);
  drawVersionBits(modules, isFunction, size, spec.version);

  // Inserção dos bits de dados + ECC em zigue-zague
  let bitIdx = 0;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5; // Pula coluna de timing vertical
    const upward = ((size - 1 - rightCol) / 2) % 2 === 0;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = rightCol - dc;
        const idx = r * size + c;
        if (!isFunction[idx]) {
          const bit = bitIdx < bits.length ? bits[bitIdx++] : 0;
          modules[idx] = bit;
        }
      }
    }
  }

  // Seleção da melhor máscara (menor penalidade ISO/IEC 18004)
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestModules = new Int8Array(modules);

  for (let mask = 0; mask < 8; mask++) {
    const candidate = new Int8Array(modules);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const idx = r * size + c;
        if (!isFunction[idx] && shouldInvertMask(mask, r, c)) {
          candidate[idx] ^= 1;
        }
      }
    }
    drawFormatBits(candidate, new Uint8Array(isFunction), size, mask);
    const penalty = computePenaltyScore(candidate, size);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  void bestMask;
  return { size, modules: bestModules };
}

function escapeSvgAttr(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Renderiza um QR Code válido (ISO/IEC 18004) como string `<svg>` inline determinística.
 */
export function renderQrCodeSvg(text: string, options: QrCodeSvgOptions = {}): string {
  const { size, modules } = encodeQrCodeMatrix(text);
  const pixelSize = options.size ?? 220;
  const margin = options.margin ?? 2;
  const darkColor = options.darkColor ?? "#0f172a";
  const lightColor = options.lightColor ?? "#ffffff";
  const title = options.title ?? `QR Code: ${text.slice(0, 60)}`;
  const viewBoxSize = size + margin * 2;

  const pathCommands: string[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r * size + c] === 1) {
        pathCommands.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }

  const classAttr = options.className ? ` class="${escapeSvgAttr(options.className)}"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewBoxSize} ${viewBoxSize}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="${escapeSvgAttr(title)}"${classAttr}><rect width="${viewBoxSize}" height="${viewBoxSize}" fill="${escapeSvgAttr(lightColor)}"/><path d="${pathCommands.join("")}" fill="${escapeSvgAttr(darkColor)}"/></svg>`;
}
