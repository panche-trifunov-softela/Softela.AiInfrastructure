"use strict";

/**
 * `projects/Softela.SoccerManager.UI.json` — the conventions in its project
 * file were widened so the code-standard rules also see the files of an npm
 * workspace package in `packages/shared`, a folder the config names whether or
 * not it exists yet. This suite runs the real, shipped file through the rules
 * that read those conventions.
 *
 * Every case name starts with one of two words, so a reader knows what a
 * green result is worth. A "proof" case fails against the previous config
 * (`src/hooks/**`, `src/services/api/**`, `src/types/**`, no `sourceRoots`)
 * and passes against this one: it is the evidence that the change does
 * something. A "pin" case gives the same answer before and after: it guards
 * against the widening swallowing something it should not, and documents the
 * limits that remain.
 *
 * No `pathAliases` entry exists for the package, on purpose. An alias would
 * tie the config to the package's name, which no rule here needs, and it
 * would make `import-depth` start rewriting imports inside the package.
 */

const fs = require("fs");
const path = require("path");
const { evaluate } = require("../../core/engine");
const { globToRegex } = require("../../core/lib/project-resolver");
const { readJson } = require("../../core/lib/fs-safe");
const { suite } = require("../harness");
const { makeGit, makeOverrides } = require("./_ctx");

const anyRule = require("../../core/guards/no-explicit-any");
const apiBoundaryRule = require("../../core/guards/api-import-boundary");
const namingRule = require("../../core/guards/naming-standards");
const hookLocalityRule = require("../../core/guards/hook-locality");
const reuseRule = require("../../core/guards/reuse-before-new");
const importDepthRule = require("../../core/guards/import-depth");
const folderShapeRule = require("../../core/guards/component-folder-shape");
const viewLogicRule = require("../../core/guards/component-view-logic");
const colocatedTestsRule = require("../../core/guards/colocated-tests");

/**
 * The real, shipped `Softela.SoccerManager.UI.json`, loaded from disk rather
 * than restated here, so a case fails if someone reverts the file.
 */
const REAL_PROJECT = readJson(path.join(__dirname, "..", "..", "projects", "Softela.SoccerManager.UI.json"));

/** The `conventions` block exactly as the project file declares it. */
const CONVENTIONS = REAL_PROJECT.conventions;

/** A repository root that no case ever touches on disk. */
const REPO = "/repo";

/**
 * Builds a context around the real project exactly as given, so the engine's
 * own frontend-stack preset resolution applies and no hand-written fixture
 * conventions leak in.
 *
 * @param {object} partial Context fields for this case.
 * @returns {object} A frozen context.
 */
function realProjectCtx(partial) {
  return Object.freeze({
    event: "PreToolUse",
    agent: "claude",
    toolName: partial.toolName || "Write",
    input: {},
    command: "",
    filePath: partial.filePath || "",
    content: partial.content || "",
    resultingContent: null,
    cwd: partial.cwd || REPO,
    project: REAL_PROJECT,
    git: makeGit(partial.git),
    session: { model: "sonnet", effort: "high" },
    agentId: null,
    agentType: null,
    sessionId: null,
    modules: new Set(),
    overrides: makeOverrides({}),
    raw: {},
    readFile: () => null,
    statFile: () => null,
  });
}

/**
 * Runs one rule through the engine against the real project and returns the
 * whole decision.
 *
 * @param {object} rule The rule module under test.
 * @param {object} partial Context fields for this case.
 * @returns {object|null} The decision, or `null` when the rule stayed silent.
 */
function decisionReal(rule, partial) {
  return evaluate(realProjectCtx(partial), { rules: [rule] });
}

/**
 * Runs one rule through the engine against the real project and reports the
 * resulting action.
 *
 * @param {object} rule The rule module under test.
 * @param {object} partial Context fields for this case.
 * @returns {string} `"deny"`, `"ask"` or `"pass"`.
 */
function decideReal(rule, partial) {
  const result = decisionReal(rule, partial);
  return result ? result.action : "pass";
}

/**
 * Builds the context fields for a write of a repo-relative path, rooted at
 * the fixed fake repository.
 *
 * @param {string} rel The repo-relative path being written.
 * @param {string} content The file's content.
 * @returns {object} The context fields `decideReal` needs.
 */
function write(rel, content) {
  return { toolName: "Write", filePath: `${REPO}/${rel}`, content, git: { repoRoot: REPO } };
}

/**
 * Creates a disposable repository seeded with the given files, each holding
 * placeholder content.
 *
 * @param {() => string} tmpdir The suite's disposable-directory factory.
 * @param {string[]} files Repo-relative paths to create (POSIX-separated).
 * @returns {string} The repository root.
 */
function seededRepo(tmpdir, files) {
  const repoRoot = tmpdir();
  for (const rel of files) {
    const abs = path.join(repoRoot, ...rel.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, "// placeholder\n");
  }
  return repoRoot;
}

/**
 * Builds the context fields for a write inside a disposable repository.
 *
 * @param {string} repoRoot The disposable repository's root.
 * @param {string} rel The repo-relative path being written.
 * @param {string} content The file's content.
 * @returns {object} The context fields `decideReal` needs.
 */
function writeIn(repoRoot, rel, content) {
  return { toolName: "Write", filePath: path.join(repoRoot, ...rel.split("/")), content, git: { repoRoot } };
}

/** The component a package hook is mistaken for in the hook-locality cases. */
const WEB_COMPONENT = "src/components/MatchTable/MatchTable.tsx";

/** A view in the web app, which may not reach the API layer directly. */
const VIEW = "src/components/Foo/Foo.tsx";

/** What a hook's own file is called, so the rule exempts it. */
const VIEW_HOOK = "src/components/Foo/useFoo.ts";

suite("guards/project-soccer-manager-ui", ({ test, eq, ok, deepEq, tmpdir }) => {
  // --- proof: the rules now see the package's files ------------------------

  test("proof: no-explicit-any denies a new any in the package's contract types", () => {
    eq(
      decideReal(anyRule, write("packages/shared/src/types/match.ts", "export type Match = { id: any };\n")),
      "deny",
    );
  });

  test("proof: no-explicit-any denies a Windows-spelled path into the package's contract types", () => {
    eq(
      decideReal(anyRule, {
        toolName: "Write",
        filePath: "C:\\repo\\packages\\shared\\src\\types\\match.ts",
        content: "export type Match = { id: any };\n",
        git: { repoRoot: "C:\\repo" },
      }),
      "deny",
    );
  });

  // The package's name is the package's own business; the rule reads only the
  // text of the specifier, so any scope or none must be refused alike.
  for (const specifier of [
    "@softela/shared/services/api/matches",
    "@acme/core/services/api/matches",
    "shared-lib/services/api/matches",
  ]) {
    test(`proof: api-import-boundary denies a view importing "${specifier}"`, () => {
      eq(decideReal(apiBoundaryRule, write(VIEW, `import { getMatches } from "${specifier}";\n`)), "deny");
    });
  }

  test("proof: api-import-boundary denies a view importing the package's API layer by a relative path", () => {
    eq(
      decideReal(
        apiBoundaryRule,
        write(VIEW, 'import { getMatches } from "../../../packages/shared/src/services/api/matches";\n'),
      ),
      "deny",
    );
  });

  test("proof: naming-standards denies a camelCase /api/ segment in the package's API layer", () => {
    const result = decisionReal(
      namingRule,
      write("packages/shared/src/services/api/matches.ts", "export const list = () => fetch('/api/matchList');\n"),
    );
    ok(result, "naming-standards should decide");
    eq(result.action, "deny");
    ok(result.fix.includes("match_list"), `fix should name the snake_case segment, got: ${result.fix}`);
  });

  test("proof: hook-locality denies a package hook named after an existing web component", () => {
    const repoRoot = seededRepo(tmpdir, [WEB_COMPONENT]);
    eq(
      decideReal(
        hookLocalityRule,
        writeIn(repoRoot, "packages/shared/src/hooks/useMatchTable.ts", "export function useMatchTable() {}\n"),
      ),
      "deny",
    );
  });

  // `reuse-before-new` is advisory: the engine reports `ask`, and the host
  // decides how loudly to surface it, so `deny` must never be expected here.
  test("proof: reuse-before-new asks when a new web util near-duplicates a file in the package", () => {
    const repoRoot = seededRepo(tmpdir, ["packages/shared/src/utils/formatMoney.ts"]);
    eq(
      decideReal(
        reuseRule,
        writeIn(repoRoot, "src/utils/formatMoneys.ts", "export function formatMoneys() {}\n"),
      ),
      "ask",
    );
  });

  // --- proof and pin: what the three widened globs match -------------------

  // The globs are read from the loaded config, never written here, so this
  // table tests the file and not the glob compiler: reverting the config
  // fails it. A "proof" entry is one the previous globs did not match.
  const GLOB_CASES = [
    { key: "contractTypes", path: "src/types/a.ts", matches: true, proof: false },
    { key: "contractTypes", path: "packages/shared/src/types/a.ts", matches: true, proof: true },
    { key: "contractTypes", path: "packages/shared/src/typesX/a.ts", matches: false, proof: false },
    { key: "contractTypes", path: "src/components/X/types/a.ts", matches: false, proof: false },
    { key: "sharedHooks", path: "src/hooks/a.ts", matches: true, proof: false },
    { key: "sharedHooks", path: "packages/shared/src/hooks/a.ts", matches: true, proof: true },
    { key: "sharedHooks", path: "src/components/X/hooks/a.ts", matches: false, proof: false },
    { key: "apiLayer", path: "src/services/api/a.ts", matches: true, proof: false },
    { key: "apiLayer", path: "packages/shared/src/services/api/a.ts", matches: true, proof: true },
    { key: "apiLayer", path: "@softela/shared/services/api/matches", matches: true, proof: true },
    { key: "apiLayer", path: "@softela/shared/api/matches", matches: false, proof: false },
    { key: "apiLayer", path: "@softela/shared/services/api", matches: false, proof: false },
  ];

  for (const c of GLOB_CASES) {
    const verb = c.matches ? "matches" : "does not match";
    test(`${c.proof ? "proof" : "pin"}: conventions.${c.key} ${verb} "${c.path}"`, () => {
      const re = globToRegex(CONVENTIONS[c.key]);
      ok(re, `conventions.${c.key} should compile to a regex`);
      eq(re.test(c.path), c.matches);
    });
  }

  // --- pin: the web app's own paths keep their answers ---------------------

  test("pin: no-explicit-any still denies a new any in the web app's contract types", () => {
    eq(decideReal(anyRule, write("src/types/match.ts", "export type Match = { id: any };\n")), "deny");
  });

  test("pin: no-explicit-any passes an any outside the contract paths", () => {
    eq(decideReal(anyRule, write("packages/shared/src/utils/money.ts", "export const m = (x: any) => x;\n")), "pass");
    eq(decideReal(anyRule, write("src/components/Foo/types.ts", "export type Props = { id: any };\n")), "pass");
  });

  test("pin: api-import-boundary passes a component's own hook importing the package's API layer", () => {
    eq(
      decideReal(apiBoundaryRule, write(VIEW_HOOK, 'import { getMatches } from "@softela/shared/services/api/matches";\n')),
      "pass",
    );
  });

  test("pin: api-import-boundary passes a view importing a non-API package subpath", () => {
    eq(decideReal(apiBoundaryRule, write(VIEW, 'import { money } from "@softela/shared/utils/money";\n')), "pass");
  });

  test("pin: api-import-boundary passes a type-only import of the package's API layer", () => {
    eq(
      decideReal(
        apiBoundaryRule,
        write(VIEW, 'import type { Match } from "@softela/shared/services/api/matches";\n'),
      ),
      "pass",
    );
  });

  // A documented blind spot, not an endorsement: the rule tests the text of
  // the specifier against the API-layer glob and never opens the package, so
  // an import of the package's root barrel carries no `services/api/` in it
  // and is not seen. The package therefore has to expose its API layer under
  // `<name>/services/api/<file>` (an `exports` entry per file), or a view can
  // reach the API layer through the barrel without this rule noticing.
  test("pin: api-import-boundary does not see an import of the package's root barrel", () => {
    eq(decideReal(apiBoundaryRule, write(VIEW, 'import { getMatches } from "@softela/shared";\n')), "pass");
  });

  test("pin: hook-locality passes a package hook with no matching component", () => {
    const repoRoot = seededRepo(tmpdir, [WEB_COMPONENT]);
    eq(
      decideReal(hookLocalityRule, writeIn(repoRoot, "packages/shared/src/hooks/useThing.ts", "export function useThing() {}\n")),
      "pass",
    );
  });

  test("pin: hook-locality still denies a src/hooks hook named after a component", () => {
    const repoRoot = seededRepo(tmpdir, [WEB_COMPONENT]);
    eq(
      decideReal(hookLocalityRule, writeIn(repoRoot, "src/hooks/useMatchTable.ts", "export function useMatchTable() {}\n")),
      "deny",
    );
  });

  test("pin: hook-locality does not treat a component-local hooks folder as the shared root", () => {
    const repoRoot = seededRepo(tmpdir, ["src/components/Foo/Foo.tsx"]);
    eq(
      decideReal(hookLocalityRule, writeIn(repoRoot, "src/components/Foo/hooks/useFoo.ts", "export function useFoo() {}\n")),
      "pass",
    );
  });

  // The package gets no alias, so a deep relative import inside it is left
  // alone; an alias would make `import-depth` start rewriting imports there.
  test("pin: import-depth passes a deep relative import inside the package", () => {
    eq(
      decideReal(
        importDepthRule,
        write("packages/shared/src/a/b/c/d/x.ts", 'import { money } from "../../../../utils/money";\n'),
      ),
      "pass",
    );
  });

  test("pin: the config still declares only the @ alias", () => {
    deepEq(CONVENTIONS.pathAliases, { "@": "src" });
  });

  test("pin: import-depth still denies a deep relative import in src/components", () => {
    const result = decisionReal(
      importDepthRule,
      write("src/components/Settings/Account/Profile/Add.tsx", 'import { foo } from "../../../../utils/foo";\n'),
    );
    ok(result, "import-depth should decide");
    eq(result.action, "deny");
    ok(result.fix.includes('"@/utils/foo"'), `fix should name the aliased form, got: ${result.fix}`);
  });

  // The component rules are scoped by `componentFolders`, which the change
  // leaves alone, so the package is not held to the web app's folder shapes.
  test("pin: component-folder-shape does not evaluate the package", () => {
    // Placed in a `components` folder on purpose: only a widened
    // `componentFolders` would make the rule look at it.
    eq(decideReal(folderShapeRule, write("packages/shared/src/components/Foo.tsx", "export const Foo = 1;\n")), "pass");
  });

  test("pin: component-view-logic does not evaluate a stateful component in the package", () => {
    const content =
      'import { useState } from "react";\nexport function Stateful() {\n  const [a] = useState(0);\n  return <span>{a}</span>;\n}\n';
    eq(decideReal(viewLogicRule, write("packages/shared/src/components/Stateful.tsx", content)), "pass");
  });

  test("pin: colocated-tests denies a spec outside __tests__ in the package", () => {
    eq(decideReal(colocatedTestsRule, write("packages/shared/src/utils/money.spec.ts", "it('adds', () => {});\n")), "deny");
  });

  test("pin: reuse-before-new still asks for a near-duplicate under src with the new source roots", () => {
    const repoRoot = seededRepo(tmpdir, ["src/utils/formatMoney.ts"]);
    eq(
      decideReal(reuseRule, writeIn(repoRoot, "src/utils/formatMoneys.ts", "export function formatMoneys() {}\n")),
      "ask",
    );
  });

  // The "." root keeps root-level files in the duplicate scan. Narrowing the
  // roots to ["src", "packages/shared/src"] would silently drop them.
  test('pin: reuse-before-new still asks for a near-duplicate outside src (the "." root is kept)', () => {
    const repoRoot = seededRepo(tmpdir, ["scripts/formatMoney.ts"]);
    eq(
      decideReal(reuseRule, writeIn(repoRoot, "src/utils/formatMoneys.ts", "export function formatMoneys() {}\n")),
      "ask",
    );
  });

  // --- proof: the config may land before the package folder exists ---------
  //
  // `sourceRoots` names `packages/shared/src`, a folder that may not exist in
  // the repository the config is applied to. The engine skips a rule that
  // throws, so a thrown error would show up here as a "pass" where a "deny"
  // is expected. The previous config had no `sourceRoots` at all, which is
  // why this case is a proof and not a pin.
  test("proof: with the package folder missing, the web app's answers are unchanged and nothing throws", () => {
    const repoRoot = seededRepo(tmpdir, [WEB_COMPONENT]);
    ok(Array.isArray(CONVENTIONS.sourceRoots), "conventions.sourceRoots must be declared");
    const missingRoots = CONVENTIONS.sourceRoots.filter((r) => !fs.existsSync(path.join(repoRoot, r)));
    deepEq(missingRoots, ["packages/shared/src"]);

    eq(decideReal(anyRule, writeIn(repoRoot, "src/types/match.ts", "export type Match = { id: any };\n")), "deny");
    eq(
      decideReal(hookLocalityRule, writeIn(repoRoot, "src/hooks/useMatchTable.ts", "export function useMatchTable() {}\n")),
      "deny",
    );
    eq(
      decideReal(
        importDepthRule,
        writeIn(
          repoRoot,
          "src/components/Settings/Account/Profile/Add.tsx",
          'import { foo } from "../../../../utils/foo";\n',
        ),
      ),
      "deny",
    );
  });
});
