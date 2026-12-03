import { test, expect } from "@playwright/test";

const id = "5fc012bda3efcb29338b7d58";
const group = {
  _id: "group-1",
  name: "Synthetic research group",
  ldapGroups: [],
};
const failedIngest = {
  status: "failed",
  attempts: 3,
  maxAttempts: 3,
  errorCode: "UPLOAD_ALREADY_CONSUMED",
  lastError: "An additional upload was already consumed.",
};

async function mockRun(
  page,
  { ingest = failedIngest, readOnly = false, member = true } = {}
) {
  const user = {
    username: "fixture-user",
    groups: member ? [group._id] : [],
    isAdmin: false,
  };
  const state = {
    reads: 0,
    writes: [],
    unexpected: [],
    run: {
      _id: id,
      name: "Synthetic ingestion example",
      owner: "fixture-user",
      group,
      sample: { _id: "sample-1", name: "Synthetic sample" },
      accessions: [],
      status: "pending",
      md5VerificationStatus: "pending",
      md5VerificationAttempts: 0,
      additionalFiles: [],
      rawFiles: [],
      libraryType: "Single-end",
      sequencingProvider: "Example provider",
      projectStorage: readOnly
        ? {
            state: "aws",
            acceptsHpcWrites: false,
            authoritativeLocation: "s3",
            s3Uri: "s3://synthetic/example",
          }
        : {
            state: "hpc",
            acceptsHpcWrites: true,
            authoritativeLocation: "hpc",
          },
    },
    ingest,
  };
  await page.addInitScript(() => {
    localStorage.setItem("auth._token.local", "Bearer synthetic-browser-test");
    localStorage.setItem("auth.strategy", "local");
  });
  // Intercept API calls regardless of the build's API_URL; only local web
  // assets/navigation may reach a server. No real login, DB or upload is used.
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const json = (body, status = 200) =>
      route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (path === "/me") return json({ user });
    if (path === "/run" && !request.isNavigationRequest()) {
      state.reads++;
      return json({
        run: state.run,
        ingest: state.ingest,
        actualAdditionalFiles: [],
        location: { authoritative: "hpc", baseUri: "/synthetic/run" },
      });
    }
    if (path === `/runs/${id}/reingest`) {
      state.writes.push({ path, body: request.postDataJSON() });
      state.ingest = { status: "pending", attempts: 0, errorCode: null };
      return json({ ingest: state.ingest, runId: id });
    }
    if (path.startsWith("/uploads")) {
      const cors = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "Location,Tus-Resumable,Upload-Offset",
      };
      if (request.method() === "POST")
        return route.fulfill({
          status: 201,
          headers: {
            ...cors,
            Location: `${url.origin}/uploads/fresh-fixture-upload`,
            "Tus-Resumable": "1.0.0",
          },
        });
      if (request.method() === "PATCH")
        return route.fulfill({
          status: 204,
          headers: {
            ...cors,
            "Tus-Resumable": "1.0.0",
            "Upload-Offset": String(request.postDataBuffer()?.length || 0),
          },
        });
    }
    if (path.startsWith("/options/")) return json({ options: [] });
    if (
      ["/groups", "/projects", "/samples", "/runs", "/news", "/users"].includes(
        path
      ) &&
      !request.isNavigationRequest()
    )
      return json({ [path.slice(1)]: path === "/groups" ? [group] : [] });
    if (
      url.origin === "http://localhost:3100" ||
      url.origin === "http://localhost:3000"
    )
      return route.continue();
    state.unexpected.push(request.url());
    return route.abort();
  });
  await page.goto(`/run?id=${id}`);
  await expect(
    page.getByRole("heading", { name: state.run.name })
  ).toBeVisible();
  return state;
}

test("terminal failure, explicit removal consent and successful retry resume polling", async ({
  page,
}, testInfo) => {
  const state = await mockRun(page);
  await expect(
    page.getByRole("heading", { name: "Ingestion failed before verification" })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Retry existing files" })
  ).toHaveCount(0);
  await page.waitForTimeout(5500);
  expect(state.reads).toBe(1);
  expect(state.writes).toEqual([]);
  await page.screenshot({
    path: testInfo.outputPath("ingest-failed.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Correct additional attachments" })
    .click();
  const remove = page.getByRole("button", {
    name: "Retry without undelivered attachments",
    exact: true,
  });
  await expect(remove).toBeDisabled();
  await page.getByTestId("removal-consent").check();
  await page.screenshot({
    path: testInfo.outputPath("ingest-correction.png"),
    fullPage: true,
  });
  await remove.click();
  await expect(
    page.getByRole("status").filter({ hasText: "Retry queued." })
  ).toBeVisible();
  expect(state.writes).toEqual([
    {
      path: `/runs/${id}/reingest`,
      body: { additionalFiles: [], replaceAdditionalFiles: true },
    },
  ]);
  const afterRefresh = state.reads;
  await expect
    .poll(() => state.reads, { timeout: 8000 })
    .toBeGreaterThan(afterRefresh);
  expect(state.writes).toHaveLength(1);
  expect(state.unexpected).toEqual([]);
});

test("fresh tus upload submits a partial replacement under the original filename", async ({
  page,
}) => {
  const state = await mockRun(page);
  await page
    .getByRole("button", { name: "Correct additional attachments" })
    .click();
  await page.getByTestId("additional-files-acknowledgement").check();
  await page
    .locator("input.uppy-Dashboard-input")
    .first()
    .setInputFiles({
      name: "report.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Synthetic documentation\n"),
    });
  await expect(
    page.getByRole("button", { name: "Confirm Uploaded Files" })
  ).toBeVisible();
  await page.getByTestId("names-consent").check();
  await page
    .getByRole("button", { name: "Retry with uploaded replacements" })
    .click();
  await expect.poll(() => state.writes.length).toBe(1);
  expect(state.writes[0]).toEqual({
    path: `/runs/${id}/reingest`,
    body: {
      additionalFiles: [
        {
          name: "report.txt",
          uploadName: "fresh-fixture-upload",
          uploadMethod: "local-filesystem",
        },
      ],
    },
  });
  expect(state.unexpected).toEqual([]);
});

test("mobile correction layout fits and read-only users cannot retry", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await mockRun(page, { member: false });
  await expect(
    page.getByText("Retrying requires creation access", { exact: false })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Correct additional attachments" })
  ).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("ingest-mobile-reader.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  expect(state.writes).toEqual([]);
});

test("archived projects explain why retry is unavailable", async ({ page }) => {
  const state = await mockRun(page, { readOnly: true });
  await expect(
    page.getByText("Retries are unavailable because", { exact: false })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Correct additional attachments" })
  ).toHaveCount(0);
  expect(state.writes).toEqual([]);
});

test("mobile users can review the complete removal scope without horizontal scrolling", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockRun(page);
  await page
    .getByRole("button", { name: "Correct additional attachments" })
    .click();
  await expect(page.getByTestId("removal-consent")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  const title = await page
    .getByRole("heading", { name: "Synthetic ingestion example" })
    .boundingBox();
  expect(title.width).toBeGreaterThan(300);
  await page.screenshot({
    path: testInfo.outputPath("ingest-mobile-correction.png"),
    fullPage: true,
  });
});
