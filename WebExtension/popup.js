(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;
  const heading = document.querySelector("#page-status-heading");
  const description = document.querySelector("#page-status-description");
  const show = (title, message) => {
    heading.textContent = title;
    description.textContent = message;
  };

  const unavailable = () => show(
    "Page status unavailable",
    "Open a supported publication page. If it is already open, check VenueRank Lens’s site access and reload the page."
  );

  const update = async () => {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || tab.id == null) {
      unavailable();
      return;
    }

    const url = new URL(tab.url);
    const supported = api.runtime.getManifest().content_scripts.some(
      (script) => script.matches.includes(url.origin + "/*")
    );
    if (!supported) {
      show("This site isn’t supported", "Open Google Scholar, ACM Digital Library, IEEE Xplore, or DBLP.");
      return;
    }

    const status = await api.tabs.sendMessage(tab.id, { type: "venuerank:page-status" });
    if (!status) {
      unavailable();
    } else if (!status.venues) {
      show("No venue information found", "Try a publications list or a page with a visible conference or journal name.");
    } else if (!status.matched) {
      show("No rankings matched", "VenueRank Lens found publication venues, but couldn’t match them to a listed ranking.");
    } else {
      const label = status.matched === 1 ? "venue" : "venues";
      show(`${status.matched} ${label} matched`, "Open Rank details beside a badge to see the matched venue and ranking edition.");
    }
  };

  update().catch(unavailable);
})();
