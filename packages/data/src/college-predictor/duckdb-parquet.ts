/**
 * Server-side Parquet reader for manifest-pinned predictor indexes.
 */

import { readFile } from "node:fs/promises";
import { parquetRead } from "hyparquet";
import { compressors } from "hyparquet-compressors";

/**
 * readFile may hand back a view into a larger (pooled) buffer; hyparquet needs the exact
 * bytes, but the common single-allocation case is passed through instead of copied so a
 * cold start does not hold two copies of the index in memory
 */
function toArrayBuffer(file: Uint8Array): ArrayBuffer {
  if (file.byteOffset === 0 && file.byteLength === file.buffer.byteLength) {
    return file.buffer as ArrayBuffer;
  }
  return file.buffer.slice(
    file.byteOffset,
    file.byteOffset + file.byteLength,
  ) as ArrayBuffer;
}

export async function readParquetRows<T = Record<string, unknown>>(
  filePath: string,
): Promise<T[]> {
  const file = await readFile(filePath);
  const arrayBuffer = toArrayBuffer(file);

  let rows: unknown[] = [];
  await parquetRead({
    file: arrayBuffer,
    rowFormat: "object",
    compressors,
    onComplete: (data) => {
      rows = data;
    },
  });

  return rows as T[];
}
