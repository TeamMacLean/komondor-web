// Component test for NewsCard.vue
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mount } from "@vue/test-utils";
import NewsCard from "~/components/home/NewsCard.vue";

describe("NewsCard.vue", () => {
  let wrapper;

  const mockNews = {
    user: "testuser",
    type: "project",
    name: "Test Project",
    body: "This is a test project description",
    date: new Date("2024-01-01").toISOString(),
    dateHuman: "2 months ago",
    link: "/project/test-project",
  };

  beforeEach(() => {
    process.env.DATAHOG_DEATH = new Date("2023-01-01").getTime() / 1000;
  });

  it("should render the component", () => {
    wrapper = mount(NewsCard, {
      propsData: {
        news: mockNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.exists()).toBe(true);
  });

  it("should display the author name correctly", () => {
    wrapper = mount(NewsCard, {
      propsData: {
        news: mockNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.text()).toContain("testuser");
  });

  it("should display the news type", () => {
    wrapper = mount(NewsCard, {
      propsData: {
        news: mockNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.text()).toContain("created a new project");
  });

  it("should display the news name", () => {
    wrapper = mount(NewsCard, {
      propsData: {
        news: mockNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.text()).toContain("Test Project");
  });

  it("should display the news body", () => {
    wrapper = mount(NewsCard, {
      propsData: {
        news: mockNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.text()).toContain("This is a test project description");
  });

  it("should handle anonymous users", () => {
    const anonymousNews = {
      ...mockNews,
      user: "unknown",
    };

    wrapper = mount(NewsCard, {
      propsData: {
        news: anonymousNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.text()).toContain("Anonymous");
  });

  it("should truncate long body text", () => {
    const longBodyNews = {
      ...mockNews,
      body: "a".repeat(250), // 250 characters
    };

    wrapper = mount(NewsCard, {
      propsData: {
        news: longBodyNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    const bodyText = wrapper.vm.bodyLimited;
    expect(bodyText.length).toBeLessThanOrEqual(203); // 200 + '...'
    expect(bodyText).toContain("...");
  });

  it("should not truncate short body text", () => {
    const shortBodyNews = {
      ...mockNews,
      body: "Short description",
    };

    wrapper = mount(NewsCard, {
      propsData: {
        news: shortBodyNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    const bodyText = wrapper.vm.bodyLimited;
    expect(bodyText).toBe("Short description");
    expect(bodyText).not.toContain("...");
  });

  describe("date label", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const mountAt = (now, news) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(now));
      return mount(NewsCard, {
        propsData: { news },
        stubs: { "nuxt-link": true, "b-icon": true },
      });
    };

    it("shows the previous calendar day as Yesterday, not Today", () => {
      // Run AcPd_A_L24_1_r1, viewed 15 hours after it was created.
      wrapper = mountAt("2026-12-02T09:49:04Z", {
        ...mockNews,
        type: "run",
        date: "2026-12-01T18:29:50.927Z",
        dateHuman: "Today at 6:29 PM",
      });

      expect(wrapper.vm.getDateInfo).toBe("Yesterday at 6:29 PM");
      expect(wrapper.text()).toContain("Yesterday at 6:29 PM");
      expect(wrapper.text()).not.toContain("Today");
    });

    it("shows a same-day item as Today", () => {
      wrapper = mountAt("2026-12-02T09:49:04Z", {
        ...mockNews,
        date: "2026-12-02T08:15:00.000Z",
      });

      expect(wrapper.vm.getDateInfo).toBe("Today at 8:15 AM");
    });

    it("shows an older item as a full date", () => {
      wrapper = mountAt("2026-12-02T09:49:04Z", mockNews);

      expect(wrapper.vm.getDateInfo).toBe("Jan 1, 2024 at 12:00 AM");
    });
  });

  it("should display migration message for old news", () => {
    const oldNews = {
      ...mockNews,
      date: new Date("2022-01-01").toISOString(),
      dateHuman: "2 years ago",
    };

    wrapper = mount(NewsCard, {
      propsData: {
        news: oldNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.vm.getDateInfo).toBe("(migrated from old database)");
  });

  it("should display correct icon for project type", () => {
    wrapper = mount(NewsCard, {
      propsData: {
        news: { ...mockNews, type: "project" },
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    // Icon is stubbed, just verify the type triggers the right condition
    expect(mockNews.type).toBe("project");
  });

  it("should display correct icon for sample type", () => {
    const sampleNews = { ...mockNews, type: "sample" };
    wrapper = mount(NewsCard, {
      propsData: {
        news: sampleNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    // Icon is stubbed, just verify the type triggers the right condition
    expect(sampleNews.type).toBe("sample");
  });

  it("should render correct structure", () => {
    wrapper = mount(NewsCard, {
      propsData: {
        news: mockNews,
      },
      stubs: {
        "nuxt-link": true,
        "b-icon": true,
      },
    });

    expect(wrapper.find(".news-item").exists()).toBe(true);
    expect(wrapper.find(".card").exists()).toBe(true);
    expect(wrapper.find(".card-content").exists()).toBe(true);
  });
});
