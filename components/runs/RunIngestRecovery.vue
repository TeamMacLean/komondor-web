<template>
  <section v-if="visible" class="box mt-4" aria-labelledby="ingest-title">
    <h2 id="ingest-title" class="title is-5">{{ title }}</h2>
    <p v-if="active" role="status">
      {{
        ingest.status === "claimed"
          ? "Files are being processed."
          : "Waiting for a worker to process the files."
      }}
      This does not yet confirm delivery or checksum verification.
    </p>
    <template v-else-if="failed">
      <p v-if="neverStarted">
        Ingestion stopped before checksum verification started.
      </p>
      <p v-else>
        Ingestion has stopped. Checksum results are shown separately below.
      </p>
      <p v-if="consumed" class="mt-2" data-testid="consumed-guidance">
        An additional upload was already used by another record. Upload a fresh
        copy under its original filename, or explicitly remove the undelivered
        attachments before retrying.
      </p>
      <p v-else class="mt-2">
        Review the failure with a system administrator and correct its cause
        before retrying. This status alone does not establish which files
        arrived.
      </p>
      <details v-if="ingest.lastError" class="mt-2">
        <summary>Technical error details</summary>
        <p class="error-detail">{{ ingest.lastError }}</p>
      </details>
      <p class="mt-3">
        The original undelivered attachment list is not available on this page.
        The files listed below cannot reconstruct it. If you do not know the
        exact original filenames, ask a system administrator to inspect the
        failed job before choosing a correction. Do not create a second run.
      </p>
      <p v-if="readOnly" class="notification is-warning is-light mt-3">
        Retries are unavailable because this project's storage is read-only.
      </p>
      <p v-else-if="!allowed" class="mt-3">
        Retrying requires creation access to this run's group. Ask a group
        member or an ENA administrator for help.
      </p>
      <div v-else class="mt-4">
        <b-button
          v-if="!consumed"
          :disabled="blocked || editing"
          :loading="submitting"
          @click="submit('existing')"
        >
          Retry existing files
        </b-button>
        <b-button
          v-if="!editing"
          class="ml-2"
          :disabled="blocked"
          @click="editing = true"
        >
          Correct additional attachments
        </b-button>
        <div v-if="editing" class="mt-4">
          <h3 class="title is-6">Replace attachments by filename</h3>
          <p class="mb-3">
            Upload fresh copies with exactly the same filenames as the original
            undelivered attachments (including capitalisation). Only those names
            are updated; all omitted attachments and raw reads are retained. A
            different filename adds an attachment and leaves the old one in
            place. Already delivered attachments cannot be replaced.
          </p>
          <fieldset :disabled="submitting || needsRefresh">
            <Uploader
              ref="uploader"
              additional-files
              :library-type-extensions="libraryTypeExtensions"
              reads-location-hint="This correction is only for additional documentation. Ask a system administrator about raw reads or checksum-file corrections."
              @upload-status-change="uploadsChanged"
            />
            <ul v-if="uploadNames.length" class="mt-3">
              <li v-for="name in uploadNames" :key="name">{{ name }}</li>
            </ul>
            <label class="checkbox mt-3">
              <input
                v-model="namesConfirmed"
                type="checkbox"
                data-testid="names-consent"
              />
              I have checked that these are the exact original filenames of the
              undelivered attachments I want to replace.
            </label>
            <div class="mt-3">
              <b-button
                type="is-primary"
                :disabled="blocked || !replacementReady"
                :loading="submitting"
                @click="submit('replace')"
              >
                Retry with uploaded replacements
              </b-button>
            </div>
          </fieldset>
          <hr />
          <h3 class="title is-6">Retry without undelivered attachments</h3>
          <p>
            This removes ALL undelivered additional attachments from the retry,
            including any not visible here. It retains delivered attachments and
            raw reads. It does not remove just one named file.
          </p>
          <label class="checkbox mt-3">
            <input
              v-model="removalConfirmed"
              type="checkbox"
              :disabled="blocked"
              data-testid="removal-consent"
            />
            I confirm that ALL undelivered additional attachments may be removed
            from this run's retry payload.
          </label>
          <div class="mt-3">
            <b-button
              type="is-danger"
              outlined
              :disabled="blocked || !removalConfirmed || uploadNames.length > 0"
              :loading="submitting"
              @click="submit('remove')"
            >
              Retry without undelivered attachments
            </b-button>
          </div>
          <p v-if="uploadNames.length" class="help">
            Clear selected replacements in the uploader before choosing removal.
          </p>
        </div>
      </div>
    </template>
    <p v-else-if="run.status === 'error'">
      File processing reported an error, but no confirmed failed ingestion job
      is available. Review the checksum results and contact a system
      administrator.
    </p>
    <p v-if="feedback" class="notification is-info is-light mt-3" role="status">
      {{ feedback }}
    </p>
    <p
      v-if="errorMessage"
      class="notification is-danger is-light mt-3"
      role="alert"
    >
      {{ errorMessage }}
    </p>
    <b-button
      v-if="needsRefresh"
      class="mt-2"
      :disabled="submitting"
      @click="refreshState"
    >
      Refresh run status before retrying
    </b-button>
  </section>
</template>

<script>
import Uploader from "~/components/uploads/Uploader.vue";
import { getApiErrorMessage, getApiErrorStatus } from "~/utils/apiError";
import {
  additionalFileCorrections,
  canRetryRunIngest,
  checksumsNeverStarted,
} from "~/utils/runIngest";

export default {
  components: { Uploader },
  props: {
    run: { type: Object, required: true },
    ingest: { type: Object, default: null },
    readOnly: { type: Boolean, default: true },
    libraryTypeExtensions: { type: Array, default: () => [] },
    refresh: { type: Function, required: true },
  },
  data() {
    return {
      editing: false,
      submitting: false,
      needsRefresh: false,
      queued: false,
      feedback: "",
      errorMessage: "",
      uploadNames: [],
      uploadsComplete: false,
      namesConfirmed: false,
      removalConfirmed: false,
    };
  },
  computed: {
    active() {
      return ["pending", "claimed"].includes(this.ingest?.status);
    },
    failed() {
      return this.ingest?.status === "failed";
    },
    consumed() {
      return this.ingest?.errorCode === "UPLOAD_ALREADY_CONSUMED";
    },
    visible() {
      return (
        this.active ||
        this.failed ||
        this.run.status === "error" ||
        !!this.feedback ||
        !!this.errorMessage
      );
    },
    neverStarted() {
      return checksumsNeverStarted(this.run);
    },
    title() {
      if (this.failed)
        return this.neverStarted
          ? "Ingestion failed before verification"
          : "Ingestion failed";
      if (this.active) {
        if (
          this.ingest.attempts > 1 ||
          (this.ingest.status === "pending" && this.ingest.attempts > 0) ||
          this.queued
        )
          return "Ingestion retry queued or running";
        return this.ingest.status === "claimed"
          ? "Ingestion running"
          : "Ingestion queued";
      }
      return this.feedback
        ? "Ingestion update"
        : "File processing needs attention";
    },
    allowed() {
      return canRetryRunIngest(
        this.$auth?.user || this.$auth?.$state?.user,
        this.run.group
      );
    },
    blocked() {
      return this.submitting || this.needsRefresh || this.queued;
    },
    replacementReady() {
      return (
        this.uploadsComplete &&
        this.uploadNames.length > 0 &&
        this.namesConfirmed
      );
    },
  },
  watch: {
    // A later failed job is a new decision, never an automatic resubmission.
    "ingest.status"(status, previous) {
      if (status === "failed" && previous !== "failed") this.queued = false;
    },
  },
  methods: {
    uploadsChanged(complete) {
      this.uploadsComplete = complete;
      this.uploadNames = (this.$refs.uploader?.getFiles() || []).map(
        (file) => file.name
      );
      this.namesConfirmed = false;
    },
    async refreshState() {
      if (this.submitting) return;
      this.submitting = true;
      try {
        this.needsRefresh = !(await this.refresh());
        if (!this.needsRefresh) this.errorMessage = "";
      } finally {
        this.submitting = false;
      }
    },
    async submit(mode) {
      if (this.blocked || !this.allowed || this.readOnly || !this.failed)
        return;
      let payload;
      if (mode === "existing") {
        if (this.consumed || this.editing) return;
        payload = {};
      } else if (mode === "remove") {
        if (!this.editing || !this.removalConfirmed || this.uploadNames.length)
          return;
        payload = { additionalFiles: [], replaceAdditionalFiles: true };
      } else if (mode === "replace") {
        if (
          !this.editing ||
          !this.replacementReady ||
          !this.$refs.uploader?.isUploadComplete()
        )
          return;
        payload = additionalFileCorrections(this.$refs.uploader.getFiles());
        if (!payload) {
          this.errorMessage =
            "Each replacement needs a completed fresh upload and a unique original filename.";
          return;
        }
      } else return;

      this.submitting = true;
      this.errorMessage = "";
      this.feedback = "";
      try {
        const response = await this.$axios.post(
          `/runs/${encodeURIComponent(this.run._id)}/reingest`,
          payload
        );
        this.queued = true;
        this.feedback =
          "Retry queued. Delivery and checksum verification are not yet confirmed.";
        this.$refs.uploader?.clear();
        this.editing = false;
        this.removalConfirmed = false;
        this.namesConfirmed = false;
        this.uploadNames = [];
        this.$emit("queued", response.data.ingest);
        this.needsRefresh = !(await this.refresh());
      } catch (error) {
        const status = getApiErrorStatus(error);
        const messages = {
          400: "The correction was rejected. Check the uploaded files and original filenames.",
          401: "Your session has expired. Sign in again before retrying.",
          403: "You do not have permission to retry ingestion for this group.",
          404: "The run or its ingestion job is unavailable. Ask a system administrator to check access and API support.",
          409: "The run, attachments or project storage changed. Review the refreshed state before retrying.",
        };
        this.errorMessage = !status
          ? "The retry result could not be confirmed because the connection failed. Refresh the run status before deciding whether to retry."
          : `${
              messages[status] ||
              "The retry could not be confirmed. Refresh the run status before trying again."
            } ${getApiErrorMessage(error, { fallback: "" })}`;
        // Even a lost response can follow a successful queue write. Do not
        // permit another POST until a fresh GET establishes the current state.
        this.needsRefresh = true;
        if (status === 409) this.needsRefresh = !(await this.refresh());
      } finally {
        this.submitting = false;
      }
    },
  },
};
</script>

<style scoped>
.error-detail {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
fieldset {
  border: 0;
  padding: 0;
  min-width: 0;
}
.checkbox {
  display: flex;
  align-items: baseline;
  gap: 0.6rem;
}
</style>
