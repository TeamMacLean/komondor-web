// What may not go in an "Additional files" uploader: raw reads and checksums.
//
// The read extensions come from the library types in the store, which is the
// list admins maintain. That alone was not enough: the new sample and new
// project forms never load library types, so the list was empty there and
// every read was let through. A user put a sample's .fq.gz reads in its
// additional files that way. The fallback below is always included, so the
// common read formats are refused even when the store has not loaded.

/** Read formats refused even when library types have not loaded. */
export const FALLBACK_READ_EXTENSIONS = [
  ".fastq.gz",
  ".fq.gz",
  ".fastq",
  ".fq",
  ".cram",
  ".bam",
  ".sff",
  ".bax.h5",
  ".bas.h5",
  ".fast5",
  ".fast5.gz",
  ".pod5",
];

const normalise = (ext) => {
  const lower = String(ext || "")
    .trim()
    .toLowerCase();
  if (!lower) return null;
  return lower.startsWith(".") ? lower : `.${lower}`;
};

/**
 * Every read extension any library type accepts, plus the fallback list.
 * @param {Array<{extensions?: string[]}>} libraryTypes - From the store.
 * @returns {string[]} Lower-case extensions, each starting with a dot.
 */
export const readExtensionsFrom = (libraryTypes) => {
  const fromTypes = (Array.isArray(libraryTypes) ? libraryTypes : []).flatMap(
    (type) => (type && Array.isArray(type.extensions) ? type.extensions : [])
  );
  return [
    ...new Set(
      [...FALLBACK_READ_EXTENSIONS, ...fromTypes].map(normalise).filter(Boolean)
    ),
  ];
};

const longestMatch = (name, extensions) =>
  extensions
    .map(normalise)
    .filter((ext) => ext && name.endsWith(ext))
    .sort((a, b) => b.length - a.length)[0] || null;

/**
 * Why a file may not go in an additional files uploader, if it may not.
 * Case-insensitive: SAMPLE_R1.FQ.GZ is as much a read as sample_r1.fq.gz.
 * @param {string} fileName - The file's name.
 * @param {string[]} readExtensions - From readExtensionsFrom.
 * @param {string[]} checksumExtensions - Checksum extensions we accept.
 * @returns {{kind: "read"|"checksum", extension: string}|null} Null if allowed.
 */
export const additionalFileRejection = (
  fileName,
  readExtensions,
  checksumExtensions
) => {
  const name = String(fileName || "").toLowerCase();

  const checksum = longestMatch(name, checksumExtensions || []);
  if (checksum) return { kind: "checksum", extension: checksum };

  const read = longestMatch(name, readExtensions || []);
  if (read) return { kind: "read", extension: read };

  return null;
};
