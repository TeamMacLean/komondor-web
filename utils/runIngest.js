import { isEnaAdmin } from "~/utils/adminUsers";

// Queue state wins over a stale Run.status. Verification is independent:
// only in_progress proves that a checksum job is currently doing work.
export const shouldPollRun = (run, ingest) => {
  if (!run) return false;
  if (run.md5VerificationStatus === "in_progress") return true;
  if (["pending", "claimed"].includes(ingest?.status)) return true;
  if (ingest?.status === "failed") return false;
  return (
    ["pending", "processing"].includes(run.status) ||
    run.md5VerificationStatus === "pending"
  );
};

export const checksumsNeverStarted = (run) =>
  run?.md5VerificationStatus !== "in_progress" &&
  run?.md5VerificationStatus !== "complete" &&
  !(run?.md5VerificationAttempts > 0) &&
  !run?.md5VerificationCompletedAt &&
  !(run?.rawFiles || []).some(
    (read) => read.destinationMd5 || read.md5Mismatch === true
  ) &&
  !(run?.md5VerificationResult?.mismatches > 0);

// Mirrors creation access, not /groups read access. The populated run group
// supplies LDAP membership and deletion state; the API rechecks at submission.
export const canRetryRunIngest = (user, group) => {
  if (!user || !group?._id || group.deleted) return false;
  if (user.isAdmin === true || isEnaAdmin(user.username)) return true;
  if (Array.isArray(user.groups) && user.groups.length) {
    return user.groups.includes(group._id);
  }
  const memberships = user.memberOf ?? user.memberof;
  const names = Array.isArray(memberships) ? memberships : [memberships];
  return names.some(
    (name) =>
      typeof name === "string" &&
      (group.ldapGroups || []).some(
        (entry) =>
          typeof entry === "string" &&
          entry.toLowerCase() === name.toLowerCase()
      )
  );
};

// Send only fresh upload descriptors; never reconstruct the stored manifest
// from delivered files. With no replacement flag, omitted entries are retained.
export const additionalFileCorrections = (files) => {
  if (!Array.isArray(files) || !files.length) return null;
  const names = new Set();
  const result = [];
  for (const file of files) {
    if (
      !file ||
      typeof file.name !== "string" ||
      !file.name.trim() ||
      /[\\/]/.test(file.name) ||
      [...file.name].some((char) => char.charCodeAt(0) < 32) ||
      [".", ".."].includes(file.name) ||
      names.has(file.name) ||
      typeof file.uploadName !== "string" ||
      !file.uploadName.trim()
    ) {
      return null;
    }
    names.add(file.name);
    result.push({
      name: file.name,
      uploadName: file.uploadName,
      uploadMethod: "local-filesystem",
    });
  }
  return { additionalFiles: result };
};
