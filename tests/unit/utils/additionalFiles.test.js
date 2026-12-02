import { describe, it, expect } from "vitest";
import {
  FALLBACK_READ_EXTENSIONS,
  readExtensionsFrom,
  additionalFileRejection,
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

describe("additionalFileRejection", () => {
  const reads = readExtensionsFrom([]);
  const check = (name) =>
    additionalFileRejection(name, reads, CHECKSUM_EXTENSIONS);

  it("rejects the production read file", () => {
    expect(check("A_L0_1_EKRN260046177-1A_23M3G3LT4_L3_2.fq.gz")).toEqual({
      kind: "read",
      extension: ".fq.gz",
    });
  });

  it("is case-insensitive", () => {
    expect(check("S1_R1.FASTQ.GZ")).toEqual({
      kind: "read",
      extension: ".fastq.gz",
    });
  });

  it("calls a read's checksum a checksum, not a read", () => {
    expect(check("S1_R1.fq.gz.md5")).toEqual({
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
});
