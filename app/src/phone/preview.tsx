// The phone's page with a made-up computer, to look at it in a browser:
// `pnpm dev`, then open /src/phone/preview.html (add ?lang=en for English).
// ?scene=home | chats | crew | chat | welcome | main shows that screen at once.

const params = new URLSearchParams(location.search);
localStorage.setItem("botloft.locale", params.get("lang") ?? "pt-BR");
document.documentElement.dataset.theme = params.get("theme") === "dark" ? "dark" : "light";

const { createRoot } = await import("react-dom/client");
const { PhoneApp } = await import("./PhoneApp");
const { previewPhone, sceneOf } = await import("./previewScenes");
await import("./phone.css");

const { phone, start } = await previewPhone(sceneOf(params.get("scene")));
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(<PhoneApp api={phone} start={start} />);
}
