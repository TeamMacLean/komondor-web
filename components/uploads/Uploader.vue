<template>
  <div>
    <div
      v-if="allowedFileTypes && allowedFileTypes.length > 0 && !confirmed"
      class="notification is-info mb-4"
      style="background-color: #3e8ed0; color: white"
    >
      <p class="has-text-weight-semibold mb-2" style="color: white">
        Allowed file extensions for upload:
      </p>
      <div class="tags">
        <span
          v-for="(ext, index) in allowedFileTypes"
          :key="index"
          class="tag is-light is-medium"
        >
          {{ ext }}
        </span>
      </div>
      <hr class="my-3" style="background-color: rgba(255, 255, 255, 0.3)" />
      <p class="has-text-weight-semibold mb-2" style="color: white">
        File count rules:
      </p>
      <p class="is-size-5" style="color: white">
        {{ fileCountRules }}
      </p>
      <p class="is-size-6 mt-2" style="color: white">
        <strong>Issues with the logic?</strong> Email
        <a
          href="mailto:george.deeks@tsl.ac.uk"
          style="color: white; text-decoration: underline"
          >george.deeks@tsl.ac.uk</a
        >
      </p>
    </div>

    <!-- Disabled message -->
    <div
      v-if="disabled && !confirmed"
      class="notification is-warning is-light mb-4"
    >
      <b-icon icon="alert" size="is-small"></b-icon>
      Please select a library type above before uploading files.
    </div>

    <!--
      Additional files gate. First-time users took the big drop zone for the
      place raw reads go, so it stays hidden until they say they know it isn't.
    -->
    <div
      v-if="additionalFiles && !confirmed"
      class="notification is-warning is-light mb-4"
    >
      <label class="checkbox">
        <input
          v-model="additionalFilesAcknowledged"
          type="checkbox"
          data-testid="additional-files-acknowledgement"
          :disabled="additionalFilesAcknowledged"
        />
        I understand this is <strong>not</strong> for raw sequencing files or
        their MD5 checksums. It is only for documentation, such as a README
        <code>.txt</code>, a sample sheet or a sequencing provider's report.
      </label>
      <p class="is-size-7 mt-2">{{ readsLocationHint }}</p>
    </div>

    <!-- Uppy Dashboard (hidden when confirmed, disabled or not yet acknowledged) -->
    <div v-show="showDashboard" :class="uppyId"></div>

    <div
      v-if="fileCountError && !confirmed"
      class="notification is-danger is-light mt-4"
    >
      <b-icon icon="alert-circle-outline" size="is-small"></b-icon>
      {{ fileCountError }}
    </div>

    <!-- Confirm/Restart buttons -->
    <div class="mt-4">
      <b-button
        v-if="!confirmed && canConfirm"
        type="is-success"
        icon-left="check"
        @click="confirmFiles"
      >
        Confirm Uploaded Files
      </b-button>
      <b-button
        v-if="confirmed"
        type="is-warning"
        icon-left="refresh"
        @click="restartUpload"
      >
        Start Over
      </b-button>
    </div>

    <!-- Confirmed message -->
    <div v-if="confirmed" class="notification is-success is-light mt-4">
      <div class="is-flex is-align-items-center">
        <b-icon icon="check-circle" size="is-medium" class="mr-3"></b-icon>
        <div>
          <p class="has-text-weight-semibold">
            {{ confirmedFileCount }} file(s) confirmed for processing
          </p>
          <p class="mt-1 has-text-grey">
            Proceed to the "Process Files" section below to enter MD5 checksums.
            Click "Restart File Upload" to start over with different files.
          </p>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import Uppy from "@uppy/core";
import Dashboard from "@uppy/dashboard";
import Tus from "@uppy/tus";
import ThumbnailGenerator from "@uppy/thumbnail-generator";
import { v4 as uuidv4 } from "uuid";
import { CHECKSUM_EXTENSIONS } from "~/utils/constants";
import {
  readExtensionsFrom,
  checkAdditionalFile,
} from "~/utils/additionalFiles";
import {
  TUS_RETRY_DELAYS,
  shouldRetryTusError,
  isQuotaFullError,
} from "~/utils/tusRetry";

/**
 * Uppy lifecycle tracing.
 *
 * Uploads are the flow that goes wrong most often and these traces are worth
 * keeping, but they are diagnostics rather than something a user should see in
 * a production console. Genuine failures still go through console.error.
 */
const traceUpload = (...args) => {
  if (process.env.NODE_ENV === "development") {
    console.log(...args);
  }
};

import "@uppy/core/dist/style.css";
import "@uppy/dashboard/dist/style.css";

export default {
  props: {
    onUploadStatusChange: {
      type: Function,
      default: null,
    },
    allowedExtensions: {
      type: Array,
      default: null,
    },
    paired: {
      type: Boolean,
      default: false,
    },
    indexed: {
      type: Boolean,
      default: false,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
    /**
     * Marks this as an "Additional files" uploader: the drop zone is hidden
     * behind an acknowledgement that it is not for reads, and is shorter.
     */
    additionalFiles: {
      type: Boolean,
      default: false,
    },
    /**
     * The run's selected library type's read extensions. An additional file
     * of a generic type that library type also accepts as reads (.zip, .gz,
     * ...) is allowed, but only after the user confirms it is not reads.
     */
    libraryTypeExtensions: {
      type: Array,
      default: null,
    },
    /** Where the reads go instead, shown under the acknowledgement. */
    readsLocationHint: {
      type: String,
      default:
        "Raw reads and their MD5 checksums are uploaded with each run, in Step 1 of the run form.",
    },
  },
  data() {
    return {
      API_URL: process.env.API_URL,
      uppyInstance: null,
      uppyId: `uppy-${uuidv4()}`,
      fileCountError: null,
      confirmed: false,
      confirmedFiles: [],
      additionalFilesAcknowledged: false,
      // Files the user confirmed are documentation, waiting to be re-added.
      confirmedGenericFiles: [],
    };
  },
  computed: {
    showDashboard() {
      if (this.confirmed || this.disabled) return false;
      return !this.additionalFiles || this.additionalFilesAcknowledged;
    },
    readExtensions() {
      return readExtensionsFrom(this.storeLibraryTypes());
    },
    allowedFileTypes() {
      // Only allow the specified extensions (no .md5 files)
      if (this.allowedExtensions && this.allowedExtensions.length > 0) {
        return [...this.allowedExtensions];
      }
      return null;
    },
    fileCountRules() {
      if (!this.allowedExtensions) return "";

      if (this.indexed && this.paired) {
        return "Indexed paired library: Minimum 3 files required.";
      } else if (this.indexed) {
        return "Indexed library: Minimum 2 files required.";
      } else if (this.paired) {
        return "Paired library: Minimum 2 files required.";
      } else {
        return "Minimum 1 file required.";
      }
    },
    canConfirm() {
      if (!this.uppyInstance) return false;
      const files = this.uppyInstance.getFiles();
      if (files.length === 0) return false;
      // All files must be uploaded
      const allUploaded = files.every(
        (f) => f.progress && f.progress.uploadComplete
      );
      if (!allUploaded) return false;
      // File count validation must pass
      return !this.fileCountError;
    },
    confirmedFileCount() {
      return this.confirmedFiles.length;
    },
  },
  mounted() {
    this.initUppy();
    // The new sample and project forms never load library types, and the
    // read check below needs them. Load them here rather than trust the page.
    if (
      !this.allowedExtensions &&
      this.storeLibraryTypes().length === 0 &&
      this.$store &&
      typeof this.$store.dispatch === "function"
    ) {
      this.$store.dispatch("refreshLibraryTypes");
    }
  },
  beforeDestroy() {
    // Recovery panels can unmount immediately after a successful retry.
    // Release Uppy listeners and in-flight work with the panel.
    this.uppyInstance?.close();
  },
  methods: {
    /**
     * Asks before adding a generic file (.zip, .gz, ...) the run's library
     * type also accepts as reads. onBeforeFileAdded cannot wait for an
     * answer, so the file is refused, and re-added if the user confirms.
     */
    confirmGenericFile(file, extension) {
      this.$buefy.dialog.confirm({
        title: "Is this documentation?",
        message: `This run's library type accepts <b>${extension}</b> files as raw reads. Additional files are only for documentation, such as a provider's report. ${this.escapeHtml(
          this.readsLocationHint
        )}<br><br>Add "<b>${this.escapeHtml(
          file.name
        )}</b>" as an additional file anyway?`,
        confirmText: "Yes, it's documentation",
        cancelText: "Cancel",
        type: "is-warning",
        hasIcon: false,
        onConfirm: () => {
          this.confirmedGenericFiles.push(file.data);
          try {
            this.uppyInstance.addFile({
              name: file.name,
              type: file.type,
              data: file.data,
              source: file.source,
              meta: file.meta,
            });
          } catch (err) {
            // Uppy shows its own message, e.g. for a duplicate file.
            this.consumeConfirmedFile(file);
          }
        },
      });
    },
    /** True, once, for a file the user just confirmed. */
    consumeConfirmedFile(file) {
      const index = this.confirmedGenericFiles.indexOf(file.data);
      if (index === -1) return false;
      this.confirmedGenericFiles.splice(index, 1);
      return true;
    },
    escapeHtml(text) {
      return String(text).replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          }[c])
      );
    },
    storeLibraryTypes() {
      const store =
        this.$store || (this.$nuxt && this.$nuxt.context.store) || null;
      const types = store && store.state && store.state.libraryTypes;
      return Array.isArray(types) ? types : [];
    },
    initUppy() {
      this.uppyInstance = new Uppy({
        debug: true,
        autoProceed: true,
        allowMultipleUploads: true,
        id: `uppy-${this.uppyId}`,
        onBeforeFileAdded: (currentFile) => {
          // Get the current allowed extensions from the prop (reactive)
          const currentAllowedExtensions = this.allowedExtensions;
          const currentFileName = currentFile.name;
          var errorMsg = "";

          // If this is the raw files uploader (has allowedExtensions), enforce file type restrictions
          if (
            currentAllowedExtensions &&
            Array.isArray(currentAllowedExtensions) &&
            currentAllowedExtensions.length > 0
          ) {
            const extensionStartIndex = currentFileName.indexOf(".");

            if (extensionStartIndex === -1) {
              errorMsg = `Upload cancelled - "${currentFileName}" has no file extension. Allowed extensions are: ${currentAllowedExtensions.join(
                ", "
              )}`;
            } else {
              const extension = currentFileName.substring(extensionStartIndex);

              const isAllowed = currentAllowedExtensions.some((allowedExt) => {
                return (
                  extension === allowedExt || extension.endsWith(allowedExt)
                );
              });

              if (!isAllowed) {
                errorMsg = `Upload cancelled - "${currentFileName}" has extension "${extension}" which is not allowed. Allowed extensions are: ${currentAllowedExtensions.join(
                  ", "
                )}`;
              }
            }
          }
          // Additional files uploader (no allowedExtensions): refuse raw
          // reads and checksum files. Everything else (.txt, .pdf, ...) is fine.
          else if (!currentAllowedExtensions) {
            const verdict = checkAdditionalFile(currentFileName, {
              readExtensions: this.readExtensions,
              checksumExtensions: CHECKSUM_EXTENSIONS,
              libraryTypeExtensions: this.libraryTypeExtensions,
            });

            if (verdict && verdict.action === "reject") {
              const what =
                verdict.kind === "checksum"
                  ? "a checksum file"
                  : "a raw read file";
              errorMsg = `Upload cancelled - "${currentFileName}" is ${what} (${verdict.extension}), which can't go in Additional files. ${this.readsLocationHint}`;
            } else if (
              verdict &&
              verdict.action === "confirm" &&
              !this.consumeConfirmedFile(currentFile)
            ) {
              this.confirmGenericFile(currentFile, verdict.extension);
              return false;
            }
          }

          if (errorMsg) {
            this.$buefy.dialog.alert({
              title: "Error",
              message: errorMsg,
              type: "is-danger",
              hasIcon: false,
            });
            return false;
          }

          return true;
        },
        restrictions: {
          maxFileSize: 30000 * 1000000, //30g
          maxNumberOfFiles: 20,
          minNumberOfFiles: 0,
          // Note: allowedFileTypes is set dynamically via watcher to ensure
          // it stays in sync with the allowedExtensions prop
        },
      })
        .use(ThumbnailGenerator, {
          thumbnailWidth: 200,
        })
        .use(Dashboard, {
          proudlyDisplayPoweredByUppy: false,
          id: `dash-${this.uppyId}`,
          inline: true,
          target: `.${this.uppyId}`,
          replaceTargetContent: true,
          showProgressDetails: true,
          browserBackButtonClose: true,
          showLinkToFileUploadResult: false,
          // Additional files are optional and few: 40% shorter than the reads
          // drop zone, so it does not read as the main upload area.
          height: this.additionalFiles ? 240 : 400,
          width: 400,
          hideAfterFinish: true,
        })
        .use(Tus, {
          endpoint: this.API_URL + "/uploads",
          resume: true,
          // Completed upload URLs are single-use claims, not reusable blobs.
          removeFingerprintOnSuccess: true,
          // Per uploader. The API allows each user 10 uploads in flight, and
          // the run form has two uploaders, so 10 each let one page exceed it.
          // Three parallel streams already fill a link; more only queue
          // behind the browser's per-host connection limit.
          limit: 3,
          retryDelays: TUS_RETRY_DELAYS,
          onShouldRetry: shouldRetryTusError,
          // The API requires authentication on every tus request (POST, HEAD,
          // PATCH, DELETE), so without this the upload endpoint returns 401.
          //
          // onBeforeRequest, not a static `headers` object: it runs per
          // request, so it re-reads the current stored token each time rather
          // than capturing one when Uppy was constructed. (@nuxtjs/auth's local
          // scheme has no silent refresh, so a token expiring mid-upload still
          // 401s — this just avoids pinning a stale one.) $auth.getToken
          // returns the value with its "Bearer " prefix already applied.
          //
          // A `headers` object here previously sent
          // "Access-Control-Allow-Origin: *" as a *request* header, which is
          // meaningless — it is a response header the server sets. Authorization
          // does force a CORS preflight, which the API's cors() answers.
          onBeforeRequest: (req) => {
            const token = this.$auth && this.$auth.getToken("local");
            if (token) {
              req.setHeader("Authorization", token);
            }
          },
        });

      // Handle restriction-failed events - we handle restrictions in onBeforeFileAdded
      this.uppyInstance.on("restriction-failed", (_file, _error) => {
        // Restrictions are handled in onBeforeFileAdded with custom error messages
      });

      this.uppyInstance.on("file-added", (file) => {
        traceUpload("file-added event for:", file.name);
        this.notifyUploadStatusChange();
        this.$nextTick(() => {
          if (this.allowedExtensions && this.allowedExtensions.length > 0) {
            this.validateFileCount();
          }
        });
      });

      this.uppyInstance.on("file-removed", (file, reason) => {
        traceUpload("file-removed event for:", file.name, "reason:", reason);
        this.notifyUploadStatusChange();
        this.$nextTick(() => {
          if (this.allowedExtensions && this.allowedExtensions.length > 0) {
            this.validateFileCount();
          }
        });
      });

      this.uppyInstance.on("upload", (data) => {
        const { id, fileIDs } = data;
        traceUpload(`Starting upload ${id} for files ${fileIDs}`);
      });

      this.uppyInstance.on("progress", (progress) => {
        traceUpload("progress update:", progress);
      });

      this.uppyInstance.on("upload-progress", (file, progress) => {
        const { bytesUploaded, bytesTotal } = progress;
        traceUpload(
          "upload-progress event:" +
            `${Math.round(
              (bytesUploaded / bytesTotal) * 100
            )}% uploaded (${bytesUploaded}/${bytesTotal} bytes)`
        );
      });

      this.uppyInstance.on("upload-success", (file, response) => {
        traceUpload(
          "upload-success for:",
          file && file.name,
          "response URL:",
          response && response.uploadURL
        );
        this.notifyUploadStatusChange();
        // Force re-check of canConfirm
        this.$forceUpdate();
      });

      this.uppyInstance.on("complete", (result) => {
        traceUpload("completed event, success and fails:");
        traceUpload(
          "successful files:",
          result.successful.map((f) => `${f.name}`)
        );
        traceUpload("failed files:", result.failed);
        this.notifyUploadStatusChange();
        // Force re-check of canConfirm
        this.$forceUpdate();
      });

      this.uppyInstance.on("error", (error) => {
        console.error(error.stack);
      });

      this.uppyInstance.on("upload-error", (file, error, response) => {
        traceUpload("upload error event! with file:", file);
        traceUpload("error message for this:", error);
        response && traceUpload("response obj", response);
        if (isQuotaFullError(error)) {
          this.$buefy.dialog.alert({
            title: "Too many uploads in progress",
            message:
              "You already have the maximum number of uploads running, and none finished in the last few minutes. Let your other uploads finish (check for other open tabs), then retry this file.",
            type: "is-warning",
            hasIcon: false,
          });
        }
        this.notifyUploadStatusChange();
      });

      this.uppyInstance.on("upload-retry", (fileID) => {
        traceUpload("upload retried event:", fileID);
        this.notifyUploadStatusChange();
      });

      this.notifyUploadStatusChange();
    },
    notifyUploadStatusChange() {
      const isComplete = this.isUploadComplete();
      this.$emit("upload-status-change", isComplete);
      if (this.onUploadStatusChange) {
        this.onUploadStatusChange(isComplete);
      }
    },
    validateFileCount() {
      const files = this.uppyInstance.getFiles();
      const count = files.length;

      // Determine minimum file count based on library type
      let minFiles = 1;
      let libraryTypeDesc = "";

      if (this.indexed && this.paired) {
        minFiles = 3;
        libraryTypeDesc = "Indexed paired library";
      } else if (this.indexed) {
        minFiles = 2;
        libraryTypeDesc = "Indexed library";
      } else if (this.paired) {
        minFiles = 2;
        libraryTypeDesc = "Paired library";
      }

      if (count < minFiles) {
        this.fileCountError = libraryTypeDesc
          ? `${libraryTypeDesc} requires at least ${minFiles} files. Currently have ${count}.`
          : `At least ${minFiles} file required. Currently have ${count}.`;
        return false;
      }

      this.fileCountError = null;
      return true;
    },
    confirmFiles() {
      if (!this.canConfirm) return;

      const files = this.uppyInstance.getFiles().map((f) => ({
        name: f.name,
        data: f.data,
        source: "local",
        uploadName: f.uploadURL ? f.uploadURL.split("/").pop() : null,
        uploadURL: f.uploadURL,
      }));

      this.confirmedFiles = files;
      this.confirmed = true;
      this.$emit("confirm", files);
    },
    restartUpload() {
      this.confirmed = false;
      this.confirmedFiles = [];
      this.clear();
      this.$emit("restart");
    },
    getFiles() {
      if (this.confirmed) {
        return this.confirmedFiles;
      }
      return this.uppyInstance.getFiles().map((f) => {
        if (f.uploadURL) {
          f.uploadName = f.uploadURL.split("/").pop();
        }
        return f;
      });
    },
    clear() {
      this.fileCountError = null;
      this.confirmed = false;
      this.confirmedFiles = [];
      this.confirmedGenericFiles = [];
      if (this.uppyInstance) {
        this.uppyInstance.cancelAll();
        this.uppyInstance.getFiles().forEach((file) => {
          this.uppyInstance.removeFile(file.id);
        });
      }
    },
    /**
     * Whether every added file has finished uploading.
     *
     * pages/projects/new.vue and pages/samples/new.vue both gate submission on
     * this, guarded with `typeof ... === "function"` and falling back to `true`.
     * The method did not exist, so that fallback always won and the "All file
     * uploads must be complete or cancelled" requirement was never enforced —
     * a form could be submitted with a large additional file still in flight,
     * sending the API an entry with no uploadName.
     *
     * Unlike `canConfirm`, no files at all counts as complete: additional files
     * are optional on both of those pages.
     */
    isUploadComplete() {
      if (!this.uppyInstance) {
        return true;
      }
      return this.uppyInstance
        .getFiles()
        .every((f) => f.progress && f.progress.uploadComplete);
    },
    // Public method to check if files are confirmed
    isConfirmed() {
      return this.confirmed;
    },
  },
};
</script>
