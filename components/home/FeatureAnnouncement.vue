<template>
  <b-message
    type="is-info"
    has-icon
    :closable="false"
    class="feature-announcement"
  >
    <p class="announcement-title has-text-weight-bold">
      {{ announcement.title }}
    </p>
    <p v-if="announcedLabel" class="announcement-date is-size-7 mb-2">
      Announced
      <time :datetime="announcement.announced">{{ announcedLabel }}</time>
    </p>
    <p class="announcement-body">{{ announcement.body }}</p>
  </b-message>
</template>

<script>
import { formatAnnouncedDate } from "~/utils/announcements";

export default {
  props: {
    announcement: {
      type: Object,
      required: true,
    },
  },
  computed: {
    announcedLabel() {
      return formatAnnouncedDate(this.announcement.announced);
    },
  },
};
</script>
