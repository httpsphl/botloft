// Runs before the site's page shows (spec 39.2): on an English page (the
// site's page or the privacy policy), it goes to the same page in the
// language the visitor picked before, or else in their browser's own. A
// plain file, since the page's policy allows no script written in the page.
(() => {
  const path = window.location.pathname;
  if (path !== "/" && path !== "/privacy/" && path !== "/privacy") return;
  const languages = { "pt-BR": "/pt-BR", es: "/es" };
  let wanted = null;
  try {
    wanted = localStorage.getItem("botloft.site.locale");
  } catch {
    // No storage: the browser's language decides.
  }
  if (!wanted) {
    for (const tag of navigator.languages || [navigator.language]) {
      const lower = String(tag).toLowerCase();
      if (lower.startsWith("pt")) wanted = "pt-BR";
      else if (lower.startsWith("es")) wanted = "es";
      else if (lower.startsWith("en")) wanted = "en";
      if (wanted) break;
    }
  }
  const language = languages[wanted];
  if (language) window.location.replace(language + path + window.location.hash);
})();
