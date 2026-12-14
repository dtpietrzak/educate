// Renders the Markdown in docs/ so the repository and the /docs/ page share one source.
import { marked } from "marked";
import schema from "../../docs/schema.ts?raw";
import storageTypes from "../app/backends/types.ts?raw";
import "@fontsource-variable/fraunces/soft.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "../styles.css";
import "./docs.css";
import { initSky } from "../ui/sky.ts";

const files = import.meta.glob<string>("../../docs/*.md", { query: "?raw", import: "default", eager: true });

const pages = new Map<string, string>(
  Object.entries(files)
    .map(([path, text]): [string, string] => [path.split("/").pop()!, text])
    // README is the overview; the rest sort by their number prefix.
    .sort(([a], [b]) => Number(b === "README.md") - Number(a === "README.md") || a.localeCompare(b)),
);
pages.set("schema.ts", "# Types\n\n```ts\n" + schema + "```\n");
pages.set("storage-types.ts", "# Storage plug-in types\n\n```ts\n" + storageTypes + "```\n");

const nav = document.getElementById("nav")!;
const doc = document.getElementById("doc")!;
const title = (text: string) => text.match(/^# (.+)$/m)?.[1] ?? "Untitled";
const label = (name: string) => (name === "README.md" ? "Overview" : title(pages.get(name)!));

for (const name of pages.keys()) {
  const a = document.createElement("a");
  a.href = "#" + name;
  a.textContent = label(name);
  nav.append(a);
}
const back = document.createElement("a");
back.href = "/";
back.className = "back";
back.textContent = "← Open the app";
nav.append(back);

function show(): void {
  const wanted = location.hash.slice(1);
  const name = pages.has(wanted) ? wanted : "README.md";
  // The content is our own repository files, bundled at build time.
  doc.innerHTML = marked.parse(pages.get(name)!, { async: false });
  for (const a of doc.querySelectorAll("a")) {
    const href = (a.getAttribute("href") ?? "").replace(/^\.\//, "");
    const target = href.split("#")[0];
    if (pages.has(target)) a.setAttribute("href", "#" + target);
  }
  for (const a of nav.querySelectorAll("a")) {
    if (a.getAttribute("href") === "#" + name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  // On narrow screens the nav is one scrolling row; keep the current page in it visible.
  const current = nav.querySelector<HTMLAnchorElement>("a[aria-current]");
  if (current) nav.scrollLeft = current.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
  document.title = label(name) + " · Educate docs";
  window.scrollTo(0, 0);
}

initSky();
window.addEventListener("hashchange", show);
show();
