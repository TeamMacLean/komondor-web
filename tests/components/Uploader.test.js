import { mount, createLocalVue } from "@vue/test-utils";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Vuex from "vuex";

const localVue = createLocalVue();
localVue.use(Vuex);

// Store the onBeforeFileAdded callback so we can test it
let capturedOnBeforeFileAdded = null;
let _capturedRestrictions = null;
let mockUppyInstance = null;

// Mock Uppy and its plugins
const mockSetOptions = vi.fn((options) => {
  if (options.restrictions) {
    _capturedRestrictions = options.restrictions;
    // Update the mock instance's opts to reflect the change
    if (mockUppyInstance) {
      mockUppyInstance.opts.restrictions = {
        ...mockUppyInstance.opts.restrictions,
        ...options.restrictions,
      };
    }
  }
});
const mockGetFiles = vi.fn().mockReturnValue([]);
const mockCancelAll = vi.fn();
const mockClose = vi.fn();
const mockRemoveFile = vi.fn();
const mockAddFile = vi.fn();
const mockOn = vi.fn();
const mockUse = vi.fn().mockReturnThis();

const createMockUppyInstance = () => {
  mockUppyInstance = {
    setOptions: mockSetOptions,
    getFiles: mockGetFiles,
    cancelAll: mockCancelAll,
    close: mockClose,
    removeFile: mockRemoveFile,
    addFile: mockAddFile,
    on: mockOn,
    use: mockUse,
    opts: {
      restrictions: {
        maxFileSize: 30000000000,
        maxNumberOfFiles: 20,
        minNumberOfFiles: 0,
        allowedFileTypes: undefined,
      },
    },
  };
  return mockUppyInstance;
};

vi.mock("@uppy/core", () => ({
  default: vi.fn().mockImplementation((options) => {
    // Capture the onBeforeFileAdded callback for testing
    capturedOnBeforeFileAdded = options.onBeforeFileAdded;
    _capturedRestrictions = options.restrictions;
    return createMockUppyInstance();
  }),
}));

vi.mock("@uppy/dashboard", () => ({
  default: vi.fn(),
}));

vi.mock("@uppy/tus", () => ({
  default: vi.fn(),
}));

vi.mock("@uppy/thumbnail-generator", () => ({
  default: vi.fn(),
}));

vi.mock("uuid", () => ({
  v4: vi.fn().mockReturnValue("test-uuid"),
}));

// Import component after mocks
import Uploader from "../../components/uploads/Uploader.vue";

describe("Uploader.vue", () => {
  let wrapper;
  let store;
  let mockBuefy;

  const refreshLibraryTypes = vi.fn();

  const createStore = (libraryTypes) => {
    return new Vuex.Store({
      actions: { refreshLibraryTypes },
      state: {
        libraryTypes: libraryTypes || [
          {
            _id: "1",
            value: "Paired-end",
            paired: true,
            indexed: false,
            extensions: [".fq.gz", ".fastq.gz"],
          },
          {
            _id: "2",
            value: "CRAM",
            paired: false,
            indexed: true,
            extensions: [".cram", ".crai", ".fa", ".fasta", ".fai"],
          },
          {
            _id: "3",
            value: "BAM",
            paired: false,
            indexed: true,
            extensions: [".bam", ".bai"],
          },
        ],
      },
    });
  };

  const createWrapper = (propsData = {}, { libraryTypes } = {}) => {
    store = createStore(libraryTypes);

    mockBuefy = {
      dialog: {
        alert: vi.fn(),
        confirm: vi.fn(),
      },
    };

    return mount(Uploader, {
      localVue,
      store,
      propsData: {
        allowedExtensions: null,
        paired: false,
        indexed: false,
        ...propsData,
      },
      mocks: {
        $buefy: mockBuefy,
        $auth: {
          getToken: vi.fn().mockReturnValue("Bearer test-jwt"),
        },
        $nuxt: {
          context: {
            store: {
              state: {
                libraryTypes: [
                  { extensions: [".fq.gz", ".fastq.gz"] },
                  { extensions: [".cram", ".crai", ".fa", ".fasta", ".fai"] },
                  { extensions: [".bam", ".bai"] },
                ],
              },
            },
          },
        },
      },
      stubs: {
        "b-icon": { template: "<span></span>", props: ["icon", "size"] },
        "b-button": {
          template:
            '<button @click="$emit(\'click\')" :disabled="disabled"><slot /></button>',
          props: ["type", "disabled", "iconLeft"],
        },
      },
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetFiles.mockReturnValue([]);
    mockSetOptions.mockClear();
    capturedOnBeforeFileAdded = null;
    _capturedRestrictions = null;
    mockUppyInstance = null;
  });

  afterEach(() => {
    if (wrapper) {
      wrapper.destroy();
    }
  });

  it("closes the uploader when its recovery panel is removed", () => {
    wrapper = createWrapper();
    wrapper.destroy();
    wrapper = null;
    expect(mockClose).toHaveBeenCalledOnce();
  });

  it("clears completed references before a consecutive submission", async () => {
    wrapper = createWrapper();
    await wrapper.setData({
      confirmed: true,
      confirmedFiles: [{ uploadName: "consumed" }],
      confirmedGenericFiles: [{ uploadName: "consumed" }],
    });
    wrapper.vm.clear();
    expect(wrapper.vm.confirmed).toBe(false);
    expect(wrapper.vm.confirmedFiles).toEqual([]);
    expect(wrapper.vm.confirmedGenericFiles).toEqual([]);
    expect(mockCancelAll).toHaveBeenCalled();
    expect(
      mockUse.mock.calls.some(
        ([, options]) => options?.removeFingerprintOnSuccess === true
      )
    ).toBe(true);
  });

  describe("File Extension Validation - onBeforeFileAdded", () => {
    describe("CRAM library type", () => {
      const cramExtensions = [".cram", ".crai", ".fa", ".fasta", ".fai"];

      it("should REJECT a .fastq.gz file when CRAM extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        // Simulate adding a fastq.gz file
        const mockFile = { name: "sample.fastq.gz" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(false);
        expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
          expect.objectContaining({
            title: "Error",
            message: expect.stringContaining(".fastq.gz"),
            type: "is-danger",
          })
        );
        // Error message should mention the CRAM allowed extensions
        expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining(".cram"),
          })
        );
      });

      it("should REJECT a .fq.gz file when CRAM extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        const mockFile = { name: "sample.fq.gz" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(false);
        expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining(".fq.gz"),
          })
        );
      });

      it("should ACCEPT a .cram file when CRAM extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        const mockFile = { name: "sample.cram" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      });

      it("should ACCEPT a .crai file when CRAM extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        const mockFile = { name: "sample.cram.crai" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      });

      it("should ACCEPT a .fa file when CRAM extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        const mockFile = { name: "reference.fa" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      });

      it("should ACCEPT a .fasta file when CRAM extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        const mockFile = { name: "reference.fasta" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      });

      it("should ACCEPT a .fai file when CRAM extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        const mockFile = { name: "reference.fa.fai" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      });
    });

    describe("Paired-end FASTQ library type", () => {
      const fastqExtensions = [".fq.gz", ".fastq.gz"];

      it("should ACCEPT a .fastq.gz file when FASTQ extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: fastqExtensions,
        });

        const mockFile = { name: "sample_R1.fastq.gz" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      });

      it("should ACCEPT a .fq.gz file when FASTQ extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: fastqExtensions,
        });

        const mockFile = { name: "sample_R1.fq.gz" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      });

      it("should REJECT a .cram file when only FASTQ extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: fastqExtensions,
        });

        const mockFile = { name: "sample.cram" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(false);
        expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining(".cram"),
          })
        );
        // Error should mention the allowed FASTQ extensions
        expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining(".fq.gz"),
          })
        );
      });

      it("should REJECT a .bam file when only FASTQ extensions are allowed", () => {
        wrapper = createWrapper({
          allowedExtensions: fastqExtensions,
        });

        const mockFile = { name: "sample.bam" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(false);
        expect(mockBuefy.dialog.alert).toHaveBeenCalled();
      });
    });

    describe("Files with no extension", () => {
      it("should REJECT a file with no extension when extensions are specified", () => {
        wrapper = createWrapper({
          allowedExtensions: [".cram", ".crai"],
        });

        const mockFile = { name: "noextension" };
        const result = capturedOnBeforeFileAdded(mockFile);

        expect(result).toBe(false);
        expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining("no file extension"),
          })
        );
      });
    });

    describe("Error message content", () => {
      it("should include the rejected filename in error message", () => {
        wrapper = createWrapper({
          allowedExtensions: [".cram"],
        });

        const mockFile = { name: "my_sample_file.fastq.gz" };
        capturedOnBeforeFileAdded(mockFile);

        expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining("my_sample_file.fastq.gz"),
          })
        );
      });

      it("should list all allowed extensions in error message", () => {
        const cramExtensions = [".cram", ".crai", ".fa", ".fasta", ".fai"];
        wrapper = createWrapper({
          allowedExtensions: cramExtensions,
        });

        const mockFile = { name: "sample.bam" };
        capturedOnBeforeFileAdded(mockFile);

        const alertCall = mockBuefy.dialog.alert.mock.calls[0][0];
        expect(alertCall.message).toContain(".cram");
        expect(alertCall.message).toContain(".crai");
        expect(alertCall.message).toContain(".fa");
        expect(alertCall.message).toContain(".fasta");
        expect(alertCall.message).toContain(".fai");
      });
    });
  });

  describe("Dynamic allowedExtensions prop handling", () => {
    it("should use current allowedExtensions value when validating files", async () => {
      // Start with no extensions
      wrapper = createWrapper({ allowedExtensions: null });

      // Change to CRAM extensions
      await wrapper.setProps({
        allowedExtensions: [".cram", ".crai", ".fa", ".fasta", ".fai"],
      });

      // Now try to add a fastq file - it should be rejected with CRAM extensions in error
      const mockFile = { name: "sample.fastq.gz" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining(".cram"),
        })
      );
    });

    it("should accept files when extensions change to match", async () => {
      // Start with FASTQ extensions
      wrapper = createWrapper({
        allowedExtensions: [".fq.gz", ".fastq.gz"],
      });

      // CRAM file should be rejected
      const cramFile = { name: "sample.cram" };
      let result = capturedOnBeforeFileAdded(cramFile);
      expect(result).toBe(false);

      mockBuefy.dialog.alert.mockClear();

      // Change to CRAM extensions
      await wrapper.setProps({
        allowedExtensions: [".cram", ".crai", ".fa", ".fasta", ".fai"],
      });

      // Now CRAM file should be accepted
      result = capturedOnBeforeFileAdded(cramFile);
      expect(result).toBe(true);
      expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
    });
  });

  describe("Computed Properties", () => {
    describe("allowedFileTypes", () => {
      it("should return null when no allowedExtensions prop", () => {
        wrapper = createWrapper({ allowedExtensions: null });
        expect(wrapper.vm.allowedFileTypes).toBeNull();
      });

      it("should return extensions array when allowedExtensions provided", () => {
        wrapper = createWrapper({
          allowedExtensions: [".cram", ".crai", ".fa", ".fasta", ".fai"],
        });
        expect(wrapper.vm.allowedFileTypes).toEqual([
          ".cram",
          ".crai",
          ".fa",
          ".fasta",
          ".fai",
        ]);
      });

      it("should return null for empty array", () => {
        wrapper = createWrapper({ allowedExtensions: [] });
        expect(wrapper.vm.allowedFileTypes).toBeNull();
      });
    });

    describe("fileCountRules", () => {
      it("should return indexed paired rules (minimum 3)", () => {
        wrapper = createWrapper({
          allowedExtensions: [".cram"],
          indexed: true,
          paired: true,
        });
        expect(wrapper.vm.fileCountRules).toContain("Indexed paired library");
        expect(wrapper.vm.fileCountRules).toContain("Minimum 3 files");
      });

      it("should return indexed rules (minimum 2)", () => {
        wrapper = createWrapper({
          allowedExtensions: [".bam"],
          indexed: true,
          paired: false,
        });
        expect(wrapper.vm.fileCountRules).toContain("Indexed library");
        expect(wrapper.vm.fileCountRules).toContain("Minimum 2 files");
      });

      it("should return paired rules (minimum 2)", () => {
        wrapper = createWrapper({
          allowedExtensions: [".fq.gz"],
          paired: true,
          indexed: false,
        });
        expect(wrapper.vm.fileCountRules).toContain("Paired library");
        expect(wrapper.vm.fileCountRules).toContain("Minimum 2 files");
      });

      it("should return default rules (minimum 1)", () => {
        wrapper = createWrapper({
          allowedExtensions: [".cram"],
          paired: false,
          indexed: false,
        });
        expect(wrapper.vm.fileCountRules).toContain("Minimum 1 file");
      });
    });
  });

  describe("Display of Allowed Extensions", () => {
    it("should display CRAM extensions when CRAM library is selected", () => {
      wrapper = createWrapper({
        allowedExtensions: [".cram", ".crai", ".fa", ".fasta", ".fai"],
      });

      const html = wrapper.html();
      expect(html).toContain(".cram");
      expect(html).toContain(".crai");
      expect(html).toContain(".fa");
      expect(html).toContain(".fasta");
      expect(html).toContain(".fai");
    });

    it("should display FASTQ extensions when FASTQ library is selected", () => {
      wrapper = createWrapper({
        allowedExtensions: [".fq.gz", ".fastq.gz"],
      });

      const html = wrapper.html();
      expect(html).toContain(".fq.gz");
      expect(html).toContain(".fastq.gz");
    });

    it("should not display extensions notice when none provided", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const notification = wrapper.find(".notification.is-info");
      expect(notification.exists()).toBe(false);
    });
  });

  describe("Additional Files Uploader (no allowedExtensions)", () => {
    // When allowedExtensions is null, this is the additional files uploader
    // It should block read files but allow checksums and other file types

    it("should REJECT .fastq.gz files (read files)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "sample.fastq.gz" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining("read file"),
        })
      );
    });

    it("should REJECT .fq.gz files (read files)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "sample.fq.gz" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalled();
    });

    it("should REJECT .cram files (read files)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "sample.cram" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalled();
    });

    it("should REJECT .bam files (read files)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "sample.bam" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalled();
    });

    it("should REJECT .md5 files (checksum files)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "sample.fastq.gz.md5" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining("checksum file"),
        })
      );
    });

    it("should REJECT .sha256 files (checksum files)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "checksums.sha256" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining("checksum file"),
        })
      );
    });

    it("should REJECT .sha1 files (checksum files)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "checksums.sha1" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining("checksum file"),
        })
      );
    });

    it("should ACCEPT .txt files (other file types)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "readme.txt" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(true);
      expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
    });

    it("should ACCEPT .pdf files (other file types)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "documentation.pdf" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(true);
      expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
    });

    it("should ACCEPT .xlsx files (other file types)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "metadata.xlsx" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(true);
      expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
    });

    it("should ACCEPT .docx files (other file types)", () => {
      wrapper = createWrapper({ allowedExtensions: null });

      const mockFile = { name: "report.docx" };
      const result = capturedOnBeforeFileAdded(mockFile);

      expect(result).toBe(true);
      expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
    });
  });

  describe("Additional files guard without library types loaded", () => {
    // The new sample form never loads library types. The guard used to need
    // them, so it let everything through there: a user put
    // A_L0_1_EKRN260046177-1A_23M3G3LT4_L3_2.fq.gz in a sample's additional
    // files. These mount with an empty store, as that page does.
    const emptyStore = { libraryTypes: [] };
    const mountEmpty = () => {
      const w = createWrapper({ allowedExtensions: null }, emptyStore);
      w.vm.$nuxt.context.store.state.libraryTypes = [];
      return w;
    };

    it("rejects the read that got through in production", () => {
      wrapper = mountEmpty();

      const result = capturedOnBeforeFileAdded({
        name: "A_L0_1_EKRN260046177-1A_23M3G3LT4_L3_2.fq.gz",
      });

      expect(result).toBe(false);
      expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining("raw read file"),
        })
      );
    });

    it.each([
      "sample_R1.fastq.gz",
      "sample.fastq",
      "sample.fq",
      "sample.cram",
      "sample.bam",
      "SAMPLE_R2.FQ.GZ",
      "reads.md5",
      "MD5SUMS.MD5",
    ])("rejects %s", (name) => {
      wrapper = mountEmpty();
      expect(capturedOnBeforeFileAdded({ name })).toBe(false);
    });

    it.each(["README.txt", "sample_sheet.xlsx", "provider_report.pdf"])(
      "accepts documentation such as %s",
      (name) => {
        wrapper = mountEmpty();
        expect(capturedOnBeforeFileAdded({ name })).toBe(true);
        expect(mockBuefy.dialog.alert).not.toHaveBeenCalled();
      }
    );

    it("loads library types itself, so admin-added read formats are refused too", () => {
      wrapper = mountEmpty();
      expect(refreshLibraryTypes).toHaveBeenCalled();
    });

    it("refuses a read format an admin added to a library type", () => {
      wrapper = createWrapper(
        { allowedExtensions: null },
        { libraryTypes: [{ value: "Odd", extensions: [".odd.reads"] }] }
      );
      expect(capturedOnBeforeFileAdded({ name: "x.odd.reads" })).toBe(false);
      expect(refreshLibraryTypes).not.toHaveBeenCalled();
    });

    it("leaves the reads uploader to its own allowed extensions", () => {
      wrapper = createWrapper({ allowedExtensions: [".fq.gz"] }, emptyStore);
      expect(capturedOnBeforeFileAdded({ name: "a.fq.gz" })).toBe(true);
      expect(refreshLibraryTypes).not.toHaveBeenCalled();
    });
  });

  describe("Generic formats in additional files", () => {
    const nanopore = [
      ".fast5.gz",
      ".fastq.gz",
      ".zip",
      ".tar.gz",
      ".tar",
      ".gz",
    ];
    const zip = () => ({
      name: "provider_report.zip",
      type: "application/zip",
      data: { fake: "blob" },
      source: "Local",
      meta: {},
    });

    it("accepts a .zip silently on a project or sample form", () => {
      wrapper = createWrapper({
        allowedExtensions: null,
        additionalFiles: true,
      });
      expect(capturedOnBeforeFileAdded(zip())).toBe(true);
      expect(mockBuefy.dialog.confirm).not.toHaveBeenCalled();
    });

    it("asks first when the run's library type accepts .zip as reads", () => {
      wrapper = createWrapper({
        allowedExtensions: null,
        additionalFiles: true,
        libraryTypeExtensions: nanopore,
      });

      expect(capturedOnBeforeFileAdded(zip())).toBe(false);
      expect(mockBuefy.dialog.confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Is this documentation?",
          message: expect.stringContaining(".zip"),
        })
      );
      expect(mockAddFile).not.toHaveBeenCalled();
    });

    it("adds the file once the user confirms, without asking again", () => {
      wrapper = createWrapper({
        allowedExtensions: null,
        additionalFiles: true,
        libraryTypeExtensions: nanopore,
      });
      const file = zip();
      capturedOnBeforeFileAdded(file);

      mockAddFile.mockImplementation((added) => {
        // Uppy runs onBeforeFileAdded again for the re-added file.
        expect(capturedOnBeforeFileAdded(added)).toBe(true);
      });
      mockBuefy.dialog.confirm.mock.calls[0][0].onConfirm();

      expect(mockAddFile).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "provider_report.zip",
          data: file.data,
        })
      );
      expect(mockBuefy.dialog.confirm).toHaveBeenCalledTimes(1);
      // The pass is single-use: the same file added later is asked about again.
      expect(capturedOnBeforeFileAdded(file)).toBe(false);
    });

    it("escapes the file name in the dialog", () => {
      wrapper = createWrapper({
        allowedExtensions: null,
        additionalFiles: true,
        libraryTypeExtensions: nanopore,
      });
      capturedOnBeforeFileAdded({ ...zip(), name: "<img src=x>.zip" });
      const { message } = mockBuefy.dialog.confirm.mock.calls[0][0];
      expect(message).not.toContain("<img");
      expect(message).toContain("&lt;img");
    });
  });

  describe("Methods", () => {
    describe("upload status notifications", () => {
      const handlerFor = (eventName) =>
        mockOn.mock.calls.find(([name]) => name === eventName)?.[1];

      it("reports no optional files as complete when mounted", () => {
        const onUploadStatusChange = vi.fn();
        wrapper = createWrapper({ onUploadStatusChange });

        expect(wrapper.emitted("upload-status-change")).toEqual([[true]]);
        expect(onUploadStatusChange).toHaveBeenCalledWith(true);
      });

      it("reports false as soon as an in-flight file is added", () => {
        const onUploadStatusChange = vi.fn();
        wrapper = createWrapper({ onUploadStatusChange });
        onUploadStatusChange.mockClear();
        mockGetFiles.mockReturnValue([
          { name: "notes.pdf", progress: { uploadComplete: false } },
        ]);

        handlerFor("file-added")({ name: "notes.pdf" });

        const events = wrapper.emitted("upload-status-change");
        expect(events[events.length - 1]).toEqual([false]);
        expect(onUploadStatusChange).toHaveBeenCalledWith(false);
      });

      it("reports true when all files have completed", () => {
        wrapper = createWrapper();
        mockGetFiles.mockReturnValue([
          { name: "notes.pdf", progress: { uploadComplete: true } },
        ]);

        handlerFor("complete")({
          successful: [{ name: "notes.pdf" }],
          failed: [],
        });

        const events = wrapper.emitted("upload-status-change");
        expect(events[events.length - 1]).toEqual([true]);
      });
    });

    describe("validateFileCount", () => {
      it("should accept 2+ files for paired library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".fq.gz"],
          paired: true,
        });
        mockGetFiles.mockReturnValue([
          { name: "file1.fq.gz" },
          { name: "file2.fq.gz" },
        ]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(true);
        expect(wrapper.vm.fileCountError).toBeNull();
      });

      it("should accept 4 files for paired library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".fq.gz"],
          paired: true,
        });
        mockGetFiles.mockReturnValue([
          { name: "file1_R1.fq.gz" },
          { name: "file1_R2.fq.gz" },
          { name: "file2_R1.fq.gz" },
          { name: "file2_R2.fq.gz" },
        ]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(true);
        expect(wrapper.vm.fileCountError).toBeNull();
      });

      it("should reject single file for paired library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".fq.gz"],
          paired: true,
        });
        mockGetFiles.mockReturnValue([{ name: "file1.fq.gz" }]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(false);
        expect(wrapper.vm.fileCountError).toContain("at least 2 files");
      });

      it("should accept 2+ files for indexed library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".bam", ".bai"],
          indexed: true,
          paired: false,
        });
        mockGetFiles.mockReturnValue([
          { name: "file.bam" },
          { name: "file.bam.bai" },
        ]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(true);
        expect(wrapper.vm.fileCountError).toBeNull();
      });

      it("should reject single file for indexed library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".bam", ".bai"],
          indexed: true,
          paired: false,
        });
        mockGetFiles.mockReturnValue([{ name: "file.bam" }]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(false);
        expect(wrapper.vm.fileCountError).toContain("at least 2 files");
      });

      it("should accept 3+ files for indexed paired library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".cram", ".crai", ".fa"],
          indexed: true,
          paired: true,
        });
        mockGetFiles.mockReturnValue([
          { name: "file.cram" },
          { name: "file.cram.crai" },
          { name: "reference.fa" },
        ]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(true);
        expect(wrapper.vm.fileCountError).toBeNull();
      });

      it("should reject 2 files for indexed paired library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".cram", ".crai", ".fa"],
          indexed: true,
          paired: true,
        });
        mockGetFiles.mockReturnValue([
          { name: "file.cram" },
          { name: "file.cram.crai" },
        ]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(false);
        expect(wrapper.vm.fileCountError).toContain("at least 3 files");
      });

      it("should accept 1+ files for single-end library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".fq.gz"],
          paired: false,
          indexed: false,
        });
        mockGetFiles.mockReturnValue([{ name: "file.fq.gz" }]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(true);
        expect(wrapper.vm.fileCountError).toBeNull();
      });

      it("should accept multiple files for single-end library", () => {
        wrapper = createWrapper({
          allowedExtensions: [".fq.gz"],
          paired: false,
          indexed: false,
        });
        mockGetFiles.mockReturnValue([
          { name: "file1.fq.gz" },
          { name: "file2.fq.gz" },
          { name: "file3.fq.gz" },
          { name: "file4.fq.gz" },
        ]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(true);
        expect(wrapper.vm.fileCountError).toBeNull();
      });

      it("should reject zero files", () => {
        wrapper = createWrapper({
          allowedExtensions: [".fq.gz"],
          paired: false,
          indexed: false,
        });
        mockGetFiles.mockReturnValue([]);

        const result = wrapper.vm.validateFileCount();

        expect(result).toBe(false);
        expect(wrapper.vm.fileCountError).toContain("Currently have 0");
      });
    });

    describe("clear", () => {
      it("should reset fileCountError and clear Uppy files", () => {
        wrapper = createWrapper();
        wrapper.vm.fileCountError = "Some error";

        wrapper.vm.clear();

        expect(wrapper.vm.fileCountError).toBeNull();
        expect(mockCancelAll).toHaveBeenCalled();
      });
    });
  });

  describe("tus authentication", () => {
    // The API requires authentication on every tus request. Without a header
    // the upload endpoint returns 401 for every POST/PATCH, which is a
    // complete outage for browser uploads rather than a degraded case.
    const tusOptions = () => {
      const call = mockUse.mock.calls.find(
        (args) => args[1] && typeof args[1].endpoint === "string"
      );
      return call && call[1];
    };

    it("sends the bearer token on every tus request", () => {
      createWrapper();

      const options = tusOptions();
      expect(options).toBeTruthy();
      expect(typeof options.onBeforeRequest).toBe("function");

      const setHeader = vi.fn();
      options.onBeforeRequest({ setHeader });

      expect(setHeader).toHaveBeenCalledWith(
        "Authorization",
        "Bearer test-jwt"
      );
    });

    it("does not set an empty Authorization header when there is no token", () => {
      // Sending "Authorization: " would be worse than sending nothing: it
      // forces the preflight and still fails auth.
      const wrapper = createWrapper();
      wrapper.vm.$auth.getToken.mockReturnValue(null);

      const setHeader = vi.fn();
      tusOptions().onBeforeRequest({ setHeader });

      expect(setHeader).not.toHaveBeenCalled();
    });
  });

  describe("Additional files acknowledgement", () => {
    // A first-time user dropped raw reads into the additional files drop zone.
    // The zone now stays hidden until the user confirms it is not for reads.
    const dashboard = (w) => w.find(".uppy-test-uuid");
    const dashboardOptions = () => {
      const call = mockUse.mock.calls.find(
        (args) => args[1] && typeof args[1].height === "number"
      );
      return call && call[1];
    };

    it("hides the drop zone until the acknowledgement is ticked", async () => {
      wrapper = createWrapper({ additionalFiles: true });

      const box = wrapper.find(
        '[data-testid="additional-files-acknowledgement"]'
      );
      expect(box.exists()).toBe(true);
      expect(wrapper.text()).toContain("not for raw sequencing files");
      expect(dashboard(wrapper).element.style.display).toBe("none");

      await box.setChecked(true);

      expect(dashboard(wrapper).element.style.display).toBe("");
      // One-way: unticking would hide uploads already in flight.
      expect(box.element.disabled).toBe(true);
    });

    it("makes the drop zone 40% shorter than the reads drop zone", () => {
      wrapper = createWrapper({ additionalFiles: true });
      expect(dashboardOptions().height).toBe(240);
    });

    it("leaves the reads uploader ungated and full height", () => {
      wrapper = createWrapper({ allowedExtensions: [".fq.gz"] });

      expect(
        wrapper
          .find('[data-testid="additional-files-acknowledgement"]')
          .exists()
      ).toBe(false);
      expect(dashboard(wrapper).element.style.display).toBe("");
      expect(dashboardOptions().height).toBe(400);
    });

    it("shows where reads go instead", () => {
      wrapper = createWrapper({
        additionalFiles: true,
        readsLocationHint: "Reads go in Step 1 above.",
      });
      expect(wrapper.text()).toContain("Reads go in Step 1 above.");
    });
  });

  describe("tus retries", () => {
    const tusOptions = () => {
      const call = mockUse.mock.calls.find(
        (args) => args[1] && typeof args[1].endpoint === "string"
      );
      return call && call[1];
    };

    it("keeps one page under the API's 10-uploads-per-user quota", () => {
      createWrapper();
      // The run form has two uploaders.
      expect(tusOptions().limit * 2).toBeLessThanOrEqual(10);
    });

    it("retries long enough to ride out an API restart", () => {
      createWrapper();
      const total = tusOptions().retryDelays.reduce((a, b) => a + b, 0);
      expect(total).toBeGreaterThanOrEqual(5 * 60 * 1000);
      expect(typeof tusOptions().onShouldRetry).toBe("function");
    });

    it("explains a quota refusal that outlasted every retry", () => {
      wrapper = createWrapper();
      const onUploadError = mockOn.mock.calls.find(
        (args) => args[0] === "upload-error"
      )[1];

      onUploadError(
        { name: "a.txt" },
        new Error(
          'tus: unexpected response while creating upload, response code: 429, response text: {"error":"limit"}'
        )
      );

      expect(mockBuefy.dialog.alert).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Too many uploads in progress" })
      );
    });
  });
});
