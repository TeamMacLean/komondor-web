import { describe, it, expect } from "vitest";
import {
  FALLBACK_READ_EXTENSIONS,
  readExtensionsFrom,
  checkAdditionalFile,
  GENERIC_EXTENSIONS,
} from "../../../utils/additionalFiles";
import { CHECKSUM_EXTENSIONS } from "../../../utils/constants";

describe("readExtensionsFrom", () => {
  it("includes the fallback read formats when no library types loaded", () => {
    expect(readExtensionsFrom([])).toEqual(
      expect.arrayContaining(FALLBACK_READ_EXTENSIONS)
    );
    expect(readExtensionsFrom(undefined)).toContain(".fq.gz");
  });

  it("adds every library type's extensions, normalised", () => {
    const exts = readExtensionsFrom([
      { extensions: [".SFF", "bax.h5"] },
      { extensions: [".zip"] },
      {},
    ]);
    expect(exts).toEqual(expect.arrayContaining([".sff", ".bax.h5", ".zip"]));
    expect(new Set(exts).size).toBe(exts.length);
  });
});

describe("checkAdditionalFile", () => {
  // As in prod: the Nanopore library type accepts generic formats as reads.
  const nanopore = [".fast5.gz", ".fastq.gz", ".zip", ".tar.gz", ".tar", ".gz"];
  const reads = readExtensionsFrom([
    { extensions: nanopore },
    { extensions: [".bax.h5", ".bas.h5", ".xml"] },
  ]);
  const check = (name, libraryTypeExtensions = null) =>
    checkAdditionalFile(name, {
      readExtensions: reads,
      checksumExtensions: CHECKSUM_EXTENSIONS,
      libraryTypeExtensions,
    });

  it("rejects the production read file", () => {
    expect(check("A_L0_1_EKRN260046177-1A_23M3G3LT4_L3_2.fq.gz")).toEqual({
      action: "reject",
      kind: "read",
      extension: ".fq.gz",
    });
  });

  it("is case-insensitive", () => {
    expect(check("S1_R1.FASTQ.GZ")).toEqual({
      action: "reject",
      kind: "read",
      extension: ".fastq.gz",
    });
  });

  it("calls a read's checksum a checksum, not a read", () => {
    expect(check("S1_R1.fq.gz.md5")).toEqual({
      action: "reject",
      kind: "checksum",
      extension: ".md5",
    });
    expect(check("all.sha256").kind).toBe("checksum");
    expect(check("all.sha1").kind).toBe("checksum");
  });

  it("allows documentation", () => {
    ["README.txt", "samples.csv", "report.pdf", "notes.docx", "noext"].forEach(
      (name) => expect(check(name)).toBeNull()
    );
  });

  it("allows every generic format on projects and samples, with no library type", () => {
    ["report.zip", "sheet.xml", "bundle.tar", "bundle.tar.gz", "notes.txt.gz"]
      .map((name) => check(name))
      .forEach((verdict) => expect(verdict).toBeNull());
    expect(GENERIC_EXTENSIONS).toEqual([
      ".xml",
      ".zip",
      ".tar",
      ".tar.gz",
      ".gz",
    ]);
  });

  it("allows a generic format the run's library type does not accept", () => {
    expect(check("report.zip", [".fq.gz", ".fastq.gz"])).toBeNull();
    expect(check("sheet.xml", nanopore)).toBeNull();
  });

  it("asks first when the run's library type accepts that format as reads", () => {
    expect(check("report.zip", nanopore)).toEqual({
      action: "confirm",
      extension: ".zip",
    });
    expect(check("bundle.TAR.GZ", nanopore)).toEqual({
      action: "confirm",
      extension: ".tar.gz",
    });
    expect(check("notes.txt.gz", nanopore)).toEqual({
      action: "confirm",
      extension: ".gz",
    });
  });

  it("still rejects a specific read format inside a generic wrapper", () => {
    expect(check("run1.fast5.gz", nanopore)).toMatchObject({
      action: "reject",
      extension: ".fast5.gz",
    });
  });
});
