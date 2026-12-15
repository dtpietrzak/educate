// The teacher's trees: pick a subject, then an age level, then see the whole path with that level lit.
import { h, s, type Child } from "../ui/dom.ts";
import { bandOrder } from "./levels.ts";
import { activeCourseIds, bandTitle, choiceGroups, chosenCourse, curriculaOf, curriculumFor, gradeLevelFor, hasActivity, inCurriculum, kidPlaces, layoutTree, LEVEL_ICON, LEVEL_LIST, LEVEL_SHORT, LEVEL_TITLE, levelsOf, places, safeColor, statusOf, subjectKey, type CourseDoc, type CurriculumDoc, type Kid, type Level } from "./model.ts";
import { openSkill } from "./curriculum.ts";
import { currentKid, state, store } from "./ui.ts";
import { href, linkClick, navigate } from "./router.ts";
import { subjectTitle } from "./subjects.ts";

const W = 112, H = 104, GAP_X = 12, GAP_Y = 34, LABEL = 40, PAD = 12, GROUND = 64;
/** Levels past the last one with skills in them. */
const LATER = "More levels";

/** Where the tree was scrolled, so marking a skill doesn't jump it. */
let scrolled: { key: string; x: number; y: number } | null = null;

function treeRoute(areaId?: string, level?: Level | null) {
  return {
    screen: "trees" as const,
    ...(state.trackKidId ? { kidId: state.trackKidId } : {}),
    ...(areaId ? { areaId } : {}),
    ...(areaId && level ? { level } : {}),
  };
}

function go(areaId: string, level: Level | null = null): void {
  scrolled = null;
  navigate(treeRoute(areaId || undefined, level));
}

const launchPad = () => h("div", { class: "launch-pad", style: `height:${GROUND}px` }, h("span", { "aria-hidden": "true" }, "🌍"), " Launch pad");

/** Drawn like a tree: the youngest skills at the bottom, climbing with age. */
function skillTree(doc: CurriculumDoc, course: CourseDoc, kid: Kid | null, level: Level): HTMLElement {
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
    return { ...b, top, bottom: height };
  });

  // Each line of skills is centered over the one below.
  const left = new Map<number, number>();
  for (const col of colY.keys()) {
    const rows = nodes.filter((n) => n.col === col).map((n) => n.row);
    left.set(col, rows.length ? (width - (Math.max(...rows) - Math.min(...rows) + 1) * (W + GAP_X) + GAP_X) / 2 - Math.min(...rows) * (W + GAP_X) : 0);
  }
  // The rocket waits at the youngest skill that is ready to learn.
  const next = kid && [...nodes].sort((a, b) => a.col - b.col || a.row - b.row)
    .find((n) => hasActivity(n) && statusOf(kid, n.skill.id) !== "mastered" && n.skill.requires.every((id) => statusOf(kid, id) === "mastered"));
  const x = (n: { col: number; row: number }) => left.get(n.col)! + n.row * (W + GAP_X);
  const y = (n: { col: number }) => colY.get(n.col)!;

  const edges = nodes.flatMap((n) => n.skill.requires.map((id) => {
    const from = byId.get(id);
    if (!from) return null;
    const x1 = x(from) + W / 2, y1 = y(from), x2 = x(n) + W / 2, y2 = y(n) + H, mid = (y1 + y2) / 2;
    const flown = statusOf(kid, id) === "mastered" && statusOf(kid, n.skill.id) === "mastered";
    return s("path", { class: (n.level === level ? "lit" : "") + (flown ? " flown" : ""), d: `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}` });
  }));

  const soonBox = (top: number) =>
    h("div", { class: "tree-node soon", style: `left:${(width - W) / 2}px;top:${top}px;width:${W}px;height:${H}px` }, "🚧 Coming soon");
  const band = (top: number, label: Node) => h("div", { class: "tree-band", style: `top:${top}px;height:${LABEL}px` }, label);

  const inner = h("div", { class: "tree-inner", style: `width:${width}px;height:${height + GROUND}px` },
    s("svg", { width, height, "aria-hidden": "true" }, edges),
    launchPad(),
    band(0, h("span", null, "🌌 " + LATER)),
    soonBox(LABEL),
    // Only levels with skills are drawn; the rest are left out.
    zones.map((z) => band(z.top, h("button", {
      class: z.level === level ? "on" : "",
      "aria-pressed": String(z.level === level),
      onclick: () => go(course.id, z.level),
    }, `${LEVEL_ICON[z.level]} ${bandTitle(z)}`))),
    nodes.map((n) => {
      const status = statusOf(kid, n.skill.id);
      // Lines only join skills in this subject, so name what comes from elsewhere.
      const outside = n.skill.requires.filter((id) => !byId.has(id)).map((id) => titles.get(id)).filter(Boolean);
      return h("button", {
        class: "tree-node " + (status ?? "") + (n.level === level ? "" : " faded") + (hasActivity(n) ? "" : " soon") + (n === next ? " next" : ""),
        style: `left:${x(n)}px;top:${y(n)}px;width:${W}px;height:${H}px`,
        title: outside.length ? "Also builds on: " + outside.join(", ") : null,
        "aria-label": `${n.skill.title}, ${bandTitle(n)}${status === "mastered" ? ", got it" : status ? ", practicing" : ""}${hasActivity(n) ? "" : ", coming soon"}${n === next ? ", up next" : ""}`,
        onclick: () => openSkill(doc.id, n.skill.id, kid?.id ?? ""),
      },
        n === next ? h("span", { class: "ship", "aria-hidden": "true" }, "🚀") : null,
        h("span", { class: "skill-icon" }, n.skill.icon),
        h("span", null, (status === "mastered" ? "⭐ " : status ? "◐ " : "") + n.skill.title + (outside.length ? " ↗" : "")),
        hasActivity(n) ? null : h("small", null, "Coming soon"));
    }),
  );

  const key = `${doc.id}|${course.id}|${level}|${kid?.id}`;
  const frame = h("div", { class: "tree", style: "--area:" + safeColor(course.color), role: "group", "aria-label": course.title + " tree", onscroll: () => { scrolled = { key, x: frame.scrollLeft, y: frame.scrollTop }; } }, inner);
  // Only once it is on the page can it be scrolled.
  requestAnimationFrame(() => {
    if (scrolled?.key === key) return frame.scrollTo(scrolled.x, scrolled.y);
    const mine = zones.filter((z) => z.level === level);
    if (!mine.length) return;
    const top = Math.min(...mine.map((z) => z.top)), bottom = Math.max(...mine.map((z) => z.bottom));
    // Show the chosen level from its foot, or from its heading if it is too tall.
    // The first level takes the launch pad with it.
    const foot = bottom + (zones.at(-1)!.level === level ? GROUND : 0);
    frame.scrollTo((width - frame.clientWidth) / 2, Math.min(top, foot - frame.clientHeight));
  });
  return frame;
}

export function treesView(): Child[] {
  const { curriculums } = store.data();
  const kid = currentKid();
  // A child's path is in their own curriculum.
  const doc = kid
    ? curriculums.find((c) => c.id === kid.curriculumId)
    : curriculums.find((c) => c.id === state.curriculumId) ?? curriculums[0];
  if (!doc) {
    return [h("div", { class: "empty" }, kid ? `${kid.name} has no curriculum. Pick one under Children.` : "No curriculum yet. Add one in the Editor.")];
  }

  // A child sees the curricula they follow; without one, every curriculum is shown.
  const all = kidPlaces(doc, kid);
  const got = (list: typeof all) => list.filter((p) => statusOf(kid, p.skill.id) === "mastered").length;
  const count = (list: typeof all) => kid ? `${got(list)}/${list.length}` : String(list.length);
  const course = doc.courses.find((c) => c.id === state.treeAreaId);
  const levelNow = state.treeLevel;
  const out: Child[] = [h("p", { class: "muted" }, doc.title)];

  const percent = (list: typeof all) => (kid && list.length ? (got(list) / list.length) * 100 : 0);

  const shown = doc.courses.filter((c) => inCurriculum(doc, kid, c));
  const active = kid ? activeCourseIds(doc, kid) : null;
  const curriculumTitles = (ids: string[], subject: string) => ids.map((id) => curriculaOf(doc, subject).find((c) => c.id === id)?.title ?? id).join(", ");
  // Headings where a subject starts, where one curriculum's own areas start (without a child), and
  // over a group of alternatives such as the 4th-year course.
  const groupHeads = (c: CourseDoc, prev: CourseDoc | undefined): Child[] => {
    const heads: Child[] = [];
    if (c.subject && prev?.subject !== c.subject) heads.push(h("h3", { class: "subject-head" }, (kid && curriculumFor(doc, kid, c.subject)?.title) || subjectTitle(doc, c.subject)));
    const tag = (x: CourseDoc | undefined) => (x?.curricula ?? []).join(",");
    if (!kid && c.subject && tag(c) && tag(c) !== tag(prev)) heads.push(h("h4", { class: "area-group" }, "🔀 Only in " + curriculumTitles(c.curricula!, c.subject)));
    if (c.choice && prev?.choice?.group !== c.choice.group) {
      const g = choiceGroups(doc, kid).find((x) => x.group === c.choice!.group);
      heads.push(h("h4", { class: "area-group" }, "🔀 " + c.choice.title + ": " + (kid && g ? "one counts, now " + chosenCourse(doc, kid, g).title + " (change it in 🧭 Placement)" : "pick one")));
    } else if (!c.choice && !c.curricula && (prev?.curricula || prev?.choice) && c.subject === prev?.subject) heads.push(h("h4", { class: "area-group" }, "In every curriculum"));
    return heads;
  };

  if (!course) {
    out.push(h("div", { class: "deep galaxy" },
      h("h2", null, kid ? `🌌 ${kid.name}'s galaxy` : "🌌 The galaxy"),
      h("p", { class: "muted" }, kid ? `⭐ ${got(all)} of ${all.length} skills learned. Pick a planet to explore.` : "Pick a planet to explore."),
      h("div", { class: "areas" }, shown.flatMap((c, i) => {
        const mine = all.filter((p) => p.course.id === c.id);
        const done = !!kid && mine.length > 0 && got(mine) === mine.length;
        const target = treeRoute(c.id);
        const alt = !!active && !active.has(c.id);
        return [...groupHeads(c, shown[i - 1]), h("a", { class: "area" + (done ? " done" : "") + (alt ? " alt" : ""), href: href(target), style: "--area:" + safeColor(c.color), onclick: (e: MouseEvent) => { scrolled = null; linkClick(target)(e); } },
          // The ring round the planet fills as its skills are learned.
          h("span", { class: "orbit", style: `--p:${percent(mine)}%` }, h("span", { class: "area-icon" }, c.icon)),
          h("span", null, c.title),
          h("span", { class: "muted" }, (mine.some(hasActivity) ? (done ? "⭐ " : "") + count(mine) : "Coming soon") + (alt ? " · other choice" : "")))];
      }),
        h("div", { class: "area soon" }, h("span", { class: "orbit" }, h("span", { class: "area-icon" }, "🚧")), h("span", null, "More subjects"), h("span", { class: "muted" }, "Coming soon")))));
    if (!doc.courses.length) out.push(h("div", { class: "empty" }, "This curriculum is empty. Add an area in the Editor."));
    return out;
  }

  const mine = places(doc).filter((p) => p.course.id === course.id);
  if (course.curricula?.length && course.subject) {
    const theirs = !kid || inCurriculum(doc, kid, course);
    out.push(h("p", { class: "muted" }, "🔀 Part of " + curriculumTitles(course.curricula, course.subject) + (theirs ? "." : ", not the one " + kid!.name + " follows. Switch under 🧭 Placement.")));
  }
  if (course.choice) {
    const g = choiceGroups(doc, kid).find((x) => x.group === course.choice!.group);
    const on = kid && g ? chosenCourse(doc, kid, g) : null;
    out.push(h("p", { class: "muted" }, "🔀 One of the " + course.choice.title + " options" + (g ? " (" + g.courses.map((c) => c.title).join(", ") + ")" : "") + ". " +
      (on ? (on.id === course.id ? "This is the one that counts for " + kid!.name + "." : kid!.name + "'s counts " + on.title + "; change it under 🧭 Placement.") : "A child takes one.")));
  }
  const allTarget = treeRoute();
  const areaTarget = treeRoute(course.id);
  out.push(h("nav", { class: "crumbs", "aria-label": "Where you are" },
    h("a", { class: "btn ghost sm", href: href(allTarget), onclick: (e: MouseEvent) => { scrolled = null; linkClick(allTarget)(e); } }, "All subjects"), "›",
    levelNow
      ? [h("a", { class: "btn ghost sm", href: href(areaTarget), onclick: (e: MouseEvent) => { scrolled = null; linkClick(areaTarget)(e); } }, `${course.icon} ${course.title}`), "›", h("b", null, LEVEL_TITLE[levelNow])]
      : h("b", null, `${course.icon} ${course.title}`)));

  if (levelNow) {
    const have = levelsOf(mine);
    // A quick way along a long ladder, on a phone too: one chip for each level this area has.
    if (have.length > 2) {
      out.push(h("div", { class: "level-chips", role: "group", "aria-label": "Levels" },
        have.map((l) => h("button", { class: "chip" + (l === levelNow ? " on" : ""), "aria-pressed": String(l === levelNow), onclick: () => go(course.id, l) }, LEVEL_SHORT[l]))));
    }
    out.push(skillTree(doc, course, kid, levelNow));
  } else {
    // Only the levels with skills in this area; the others are not listed.
    const have = levelsOf(mine);
    // A child's marker sits on their level, or on the latest one before it that has skills.
    // Each subject has its own starting level (from placement, or else their age).
    const usual = kid ? bandOrder({ level: gradeLevelFor(kid, undefined, subjectKey(course)), step: 0 }) : -1;
    const hereLevel = kid ? [...have].reverse().find((l) => bandOrder({ level: l, step: 0 }) <= usual) ?? have[0] : undefined;
    out.push(h("div", { class: "deep", style: "--area:" + safeColor(course.color) },
      h("div", { class: "levels" + (have.length > 6 ? " many" : "") },
        h("div", { class: "level soon" }, h("b", null, "🌌 " + LATER), h("div", { class: "muted" }, "🚧 Coming soon")),
        [...have].reverse().map((lv) => {
          const level = mine.filter((p) => p.level === lv);
          const here = !!kid && hereLevel === lv;
          const done = !!kid && level.length > 0 && got(level) === level.length;
          const target = treeRoute(course.id, lv);
          return h("a", { class: "level" + (done ? " done" : "") + (here ? " current" : ""), href: href(target), onclick: (e: MouseEvent) => { scrolled = null; linkClick(target)(e); } },
            here ? h("span", { class: "ship", "aria-hidden": "true" }, "🚀") : null,
            h("b", null, `${LEVEL_ICON[lv]} ${LEVEL_TITLE[lv]}`),
            h("div", { class: "muted" }, (level.some(hasActivity) ? count(level) + (kid ? " learned" : " skills") : "Coming soon") +
              (here ? ` · ${kid!.name}'s starting level` : "")),
            kid && level.length ? h("div", { class: "lane", "aria-hidden": "true" }, h("i", { style: `width:${percent(level)}%` })) : null,
            h("div", { class: "level-icons", "aria-hidden": "true" },
              level.map((p) => h("span", { class: statusOf(kid, p.skill.id) === "mastered" ? "on" : "" }, p.skill.icon))));
        })),
      launchPad()));
  }
  return out;
}
