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
 * General-purpose formats some library types (PacBio, Nanopore) accept as
 * reads, but which are just as often documentation: a zipped provider report,
 * a sample sheet in XML. Always allowed as additional files. On a run whose
 * own library type accepts one of them, the user is asked to confirm first.
 */
export const GENERIC_EXTENSIONS = [".xml", ".zip", ".tar", ".tar.gz", ".gz"];

/**
 * What to do with a file added to an additional files uploader.
 * Case-insensitive: SAMPLE_R1.FQ.GZ is as much a read as sample_r1.fq.gz.
 * @param {string} fileName - The file's name.
 * @param {object} lists - What to check against.
 * @param {string[]} lists.readExtensions - From readExtensionsFrom.
 * @param {string[]} lists.checksumExtensions - Checksum extensions we accept.
 * @param {string[]|null} [lists.libraryTypeExtensions] - The run's selected
 *   library type's read extensions, when there is one.
 * @returns {{action: "reject", kind: "read"|"checksum", extension: string}
 *   |{action: "confirm", extension: string}|null} Null to accept silently.
 */
export const checkAdditionalFile = (
  fileName,
  { readExtensions, checksumExtensions, libraryTypeExtensions }
) => {
  const name = String(fileName || "").toLowerCase();

  const checksum = longestMatch(name, checksumExtensions || []);
  if (checksum) {
    return { action: "reject", kind: "checksum", extension: checksum };
  }

  // Longest match first, so report.fastq.gz is a read (.fastq.gz), while
  // report.txt.gz only matches .gz and falls to the generic rule below.
  const read = longestMatch(name, readExtensions || []);
  if (read && !GENERIC_EXTENSIONS.includes(read)) {
    return { action: "reject", kind: "read", extension: read };
  }

  const generic = longestMatch(name, GENERIC_EXTENSIONS);
  if (!generic) return null;

  const selected = (libraryTypeExtensions || []).map(normalise);
  const clash = GENERIC_EXTENSIONS.filter(
    (ext) => name.endsWith(ext) && selected.includes(ext)
  ).sort((a, b) => b.length - a.length)[0];

  return clash ? { action: "confirm", extension: clash } : null;
};
