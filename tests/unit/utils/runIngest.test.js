import { describe, expect, it, afterEach, vi } from "vitest";
import {
  additionalFileCorrections,
  canRetryRunIngest,
} from "~/utils/runIngest";

afterEach(() => vi.unstubAllEnvs());
describe("ingestion creation permissions", () => {
  const group = { _id: "group-1", ldapGroups: ["CN=research,OU=groups"] };
  it.each([
    [{ groups: ["group-1"] }, true],
    [{ groups: ["other"], memberOf: "CN=research,OU=groups" }, false],
    [{ memberOf: "cn=RESEARCH,ou=groups" }, true],
    [{ memberof: ["CN=research,OU=groups"] }, true],
    [{ memberOf: "research" }, false],
    [{ username: "reader" }, false],
    [{ isAdmin: true }, true],
    [null, false],
  ])("matches creation permission for %j", (user, expected) => {
    expect(canRetryRunIngest(user, group)).toBe(expected);
  });
  it("grants ENA creation access by exact username only, never to deleted groups", () => {
    vi.stubEnv("ENA_ADMINS", "ena-admin");
    expect(canRetryRunIngest({ username: "ena-admin" }, group)).toBe(true);
    expect(canRetryRunIngest({ username: "admin" }, group)).toBe(false);
    expect(
      canRetryRunIngest({ username: "ena-admin" }, { ...group, deleted: true })
    ).toBe(false);
    expect(canRetryRunIngest({ isAdmin: true }, null)).toBe(false);
  });
});
describe("additional-file correction boundary", () => {
  it.each([
    [],
    [{ name: "report.txt" }],
    [{ name: "../report.txt", uploadName: "id" }],
    [
      { name: "report.txt", uploadName: "id" },
      { name: "report.txt", uploadName: "other" },
    ],
  ])("rejects incomplete or ambiguous descriptors: %j", (files) => {
    expect(additionalFileCorrections(files)).toBeNull();
  });
  it("preserves exact names and sends only partial fresh descriptors", () => {
    expect(
      additionalFileCorrections([
        {
          name: "Report.TXT",
          uploadName: "fresh",
          data: { private: true },
          uploadMethod: "hpc-mv",
        },
      ])
    ).toEqual({
      additionalFiles: [
        {
          name: "Report.TXT",
          uploadName: "fresh",
          uploadMethod: "local-filesystem",
        },
      ],
    });
  });
});
