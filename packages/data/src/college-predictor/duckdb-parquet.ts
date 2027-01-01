/**
 * server-side parquet reader for manifest-pinned predictor indexes
 */

import { readFile } from "node:fs/promises";
import {
  type FileMetaData,
  parquetMetadata,
  parquetRead,
  parquetSchema,
} from "hyparquet";

type Compressors = NonNullable<
  Parameters<typeof parquetRead>[0]["compressors"]
>;

/** codecs hyparquet decodes itself; anything else needs hyparquet-compressors */
const BUILT_IN_CODECS = new Set(["UNCOMPRESSED", "SNAPPY"]);

/**
 * the extra codecs add a noticeable import on a cold start, so they load only for files that
 * use them; v5 indexes are written uncompressed for this reason
 */
async function compressorsFor(
  metadata: FileMetaData,
): Promise<Compressors | undefined> {
  const needed = metadata.row_groups.some((group) =>
    group.columns.some(
      (column) =>
        column.meta_data && !BUILT_IN_CODECS.has(column.meta_data.codec),
    ),
  );
  if (!needed) return undefined;
  const { compressors } = await import("hyparquet-compressors");
  return compressors;
}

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

type ColumnValues = ArrayLike<unknown>;
type RowFactory = (columns: ColumnValues[], index: number) => object;

/** names that an object literal treats specially, or that a generated literal cannot carry */
function safeColumnNames(names: string[]): boolean {
  return names.every(
    (name) => typeof name === "string" && name !== "__proto__",
  );
}

/**
 * one generated object literal for every row, so all rows share one V8 shape. hyparquet's
 * `rowFormat: "object"` assigns keys one by one, and the predictors' `{ ...row, state }` copy
 * of those rows is ~20x slower. keys are JSON string literals of the schema's column names,
 * so no column name can inject code
 */
function rowFactory(names: string[]): RowFactory {
  const fields = names
    .map((name, index) => `${JSON.stringify(name)}: c[${index}][i]`)
    .join(", ");
  return new Function("c", "i", `return { ${fields} };`) as RowFactory;
}

async function readRowsByColumn<T>(
  arrayBuffer: ArrayBuffer,
): Promise<T[] | null> {
  const metadata = parquetMetadata(arrayBuffer);
  const names = parquetSchema(metadata).children.map(
    (child) => child.element.name,
  );
  if (!safeColumnNames(names)) return null;
  const numRows = Number(metadata.num_rows);
  const columns = new Map<string, unknown[]>(
    names.map((name) => [name, new Array<unknown>(numRows)]),
  );
  await parquetRead({
    file: arrayBuffer,
    metadata,
    compressors: await compressorsFor(metadata),
    onChunk: ({ columnName, columnData, rowStart }) => {
      const target = columns.get(columnName);
      if (!target) return;
      for (let i = 0; i < columnData.length; i++) {
        target[rowStart + i] = columnData[i];
      }
    },
  });
  const ordered = names.map((name) => columns.get(name) as unknown[]);
  const makeRow = rowFactory(names);
  const rows = new Array<T>(numRows);
  for (let i = 0; i < numRows; i++) {
    rows[i] = makeRow(ordered, i) as T;
  }
  return rows;
}

/** rows with the keys in schema order and the values hyparquet's object rows hold */
export async function readParquetRows<T = Record<string, unknown>>(
  filePath: string,
): Promise<T[]> {
  const file = await readFile(filePath);
  const arrayBuffer = toArrayBuffer(file);

  const byColumn = await readRowsByColumn<T>(arrayBuffer);
  if (byColumn) return byColumn;

  let rows: unknown[] = [];
  const metadata = parquetMetadata(arrayBuffer);
  await parquetRead({
    file: arrayBuffer,
    metadata,
    rowFormat: "object",
    compressors: await compressorsFor(metadata),
    onComplete: (data) => {
      rows = data;
    },
  });

  return rows as T[];
}
