const VERSION = 5;
const SIZE = 17 + (4 * VERSION);
const DATA_CODEWORDS = 108;
const ECC_CODEWORDS = 26;
const MAX_BYTES = 106;
const QUIET_ZONE = 4;

function degree(value) {
  let result = -1;
  while (value !== 0) {
    result++;
    value >>>= 1;
  }
  return result;
}

function remainder(value, polynomial) {
  while (degree(value) >= degree(polynomial)) {
    value ^= polynomial << (degree(value) - degree(polynomial));
  }
  return value;
}

function multiply(left, right) {
  let result = 0;
  while (right !== 0) {
    if (right & 1) {
      result ^= left;
    }
    right >>>= 1;
    left <<= 1;
    if (left & 0x100) {
      left ^= 0x11d;
    }
  }
  return result;
}

function appendBits(bits, value, count) {
  for (let shift = count - 1; shift >= 0; shift--) {
    bits.push((value >>> shift) & 1);
  }
}

function makeCodewords(bytes) {
  if (bytes.length > MAX_BYTES) {
    throw new RangeError(`QR payload must be no more than ${MAX_BYTES} bytes.`);
  }

  const bits = [];
  appendBits(bits, 0b0100, 4);
  appendBits(bits, bytes.length, 8);
  for (const byte of bytes) {
    appendBits(bits, byte, 8);
  }
  appendBits(bits, 0, Math.min(4, DATA_CODEWORDS * 8 - bits.length));
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const data = [];
  for (let index = 0; index < bits.length; index += 8) {
    let value = 0;
    for (let bit = 0; bit < 8; bit++) {
      value = (value << 1) | bits[index + bit];
    }
    data.push(value);
  }
  for (let pad = 0; data.length < DATA_CODEWORDS; pad++) {
    data.push(pad % 2 === 0 ? 0xec : 0x11);
  }

  let generator = [1];
  let root = 1;
  for (let index = 0; index < ECC_CODEWORDS; index++) {
    const next = new Array(generator.length + 1).fill(0);
    for (let term = 0; term < generator.length; term++) {
      next[term] ^= generator[term];
      next[term + 1] ^= multiply(generator[term], root);
    }
    generator = next;
    root = multiply(root, 2);
  }

  const ecc = new Array(ECC_CODEWORDS).fill(0);
  for (const byte of data) {
    const factor = byte ^ ecc[0];
    ecc.shift();
    ecc.push(0);
    for (let index = 0; index < ECC_CODEWORDS; index++) {
      ecc[index] ^= multiply(generator[index + 1], factor);
    }
  }

  return [...data, ...ecc];
}

function makeMatrix(codewords) {
  const modules = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));
  const functionModules = Array.from({ length: SIZE }, () => new Array(SIZE).fill(false));

  function setFunction(row, column, dark) {
    if (row >= 0 && row < SIZE && column >= 0 && column < SIZE) {
      modules[row][column] = dark;
      functionModules[row][column] = true;
    }
  }

  function drawFinder(centerRow, centerColumn) {
    for (let rowOffset = -4; rowOffset <= 4; rowOffset++) {
      for (let columnOffset = -4; columnOffset <= 4; columnOffset++) {
        const distance = Math.max(Math.abs(rowOffset), Math.abs(columnOffset));
        setFunction(
          centerRow + rowOffset,
          centerColumn + columnOffset,
          distance !== 2 && distance !== 4
        );
      }
    }
  }

  drawFinder(3, 3);
  drawFinder(3, SIZE - 4);
  drawFinder(SIZE - 4, 3);

  for (let rowOffset = -2; rowOffset <= 2; rowOffset++) {
    for (let columnOffset = -2; columnOffset <= 2; columnOffset++) {
      const distance = Math.max(Math.abs(rowOffset), Math.abs(columnOffset));
      setFunction(30 + rowOffset, 30 + columnOffset, distance !== 1);
    }
  }

  for (let index = 8; index < SIZE - 8; index++) {
    const dark = index % 2 === 0;
    setFunction(6, index, dark);
    setFunction(index, 6, dark);
  }

  const formatData = 0b01000;
  const formatBits = ((formatData << 10) | remainder(formatData << 10, 0x537)) ^ 0x5412;
  const firstFormatCoordinates = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
    [7, 8], [8, 8], [8, 7], [8, 5], [8, 4], [8, 3],
    [8, 2], [8, 1], [8, 0]
  ];
  const secondFormatCoordinates = [
    ...Array.from({ length: 8 }, (_, index) => [8, SIZE - 1 - index]),
    ...Array.from({ length: 7 }, (_, index) => [SIZE - 7 + index, 8])
  ];
  for (let index = 0; index < 15; index++) {
    const dark = ((formatBits >>> index) & 1) !== 0;
    setFunction(...firstFormatCoordinates[index], dark);
    setFunction(...secondFormatCoordinates[index], dark);
  }
  setFunction(SIZE - 8, 8, true);

  const dataBits = codewords.flatMap((byte) =>
    Array.from({ length: 8 }, (_, index) => (byte >>> (7 - index)) & 1)
  );
  let bitIndex = 0;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) {
      right = 5;
    }
    for (let vertical = 0; vertical < SIZE; vertical++) {
      const upward = ((right + 1) & 2) === 0;
      const row = upward ? SIZE - 1 - vertical : vertical;
      for (let offset = 0; offset < 2; offset++) {
        const column = right - offset;
        if (functionModules[row][column]) {
          continue;
        }
        let dark = dataBits[bitIndex++] === 1;
        if ((row + column) % 2 === 0) {
          dark = !dark;
        }
        modules[row][column] = dark;
      }
    }
  }

  return modules;
}

async function toCanvas(canvas, text, { width = 270 } = {}) {
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new TypeError("A canvas element is required.");
  }
  if (typeof text !== "string") {
    throw new TypeError("QR payload must be a string.");
  }
  if (!Number.isSafeInteger(width) || width < 1) {
    throw new TypeError("Canvas width must be a positive whole number.");
  }

  const bytes = new TextEncoder().encode(text);
  const modules = makeMatrix(makeCodewords(bytes));
  const context = canvas.getContext("2d");
  if (!context) {
    throw new TypeError("Canvas 2D context is unavailable.");
  }

  const fullSize = SIZE + (2 * QUIET_ZONE);
  canvas.width = width;
  canvas.height = width;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, width);
  context.fillStyle = "#000000";
  for (let row = 0; row < SIZE; row++) {
    for (let column = 0; column < SIZE; column++) {
      if (!modules[row][column]) {
        continue;
      }
      const left = Math.floor(((column + QUIET_ZONE) * width) / fullSize);
      const top = Math.floor(((row + QUIET_ZONE) * width) / fullSize);
      const right = Math.ceil(((column + QUIET_ZONE + 1) * width) / fullSize);
      const bottom = Math.ceil(((row + QUIET_ZONE + 1) * width) / fullSize);
      context.fillRect(left, top, right - left, bottom - top);
    }
  }
  return canvas;
}

globalThis.QRCode = Object.freeze({ toCanvas });
