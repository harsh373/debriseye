import { unzipSync } from "fflate";

const MAX_BYTES = 4 * 1024 * 1024;

const FRAMES = 5;
const SIZE = 128;
const COUNT = FRAMES * SIZE * SIZE;

export async function readBurstPreview(
  file: File,
): Promise<number[][][]> {
  if (file.size > MAX_BYTES) {
    throw new Error("File exceeds the 4 MiB upload limit.");
  }

  const buffer = new Uint8Array(await file.arrayBuffer());

  const archive = unzipSync(buffer, {
    filter(entry) {
      if (entry.name !== "burst.npy") return false;

      if (entry.originalSize > MAX_BYTES) {
        throw new Error("Burst array exceeds 4 MiB.");
      }

      return true;
    },
  });

  const data = archive["burst.npy"];

  if (!data) {
    throw new Error("The archive must contain burst.npy.");
  }

  if (data.length < 10 || data.length > MAX_BYTES) {
    throw new Error("Invalid NumPy array size.");
  }

  const magic = [147, 78, 85, 77, 80, 89];

  if (!magic.every((value, i) => data[i] === value)) {
    throw new Error("Invalid NumPy file.");
  }

  const view = new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength,
  );

  const version = data[6];

  if (![1, 2, 3].includes(version)) {
    throw new Error("Unsupported NumPy version.");
  }

  const headerStart = version === 1 ? 10 : 12;

  const headerLength =
    version === 1
      ? view.getUint16(8, true)
      : view.getUint32(8, true);

  const offset = headerStart + headerLength;

  if (offset > data.length) {
    throw new Error("Invalid NumPy header.");
  }

  const header = new TextDecoder().decode(
    data.subarray(headerStart, offset),
  );

  const dtype = header.match(
    /['"]descr['"]\s*:\s*['"]([^'"]+)['"]/,
  )?.[1];

  const shape = header
    .match(/['"]shape['"]\s*:\s*\(([^)]*)\)/)?.[1]
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map(Number);

  if (
    !shape ||
    shape.length !== 3 ||
    shape[0] !== FRAMES ||
    shape[1] !== SIZE ||
    shape[2] !== SIZE
  ) {
    throw new Error("Expected burst shape (5, 128, 128).");
  }

  if (!dtype) {
    throw new Error("Missing NumPy data type.");
  }

  const fortran = /['"]fortran_order['"]\s*:\s*True/.test(
    header,
  );

  const littleEndian = !dtype.startsWith(">");

  const type = dtype.replace(/^[<>=|]/, "");

  const bytes = Number(type.slice(1));

  if (
    !["f4", "f8", "u1", "u2", "i1", "i2", "i4", "u4", "b1"]
      .includes(type)
  ) {
    throw new Error(
      `Local preview unavailable for ${dtype}. You can still submit it to the ML service.`,
    );
  }

  if (offset + COUNT * bytes > data.length) {
    throw new Error("Incomplete NumPy array.");
  }

  function read(index: number): number {
    const pos = offset + index * bytes;

    switch (type) {
      case "f4":
        return view.getFloat32(pos, littleEndian);

      case "f8":
        return view.getFloat64(pos, littleEndian);

      case "u1":
      case "b1":
        return view.getUint8(pos);

      case "u2":
        return view.getUint16(pos, littleEndian);

      case "u4":
        return view.getUint32(pos, littleEndian);

      case "i1":
        return view.getInt8(pos);

      case "i2":
        return view.getInt16(pos, littleEndian);

      case "i4":
        return view.getInt32(pos, littleEndian);

      default:
        throw new Error("Unsupported data type.");
    }
  }

  return Array.from({ length: FRAMES }, (_, t) =>
    Array.from({ length: SIZE }, (_, y) =>
      Array.from({ length: SIZE }, (_, x) => {
        const index = fortran
          ? t + FRAMES * y + FRAMES * SIZE * x
          : t * SIZE * SIZE + y * SIZE + x;

        const value = Math.fround(read(index));

        if (
          !Number.isFinite(value) ||
          value < 0 ||
          value > 1
        ) {
          throw new Error(
            "Burst values must be finite and within [0, 1].",
          );
        }

        return value;
      }),
    ),
  );
}