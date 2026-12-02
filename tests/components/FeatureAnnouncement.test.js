import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import FeatureAnnouncement from "~/components/home/FeatureAnnouncement.vue";

const announcement = {
  id: "example",
  title: "Something new",
  body: "Here is what changed and why it matters.",
  announced: "2026-12-02",
};

const mountAnnouncement = (props = announcement) =>
  mount(FeatureAnnouncement, {
    propsData: { announcement: props },
    stubs: {
      "b-message": { template: '<div class="message"><slot /></div>' },
    },
  });

describe("FeatureAnnouncement.vue", () => {
  it("shows the title, body and announced date", () => {
    const wrapper = mountAnnouncement();
    expect(wrapper.find(".announcement-title").text()).toBe("Something new");
    expect(wrapper.find(".announcement-body").text()).toBe(
      "Here is what changed and why it matters."
    );
    expect(wrapper.find(".announcement-date").text()).toBe(
      "Announced 2 December 2026"
    );
    expect(wrapper.find("time").attributes("datetime")).toBe("2026-12-02");
  });

  it("shows the body as text, never as HTML", () => {
    const wrapper = mountAnnouncement({
      ...announcement,
      body: "<b>bold</b>",
    });
    expect(wrapper.find(".announcement-body b").exists()).toBe(false);
    expect(wrapper.find(".announcement-body").text()).toBe("<b>bold</b>");
  });

  it("leaves the date line out when the announced day is malformed", () => {
    const wrapper = mountAnnouncement({ ...announcement, announced: "soon" });
    expect(wrapper.find(".announcement-date").exists()).toBe(false);
    expect(wrapper.find(".announcement-title").text()).toBe("Something new");
  });
});
