// The teacher's trees: pick a subject, then an age level, then see the whole path with that level lit.
import { h, s, type Child } from "../ui/dom.ts";
import { hasActivity, layoutTree, places, safeColor, stageFor, statusOf, STAGE_LIST, STAGE_TITLE, type CourseDoc, type CurriculumDoc, type Kid, type Stage } from "./model.ts";
import { openSkill } from "./curriculum.ts";
import { currentKid, state, store } from "./ui.ts";

const W = 112, H = 104, GAP_X = 12, GAP_Y = 34, LABEL = 40, PAD = 12;
/** The app has no levels past age 5 yet. */
const LATER = "K and up";

/** Where we are: no area is the subject list, no stage is that subject's levels. */
let at: { areaId: string; stage: Stage | null } = { areaId: "", stage: null };
/** Where the tree was scrolled, so marking a skill doesn't jump it. */
let scrolled: { key: string; x: number; y: number } | null = null;

function go(areaId: string, stage: Stage | null = null): void {
  at = { areaId, stage };
  scrolled = null;
  state.render();
}

/** Drawn like a tree: the youngest skills at the bottom, climbing with age. */
function skillTree(doc: CurriculumDoc, course: CourseDoc, kid: Kid | null, stage: Stage): HTMLElement {
  const { nodes, bands } = layoutTree(doc, course.id);
  const byId = new Map(nodes.map((n) => [n.skill.id, n]));
  const titles = new Map(doc.skills.map((sk) => [sk.id, sk.title]));
  const across = Math.max(1, ...nodes.map((n) => n.row + 1));
  const width = PAD * 2 + across * W + (across - 1) * GAP_X;

  // Top of the page downwards: what's coming, then the oldest age to the youngest.
  const colY = new Map<number, number>();
  let height = LABEL + H + GAP_Y;
  const zones = [...bands].reverse().map((b) => {
    const top = height;
    height += LABEL;
    for (let col = b.start + b.span - 1; col >= b.start; col--, height += H + GAP_Y) colY.set(col, height);
    return { ...b, top, bottom: height, empty: !nodes.some((n) => n.stage === b.stage) };
  });

  // Each line of skills is centred over the one below.
  const left = new Map<number, number>();
  for (const col of colY.keys()) {
    const rows = nodes.filter((n) => n.col === col).map((n) => n.row);
    left.set(col, rows.length ? (width - (Math.max(...rows) - Math.min(...rows) + 1) * (W + GAP_X) + GAP_X) / 2 - Math.min(...rows) * (W + GAP_X) : 0);
  }
  const x = (n: { col: number; row: number }) => left.get(n.col)! + n.row * (W + GAP_X);
  const y = (n: { col: number }) => colY.get(n.col)!;

  const edges = nodes.flatMap((n) => n.skill.requires.map((id) => {
    const from = byId.get(id);
    if (!from) return null;
    const x1 = x(from) + W / 2, y1 = y(from), x2 = x(n) + W / 2, y2 = y(n) + H, mid = (y1 + y2) / 2;
    return s("path", { class: n.stage === stage ? "lit" : "", d: `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}` });
  }));

  const soonBox = (top: number) =>
    h("div", { class: "tree-node soon", style: `left:${(width - W) / 2}px;top:${top}px;width:${W}px;height:${H}px` }, "🚧 Coming soon");
  const band = (top: number, label: Node) => h("div", { class: "tree-band", style: `top:${top}px;height:${LABEL}px` }, label);

  const inner = h("div", { class: "tree-inner", style: `width:${width}px;height:${height}px` },
    s("svg", { width, height, "aria-hidden": "true" }, edges),
    band(0, h("span", null, LATER)),
    soonBox(LABEL),
    zones.map((z) => [
      band(z.top, h("button", {
        class: z.stage === stage ? "on" : "",
        "aria-pressed": String(z.stage === stage),
        onclick: () => go(course.id, z.stage),
      }, STAGE_TITLE[z.stage])),
      z.empty ? soonBox(z.top + LABEL) : null,
    ]),
    nodes.map((n) => {
      const status = statusOf(kid, n.skill.id);
      // Lines only join skills in this subject, so name what comes from elsewhere.
      const outside = n.skill.requires.filter((id) => !byId.has(id)).map((id) => titles.get(id)).filter(Boolean);
      return h("button", {
        class: "tree-node " + (status ?? "") + (n.stage === stage ? "" : " faded") + (hasActivity(n) ? "" : " soon"),
        style: `left:${x(n)}px;top:${y(n)}px;width:${W}px;height:${H}px`,
        title: outside.length ? "Also builds on: " + outside.join(", ") : null,
        "aria-label": `${n.skill.title}, ${STAGE_TITLE[n.stage]}${status === "mastered" ? ", got it" : status ? ", practising" : ""}${hasActivity(n) ? "" : ", coming soon"}`,
        onclick: () => openSkill(doc.id, n.skill.id, kid?.id ?? ""),
      },
        h("span", { class: "skill-icon" }, n.skill.icon),
        h("span", null, (status === "mastered" ? "⭐ " : status ? "◐ " : "") + n.skill.title + (outside.length ? " ↗" : "")),
        hasActivity(n) ? null : h("small", null, "Coming soon"));
    }),
  );

  const key = `${doc.id}|${course.id}|${stage}|${kid?.id}`;
  const frame = h("div", { class: "tree", style: "--area:" + safeColor(course.color), role: "group", "aria-label": course.title + " tree", onscroll: () => { scrolled = { key, x: frame.scrollLeft, y: frame.scrollTop }; } }, inner);
  // Only once it is on the page can it be scrolled.
  requestAnimationFrame(() => {
    if (scrolled?.key === key) return frame.scrollTo(scrolled.x, scrolled.y);
    const z = zones.find((z) => z.stage === stage)!;
    // Show the chosen age from its foot, or from its heading if it is too tall.
    frame.scrollTo((width - frame.clientWidth) / 2, Math.min(z.top, z.bottom - frame.clientHeight));
  });
  return frame;
}

export function treesView(): Child[] {
  const { curriculums } = store.data();
  const kid = currentKid();
  // A child's path is in their own curriculum.
  const doc = curriculums.find((c) => c.id === (kid?.curriculumId ?? state.curriculumId)) ?? curriculums[0];
  if (!doc) return [h("div", { class: "empty" }, "No curriculum yet. Add one in the Editor.")];

  const all = places(doc);
  const got = (list: typeof all) => list.filter((p) => statusOf(kid, p.skill.id) === "mastered").length;
  const count = (list: typeof all) => kid ? `${got(list)}/${list.length}` : String(list.length);
  const course = doc.courses.find((c) => c.id === at.areaId);
  const out: Child[] = [h("p", { class: "muted" }, doc.title)];

  if (!course) {
    out.push(h("div", { class: "areas" }, doc.courses.map((c) => {
      const mine = all.filter((p) => p.course.id === c.id);
      return h("button", { class: "area", style: "--area:" + safeColor(c.color), onclick: () => go(c.id) },
        h("span", { class: "area-icon" }, c.icon),
        h("span", null, c.title),
        h("span", { class: "muted" }, mine.some(hasActivity) ? count(mine) : "Coming soon"),
        kid && mine.length ? h("i", { style: `width:${(got(mine) / mine.length) * 100}%` }) : null);
    }),
      h("div", { class: "area soon" }, h("span", { class: "area-icon" }, "🚧"), h("span", null, "More subjects"), h("span", { class: "muted" }, "Coming soon"))));
    if (!doc.courses.length) out.push(h("div", { class: "empty" }, "This curriculum is empty. Add an area in the Editor."));
    return out;
  }

  const mine = all.filter((p) => p.course.id === course.id);
  out.push(h("nav", { class: "crumbs", "aria-label": "Where you are" },
    h("button", { class: "btn ghost sm", onclick: () => go("") }, "All subjects"), "›",
    at.stage
      ? [h("button", { class: "btn ghost sm", onclick: () => go(course.id) }, `${course.icon} ${course.title}`), "›", h("b", null, STAGE_TITLE[at.stage])]
      : h("b", null, `${course.icon} ${course.title}`)));

  if (at.stage) {
    out.push(skillTree(doc, course, kid, at.stage));
  } else {
    out.push(h("div", { class: "levels", style: "--area:" + safeColor(course.color) },
      h("div", { class: "level soon" }, h("b", null, LATER), h("div", { class: "muted" }, "🚧 Coming soon")),
      [...STAGE_LIST].reverse().map((stage) => {
      const level = mine.filter((p) => p.stage === stage);
      return h("button", { class: "level", onclick: () => go(course.id, stage) },
        h("b", null, STAGE_TITLE[stage]),
        h("div", { class: "muted" }, (level.some(hasActivity) ? count(level) + (kid ? " learned" : " skills") : "Coming soon") +
          (kid && stageFor(kid) === stage ? ` · ${kid.name}'s age` : "")),
        h("div", { class: "level-icons", "aria-hidden": "true" },
          level.map((p) => h("span", { class: statusOf(kid, p.skill.id) === "mastered" ? "on" : "" }, p.skill.icon))));
    })));
  }
  return out;
}
