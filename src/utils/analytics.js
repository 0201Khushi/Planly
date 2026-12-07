import mixpanel from "mixpanel-browser";

const getDistinctId = () => {
  const storageKey = "planly_mixpanel_distinct_id";

  try {
    const savedId = localStorage.getItem(storageKey);
    if (savedId) return savedId;

    const newId = window.crypto?.randomUUID?.() || `planly-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(storageKey, newId);
    return newId;
  } catch {
    return `planly-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
};

mixpanel.init(
  import.meta.env.VITE_MIXPANEL_TOKEN,
  {
    track_pageview: true,
    autocapture: true,
  }
);

mixpanel.identify(getDistinctId());

export default mixpanel;