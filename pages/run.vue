<template>
  <div class="section">
    <div class="container">
      <div v-if="run">
        <div class="title-wrapper">
          <div class="run-heading is-flex is-align-items-center">
            <h1 class="title mb-0">{{ run.name }}</h1>
            <b-tag
              v-if="md5Status.show"
              :type="md5Status.type"
              size="is-medium"
              class="ml-3"
            >
              <b-icon
                :icon="md5Status.icon"
                size="is-small"
                class="mr-1"
              ></b-icon>
              {{ md5Status.text }}
            </b-tag>
            <StorageBadge
              :storage="projectStorage"
              size="is-medium"
              class="ml-3"
            />
          </div>
          <div v-if="showAddAcession">
            <StorageDisabledAction
              v-if="isArchived"
              :storage="projectStorage"
              description-id="edit-accessions-reason"
              type="is-primary"
              :reason-override="accessionsDisabledReason"
              >Edit run accessions</StorageDisabledAction
            >
            <AddAccessionModal
              v-else
              type="run"
              :type-id="run._id"
              :initial-accessions="run.accessions"
            />
          </div>
        </div>

        <StorageReadOnlyNotice
          v-if="storageDescription.readOnly"
          :storage="projectStorage"
          class="mt-4"
        />
        <StorageRetentionExplanation class="mt-4" />

        <p class="subtitle mt-2">
          <b-icon
            icon="account-outline"
            size="is-small"
            class="has-text-grey"
          ></b-icon>
          {{ run.owner }}
          <br />
          <b-icon
            icon="account-multiple-outline"
            size="is-small"
            class="has-text-grey"
          ></b-icon>
          {{ run.group.name }}
          <br />
          <nuxt-link
            :to="{ name: 'sample', query: { id: run.sample._id } }"
            class="has-text-text"
          >
            <b-icon
              icon="flask-outline"
              size="is-small"
              class="has-text-grey"
            ></b-icon>
            {{ run.sample.name }}
          </nuxt-link>
          <br />
          <b-icon icon="home-lock" size="is-small" class="has-text-grey" />
          Run accession numbers:{{
            run.accessions.length ? ` ${run.accessions.join(", ")}` : ` unknown`
          }}
        </p>

        <RunIngestRecovery
          :run="run"
          :ingest="ingest"
          :read-only="storageDescription.readOnly"
          :library-type-extensions="libraryTypeExtensions"
          :refresh="fetchRunStatus"
          @queued="retryQueued"
        />
        <p
          v-if="pollingError"
          class="notification is-warning is-light"
          role="alert"
        >
          {{ pollingError }}
          <b-button size="is-small" @click="refreshPolling"
            >Refresh status</b-button
          >
        </p>

        <div class="buttons-wrapper">
          <StorageDisabledAction
            v-if="storageDescription.readOnly"
            :storage="projectStorage"
            description-id="clone-run-reason"
            icon-left="content-copy"
            >Clone data for new Run</StorageDisabledAction
          >
          <b-button
            v-else
            type="is-secondary"
            icon-left="content-copy"
            @click="cloneRun"
          >
            Clone data for new Run
          </b-button>
        </div>

        <div class="columns">
          <div class="column">
            <b-field label="Sequencing Provider">
              <p>{{ run.sequencingProvider }}</p>
            </b-field>
          </div>
          <div class="column">
            <b-field label="Sequencing Technology">
              <p>{{ run.sequencingTechnology }}</p>
            </b-field>
          </div>
        </div>

        <div class="columns">
          <div class="column">
            <b-field label="Library Source">
              <p>{{ run.librarySource }}</p>
            </b-field>
          </div>
          <div class="column">
            <b-field label="Library Selection">
              <p>{{ run.librarySelection }}</p>
            </b-field>
          </div>
        </div>

        <div class="columns">
          <div class="column">
            <b-field label="Library Type">
              <p>{{ run.libraryType }}</p>
            </b-field>
          </div>
          <div class="column">
            <b-field label="Library Strategy">
              <p>{{ run.libraryStrategy }}</p>
            </b-field>
          </div>
        </div>

        <div class="columns">
          <div class="column">
            <b-field label="Insert Size">
              <p class="bottomPadding">
                {{ insertSizeString }}
              </p>
            </b-field>
          </div>
        </div>

        <b-field :label="locationLabel">
          <div v-if="fileLocation && fileLocation.baseUri">
            <code class="location-text">{{ fileLocation.baseUri }}</code>
            <b-button
              size="is-small"
              icon-left="clipboard-text-outline"
              class="ml-2"
              @click="copyLocation(fileLocation.baseUri)"
            >
              Copy
            </b-button>
          </div>
          <p v-else class="has-text-danger">Storage location unavailable</p>
        </b-field>
        <b-field
          v-if="fileLocation && fileLocation.plannedS3Uri"
          label="Planned S3 location (not yet verified)"
        >
          <code class="location-text">{{ fileLocation.plannedS3Uri }}</code>
        </b-field>

        <div class="bottomPadding"></div>

        <b-field label="Additional Files">
          <AdditionalFileList
            :files="additionalFiles"
            :storage="projectStorage"
            :location="fileLocation"
            :archived="isArchived"
            :read-only="storageDescription.readOnly"
            :hide-copy="hpcCopyDeleted"
          />
        </b-field>

        <div class="bottomPadding"></div>

        <b-field label="Raw Files">
          <ReadList
            :reads="run.rawFiles"
            :storage="projectStorage"
            :location="fileLocation"
            :allowed-extensions="libraryTypeExtensions"
            :run-status="run.status"
            :verification-status="run.md5VerificationStatus"
            :ingest-failed="ingest && ingest.status === 'failed'"
            :archived="isArchived"
            :read-only="storageDescription.readOnly"
          />
        </b-field>
        <hr />
      </div>
    </div>
  </div>
</template>

<script>
import AdditionalFileList from "../components/AdditionalFileList.vue";
import ReadList from "../components/ReadList.vue";
import RunIngestRecovery from "~/components/runs/RunIngestRecovery.vue";
import { shouldPollRun, checksumsNeverStarted } from "~/utils/runIngest";
import AddAccessionModal from "../components/AddAccessionModal.vue";
import StorageBadge from "~/components/storage/StorageBadge.vue";
import StorageDisabledAction from "~/components/storage/StorageDisabledAction.vue";
import StorageRetentionExplanation from "~/components/storage/StorageRetentionExplanation.vue";
import StorageReadOnlyNotice from "~/components/storage/StorageReadOnlyNotice.vue";
import { isEnaAdmin } from "~/utils/adminUsers";
import { getApiErrorMessage, getApiErrorStatus } from "~/utils/apiError";
import {
  accessionsLockedMessage,
  describeStorage,
  isHpcCopyDeleted,
} from "~/utils/storageState";

function runAdditionalFiles(data) {
  const recorded = data.run.additionalFiles || [];
  const names = recorded.map((entry) => entry.file?.originalName);
  return Array.isArray(data.actualAdditionalFiles)
    ? data.actualAdditionalFiles.map((fileName) => ({
        fileName,
        verified: names.includes(fileName),
      }))
    : recorded
        .map((entry) => ({
          _id: entry._id,
          fileName: entry.file?.originalName,
          verified: true,
          archived: true,
        }))
        .filter((entry) => entry.fileName);
}

export default {
  key: (route) => route.fullPath,
  components: {
    AdditionalFileList,
    ReadList,
    RunIngestRecovery,
    AddAccessionModal,
    StorageBadge,
    StorageReadOnlyNotice,
    StorageRetentionExplanation,
    StorageDisabledAction,
  },
  middleware: ["auth"],
  async asyncData({ route, $axios, error }) {
    if (!route.query.id) {
      return error({ statusCode: 404, message: "Run ID not provided" });
    }
    try {
      const response = await $axios.get("/run", {
        params: { id: route.query.id },
      });
      const runData = response.data.run;

      const additionalFiles = runAdditionalFiles(response.data);

      return {
        run: runData,
        ingest: response.data.ingest || null,
        additionalFiles: additionalFiles,
        fileLocation: response.data.location || null,
      };
    } catch (err) {
      console.error("Failed to fetch run data:", err);
      // Was a flat 500 for every cause, so a 404 or an expired session read as
      // a server fault.
      return error({
        statusCode: getApiErrorStatus(err) || 500,
        message: getApiErrorMessage(err, {
          fallback: "Could not retrieve this run.",
        }),
      });
    }
  },
  data() {
    return {
      polling: null,
      pollingError: "",
      statusRequestVersion: 0,
      statusFetchInFlight: false,
      destroyed: false,
    };
  },
  computed: {
    projectStorage() {
      return (
        this.run?.projectStorage ||
        this.run?.sample?.projectStorage ||
        this.run?.sample?.project?.storage ||
        null
      );
    },
    storageDescription() {
      return describeStorage(this.projectStorage);
    },
    isArchived() {
      return this.storageDescription.authoritative === "s3";
    },
    hpcCopyDeleted() {
      return isHpcCopyDeleted(this.projectStorage);
    },
    accessionsDisabledReason() {
      return accessionsLockedMessage("run");
    },
    locationLabel() {
      return this.fileLocation?.authoritative === "s3"
        ? "S3 location"
        : "HPC file path";
    },
    libraryTypeExtensions() {
      // Get the allowed extensions for this run's library type
      if (!this.run?.libraryType) return [];
      const libraryTypes = this.$store.state.libraryTypes || [];
      const libraryType = libraryTypes.find(
        (lt) => lt.value === this.run.libraryType
      );
      return libraryType?.extensions || [];
    },
    runStatus() {
      if (!this.run || !this.run.status) {
        return { text: "Unknown", type: "is-light", icon: "help-circle" };
      }
      switch (this.run.status) {
        case "pending":
          return {
            text: "Processing",
            type: "is-info",
            icon: "sync",
          };
        case "complete":
          return {
            text: "Complete",
            type: "is-success",
            icon: "check-circle",
          };
        case "error":
          return {
            text: "Error",
            type: "is-danger",
            icon: "alert-circle",
          };
        default:
          return {
            text: this.run.status,
            type: "is-light",
            icon: "help-circle",
          };
      }
    },
    md5Status() {
      if (!this.run) return { show: false };
      if (this.ingest?.status === "failed" && checksumsNeverStarted(this.run)) {
        return {
          show: true,
          text: "File Ingest Failed — Checksums Not Run",
          type: "is-danger",
          icon: "alert-circle",
        };
      }
      if (!this.run.md5VerificationStatus) return { show: false };
      const result = this.run.md5VerificationResult;
      const hasMismatch =
        result?.mismatches > 0 ||
        (this.run.rawFiles || []).some((read) => read.md5Mismatch === true);
      if (hasMismatch) {
        return {
          show: true,
          text: "Checksum Mismatch",
          type: "is-danger",
          icon: "alert-circle",
        };
      }
      if (
        !this.ingest &&
        this.run.status === "error" &&
        checksumsNeverStarted(this.run)
      ) {
        return {
          show: true,
          text: "File Ingest Failed — Checksums Not Run",
          type: "is-danger",
          icon: "alert-circle",
        };
      }
      if (this.run.md5VerificationStatus === "failed") {
        return {
          show: true,
          text: "Checksum Verification Failed",
          type: "is-danger",
          icon: "alert-circle",
        };
      }
      if (result?.disabled || result?.skipped > 0 || result?.total === 0) {
        return {
          show: true,
          text: "Checksums Not Fully Verified",
          type: "is-warning",
          icon: "alert-circle-outline",
        };
      }
      if (this.storageDescription.readOnly) {
        if (this.run.md5VerificationStatus === "complete") {
          return {
            show: true,
            text: "Checksums verified before archive",
            type: "is-success",
            icon: "check-circle",
          };
        }
        if (this.run.md5VerificationStatus === "failed") {
          return {
            show: true,
            text: "Checksum verification failed before archive",
            type: "is-danger",
            icon: "alert-circle",
          };
        }
        return { show: false };
      }
      switch (this.run.md5VerificationStatus) {
        case "pending":
          return {
            show: true,
            text: "Checksum Verification Pending",
            type: "is-light",
            icon: "clock-outline",
          };
        case "in_progress":
          return {
            show: true,
            text: "Verifying Checksums...",
            type: "is-warning",
            icon: "clock-outline",
          };
        case "failed":
          return {
            show: true,
            text: "Checksum Verification Failed",
            type: "is-danger",
            icon: "alert-circle",
          };
        case "complete":
          return {
            show: true,
            text: "Checksums Verified",
            type: "is-success",
            icon: "check-circle",
          };
        default:
          return { show: false };
      }
    },
    insertSizeString() {
      const insertSize = this.run.insertSize;
      return insertSize == null ? "(not set)" : insertSize.toString();
    },
    showAddAcession() {
      return isEnaAdmin(this?.$auth?.$state?.user?.username);
    },
  },
  // These pages are addressed by ?id=, so moving from one record to another
  // (e.g. picking a different project in the nav search while on a project
  // page) is a query-only change. Without these, Nuxt keeps the old instance
  // and skips asyncData, so the URL changes but the page still shows the
  // previous record. Re-run asyncData and remount for a fresh state.
  watchQuery: ["id"],
  async created() {
    // Ensure library types are loaded for extension checking
    await this.$store.dispatch("refreshOptions");
  },
  mounted() {
    if (
      !this.storageDescription.readOnly &&
      this.run &&
      shouldPollRun(this.run, this.ingest)
    ) {
      this.startPolling();
    }
  },
  beforeDestroy() {
    this.destroyed = true;
    this.statusRequestVersion++;
    this.stopPolling();
  },
  methods: {
    copyLocation(value) {
      return this.$copyText(value).then(
        () =>
          this.$buefy.toast.open({
            message: "Storage location copied to clipboard!",
            type: "is-success",
            position: "is-bottom",
          }),
        () =>
          this.$buefy.toast.open({
            message: "Failed to copy storage location.",
            type: "is-danger",
            position: "is-bottom",
          })
      );
    },
    cloneRun() {
      if (this.storageDescription.readOnly) return;
      this.$router.push({
        path: "/runs/new",
        query: {
          clonedRunId: this.run._id,
          sample: this.run.sample._id,
        },
      });
    },
    retryQueued(ingest) {
      // Invalidate a GET started before the retry; it may still report failure.
      this.statusRequestVersion++;
      this.statusFetchInFlight = false;
      this.ingest = ingest || { status: "pending", attempts: 0 };
      this.run = { ...this.run, status: "pending", statusError: null };
      this.startPolling();
    },
    async refreshPolling() {
      if (await this.fetchRunStatus()) {
        if (
          !this.storageDescription.readOnly &&
          shouldPollRun(this.run, this.ingest)
        )
          this.startPolling();
      }
    },
    startPolling() {
      if (this.polling || this.destroyed) return;
      // Poll every 5 seconds
      this.polling = setInterval(() => {
        if (!this.statusFetchInFlight) this.fetchRunStatus();
      }, 5000);
    },
    stopPolling() {
      if (this.polling) {
        clearInterval(this.polling);
        this.polling = null;
      }
    },
    async fetchRunStatus() {
      const version = (this.statusRequestVersion =
        (this.statusRequestVersion || 0) + 1);
      this.statusFetchInFlight = true;
      try {
        const response = await this.$axios.get("/run", {
          params: { id: this.run._id },
        });
        if (this.destroyed || version !== this.statusRequestVersion)
          return false;
        this.pollingError = "";
        const updatedRun = response.data.run;
        this.fileLocation = response.data.location || this.fileLocation;

        const wasPending = ["pending", "processing"].includes(this.run.status);
        const wasMd5Pending =
          this.run.md5VerificationStatus === "pending" ||
          this.run.md5VerificationStatus === "in_progress";

        this.run = updatedRun;
        this.additionalFiles = runAdditionalFiles(response.data);
        this.ingest = response.data.ingest || null;

        const updatedStorage =
          updatedRun.projectStorage ||
          updatedRun.sample?.projectStorage ||
          updatedRun.sample?.project?.storage ||
          null;
        if (describeStorage(updatedStorage).readOnly) {
          this.stopPolling();
          return true;
        }

        const isNowComplete = ["complete", "error"].includes(updatedRun.status);
        const isMd5NowComplete =
          updatedRun.md5VerificationStatus === "complete" ||
          updatedRun.md5VerificationStatus === "failed";

        if (
          wasPending &&
          isNowComplete &&
          !["pending", "claimed"].includes(this.ingest?.status)
        ) {
          this.$buefy.toast.open({
            message: `Run file processing updated to: ${updatedRun.status}`,
            type: updatedRun.status === "complete" ? "is-success" : "is-danger",
          });
        }

        if (wasMd5Pending && isMd5NowComplete) {
          this.$buefy.toast.open({
            message: this.md5Status.text,
            type: this.md5Status.type,
          });
        }

        if (shouldPollRun(updatedRun, this.ingest)) {
          this.startPolling();
        } else {
          this.stopPolling();
        }
        return true;
      } catch (err) {
        if (this.destroyed || version !== this.statusRequestVersion)
          return false;
        console.error("Polling error:", err);
        this.pollingError =
          "Run status could not be refreshed. The last shown state may be out of date.";
        this.stopPolling();
        return false;
      } finally {
        if (version === this.statusRequestVersion)
          this.statusFetchInFlight = false;
      }
    },
  },
};
</script>

<style scoped>
.bottomPadding {
  margin-bottom: 2rem;
}
.title-wrapper {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.run-heading {
  flex-wrap: wrap;
  gap: 0.75rem;
  min-width: 0;
}
.run-heading .title {
  overflow-wrap: anywhere;
}
@media (max-width: 768px) {
  .title-wrapper {
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .run-heading {
    width: 100%;
  }
  .run-heading .title {
    flex-basis: 100%;
  }
  .run-heading .tag {
    margin-left: 0 !important;
    max-width: 100%;
    white-space: normal;
    height: auto;
    padding: 0.4em 0.75em;
  }
}
.buttons-wrapper {
  margin-bottom: 2rem;
}
.location-text {
  overflow-wrap: anywhere;
}
</style>
