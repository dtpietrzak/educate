import test from "node:test";
import assert from "node:assert/strict";
import { formatRoute, isTeacherRoute, parseRoute, routeTitle, withSkill, type Route } from "../src/app/router.ts";

test("parseRoute and formatRoute round-trip all screens and sub-views", () => {
  const cases: [Route, string][] = [
    [{ screen: "kids" }, "/kids"],
    [{ screen: "kids", kidId: "k1", skillId: "s1", docId: "d1" }, "/kids?kid=k1&skill=s1&doc=d1"],
    [{ screen: "week" }, "/week"],
    [{ screen: "week", kidId: "k1", day: "2026-12-14" }, "/week?kid=k1&day=2026-12-14"],
    [{ screen: "week", kidId: "k1", day: "2026-12-14", skillId: "s2", docId: "d1" }, "/week?kid=k1&day=2026-12-14&skill=s2&doc=d1"],
    [{ screen: "trees" }, "/trees"],
    [{ screen: "trees", kidId: "k1", areaId: "prek-math" }, "/trees/prek-math?kid=k1"],
    [{ screen: "trees", kidId: "k1", areaId: "prek-math", level: "age4" }, "/trees/prek-math/age4?kid=k1"],
    [{ screen: "trees", areaId: "prek-math", level: "g3", skillId: "count-5" }, "/trees/prek-math/g3?skill=count-5"],
    [{ screen: "forecast" }, "/forecast"],
    [{ screen: "forecast", kidId: "k2" }, "/forecast?kid=k2"],
    [{ screen: "editor" }, "/editor"],
    [{ screen: "editor", curriculumId: "educate-prek" }, "/editor/educate-prek"],
    [{ screen: "editor", kidId: "k1", curriculumId: "educate-prek", areaId: "prek-move" }, "/editor/educate-prek/prek-move?kid=k1"],
    [{ screen: "editor", curriculumId: "educate-prek", areaId: "prek-move", skillId: "hop" }, "/editor/educate-prek/prek-move?skill=hop"],
    [{ screen: "settings" }, "/settings"],
    [{ screen: "classroom", roomId: "room-1" }, "/classroom/room-1"],
    [{ screen: "kid", kidId: "k1" }, "/kid/k1"],
    [{ screen: "kid", kidId: "k1", skillId: "s1" }, "/kid/k1/lesson/s1"],
    [{ screen: "storage", mode: "choose" }, "/storage"],
    [{ screen: "storage", mode: "custom" }, "/storage/custom"],
    [{ screen: "storage", mode: "setup" }, "/storage/setup"],
    [{ screen: "storage", mode: "connect" }, "/storage/connect"],
  ];

  for (const [route, expectedUrl] of cases) {
    const url = formatRoute(route);
    assert.equal(url, expectedUrl);
    const [pathname, search = ""] = url.split("?");
    assert.deepEqual(parseRoute(pathname, search ? "?" + search : ""), route);
  }
});

test("parseRoute handles root, trailing slashes, unknown paths, and invalid params safely", () => {
  assert.deepEqual(parseRoute("/"), { screen: "kids" });
  assert.deepEqual(parseRoute("/settings/"), { screen: "settings" });
  assert.deepEqual(parseRoute("/does-not-exist/abc"), { screen: "kids" });
  assert.deepEqual(parseRoute("/classroom"), { screen: "kids" });
  assert.deepEqual(parseRoute("/kid"), { screen: "kids" });
  assert.deepEqual(parseRoute("/trees/prek-math/99"), { screen: "trees", areaId: "prek-math" });
  // Links made when levels were ages still open: 3, 4 and 5 are Pre-K.
  assert.deepEqual(parseRoute("/trees/prek-math/4"), { screen: "trees", areaId: "prek-math", level: "age4" });
  assert.deepEqual(parseRoute("/trees/prek-math/3"), { screen: "trees", areaId: "prek-math", level: "age3" });
  assert.deepEqual(parseRoute("/trees/prek-math/prek"), { screen: "trees", areaId: "prek-math", level: "age3" }, "links from the one-Pre-K-level days");
  assert.deepEqual(parseRoute("/trees/prek-math/g12"), { screen: "trees", areaId: "prek-math", level: "g12" });
  assert.deepEqual(parseRoute("/trees/prek-math/g13"), { screen: "trees", areaId: "prek-math" });
  assert.deepEqual(parseRoute("/week", "?day=not-a-date"), { screen: "week" });
  assert.deepEqual(parseRoute("/kids", "?doc=orphan-doc-without-skill"), { screen: "kids" });
  assert.deepEqual(parseRoute("/storage/unknown"), { screen: "storage", mode: "choose" });
});

test("parseRoute and formatRoute encode and decode special characters in IDs", () => {
  const route: Route = { screen: "classroom", roomId: "room/with spaces & %20" };
  const url = formatRoute(route);
  assert.equal(url, "/classroom/room%2Fwith%20spaces%20%26%20%2520");
  assert.deepEqual(parseRoute(url), route);
  // Malformed percent-encoding doesn't throw.
  assert.deepEqual(parseRoute("/classroom/%E0%A4%A"), { screen: "classroom", roomId: "%E0%A4%A" });
});

test("withSkill attaches and clears skill modal query params", () => {
  const base: Route = { screen: "trees", kidId: "k1", areaId: "prek-math", level: "g3" };
  const opened = withSkill(base, "s1", "d1");
  assert.deepEqual(opened, { screen: "trees", kidId: "k1", areaId: "prek-math", level: "g3", skillId: "s1", docId: "d1" });
  assert.deepEqual(withSkill(opened, undefined), base);

  const kidsOpened = withSkill({ screen: "kids" }, "s1", "d1", "k1");
  assert.deepEqual(kidsOpened, { screen: "kids", kidId: "k1", skillId: "s1", docId: "d1" });
  assert.deepEqual(withSkill(kidsOpened, undefined), { screen: "kids" });

  // Non-skill routes pass through unchanged.
  const settings: Route = { screen: "settings" };
  assert.deepEqual(withSkill(settings, "s1"), settings);
});

test("isTeacherRoute and routeTitle classify routes properly", () => {
  assert.equal(isTeacherRoute({ screen: "kids" }), true);
  assert.equal(isTeacherRoute({ screen: "trees", areaId: "a" }), true);
  assert.equal(isTeacherRoute({ screen: "classroom", roomId: "r1" }), true);
  assert.equal(isTeacherRoute({ screen: "kid", kidId: "k1" }), false);
  assert.equal(isTeacherRoute({ screen: "storage", mode: "choose" }), false);

  assert.equal(routeTitle({ screen: "classroom", roomId: "r1" }, { room: "Morning group" }), "Morning group · Educate");
  assert.equal(routeTitle({ screen: "kid", kidId: "k1" }, { kid: "Ada" }), "Ada · Educate");
  assert.equal(routeTitle({ screen: "trees" }), "Trees · Educate");
  assert.equal(routeTitle({ screen: "storage", mode: "connect" }), "Connect device · Educate");
});
