"use strict";

/**
 * `projects/Softela.SoccerManager.Mobile.json` — the project file of the
 * Expo / React Native repository that consumes the shared package. This suite
 * runs the real, shipped file through the rules that read it.
 *
 * Every case name starts with one of two words, so a reader knows what a
 * green result is worth. A "proof" case fails when the file is taken away
 * (the answer without it is the `_default` layer plus the frontend preset, or
 * the answer the preset's own conventions would give) and passes with it: it
 * is the evidence that the file does something. A "pin" case gives the same
 * answer either way: it guards against the file swallowing something it
 * should not, and documents the limits that remain.
 *
 * The screens folder and the route files are the choices worth a case of
 * their own. `src/screens` is in `componentFolders`, so a screen is held to
 * the component rules; `src/app` is not, because expo-router file names
 * (`_layout`, `[id]`, `+not-found`, `(tabs)`) are not component names.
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
const hookLocalityRule = require("../../core/guards/hook-locality");
const reuseRule = require("../../core/guards/reuse-before-new");
const importDepthRule = require("../../core/guards/import-depth");
const folderShapeRule = require("../../core/guards/component-folder-shape");
const viewLogicRule = require("../../core/guards/component-view-logic");
const typesFileRule = require("../../core/guards/component-types-file");
const barrelRule = require("../../core/guards/barrel-exports-only");
const colocatedTestsRule = require("../../core/guards/colocated-tests");
const protectedPathsRule = require("../../core/guards/protected-paths");
const forbiddenCommandsRule = require("../../core/guards/forbidden-commands");
const branchNamingRule = require("../../core/guards/branch-naming");

const PROJECTS_DIR = path.join(__dirname, "..", "..", "projects");

/**
 * The real, shipped `Softela.SoccerManager.Mobile.json`, loaded from disk
 * rather than restated here, so a case fails if someone reverts the file.
 */
const REAL_PROJECT = readJson(path.join(PROJECTS_DIR, "Softela.SoccerManager.Mobile.json"));

/** The `_default` layer, which every project file is merged on top of. */
const DEFAULT_PROJECT = readJson(path.join(PROJECTS_DIR, "_default.json"));

/** The `conventions` block exactly as the project file declares it. */
const CONVENTIONS = REAL_PROJECT.conventions;

/** A repository root that no case ever touches on disk. */
const REPO = "/repo";

/** The installed shared package's folder, as `conventions.sourceRoots` names it. */
const PACKAGE_SRC = "node_modules/@panche-trifunov-softela/sm-shared/src";

/** The package's own specifier prefix, for a view importing its API layer. */
const PACKAGE = "@acme/shared";

/**
 * Builds a context around a project exactly as given, so the engine's own
 * default layer and frontend-stack preset resolution apply and no
 * hand-written fixture conventions leak in.
 *
 * @param {object} partial Context fields for this case; `project` replaces
 * the real Mobile project, `command` and `toolName` build a shell call.
 * @returns {object} A frozen context.
 */
function projectCtx(partial) {
  return Object.freeze({
    event: "PreToolUse",
    agent: "claude",
    toolName: partial.toolName || "Write",
    input: {},
    command: partial.command || "",
    filePath: partial.filePath || "",
    content: partial.content || "",
    resultingContent: null,
    cwd: partial.cwd || REPO,
    project: partial.project || REAL_PROJECT,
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
 * Runs one rule through the engine and returns the whole decision.
 *
 * @param {object} rule The rule module under test.
 * @param {object} partial Context fields for this case.
 * @returns {object|null} The decision, or `null` when the rule stayed silent.
 */
function decisionOf(rule, partial) {
  return evaluate(projectCtx(partial), { rules: [rule] });
}

/**
 * Runs one rule through the engine and reports the resulting action.
 *
 * @param {object} rule The rule module under test.
 * @param {object} partial Context fields for this case.
 * @returns {string} `"deny"`, `"ask"` or `"pass"`.
 */
function decide(rule, partial) {
  const result = decisionOf(rule, partial);
  return result ? result.action : "pass";
}

/**
 * Builds the context fields for a write of a repo-relative path, rooted at
 * the fixed fake repository.
 *
 * @param {string} rel The repo-relative path being written.
 * @param {string} content The file's content.
 * @returns {object} The context fields `decide` needs.
 */
function write(rel, content) {
  return { toolName: "Write", filePath: `${REPO}/${rel}`, content, git: { repoRoot: REPO } };
}

/**
 * Builds the context fields for a shell command run from the fixed fake
 * repository.
 *
 * @param {string} command The command line.
 * @returns {object} The context fields `decide` needs.
 */
function shell(command) {
  return { toolName: "Bash", command, git: { repoRoot: REPO } };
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
 * @returns {object} The context fields `decide` needs.
 */
function writeIn(repoRoot, rel, content) {
  return { toolName: "Write", filePath: path.join(repoRoot, ...rel.split("/")), content, git: { repoRoot } };
}

/** A screen's view, which may not reach the API layer directly. */
const SCREEN = "src/screens/Home/Home.tsx";

/** A shared component's view, held to the same rules as a screen. */
const VIEW = "src/components/Foo/Foo.tsx";

/** What a screen's own hook is called, so the rule exempts it. */
const SCREEN_HOOK = "src/screens/Home/useHome.ts";

/** A view with local state, which belongs in the folder's hook. */
const STATEFUL_VIEW =
  'import { useState } from "react";\nexport function Stateful() {\n  const [a] = useState(0);\n  return <span>{a}</span>;\n}\n';

/** The routes an expo-router app holds, none of which is a component name. */
const ROUTE_FILES = [
  "src/app/_layout.tsx",
  "src/app/index.tsx",
  "src/app/(tabs)/squad.tsx",
  "src/app/player/[id].tsx",
  "src/app/+not-found.tsx",
];

suite("guards/project-soccer-manager-mobile", ({ test, eq, ok, deepEq, tmpdir }) => {
  // --- proof: the screens are held to the component rules ------------------

  for (const rel of [SCREEN, VIEW]) {
    test(`proof: api-import-boundary denies ${rel} importing the package's API layer`, () => {
      for (const specifier of [`${PACKAGE}/services/api/seasonApi`, `${PACKAGE}/services/api/index`, "@/services/api/seasonApi"]) {
        eq(decide(apiBoundaryRule, write(rel, `import { getSeason } from "${specifier}";\n`)), "deny", specifier);
      }
    });

    test(`proof: import-depth denies a four-folder climb from ${rel}, naming the aliased form`, () => {
      const result = decisionOf(importDepthRule, write(rel.replace(/\/[^/]+$/, "/a/b/Deep.tsx"), 'import { f } from "../../../../utils/f";\n'));
      ok(result, "import-depth should decide");
      eq(result.action, "deny");
      ok(result.fix.includes('"@/utils/f"'), `fix should name the aliased form, got: ${result.fix}`);
    });
  }

  test("proof: import-depth denies a three-folder climb from a screen to the root assets folder, naming @/assets", () => {
    const result = decisionOf(importDepthRule, write(SCREEN, 'import icon from "../../../assets/images/icon.png";\n'));
    ok(result, "import-depth should decide");
    eq(result.action, "deny");
    ok(result.fix.includes('"@/assets/images/icon.png"'), `fix should name the @/assets form, got: ${result.fix}`);
  });

  test("proof: component-view-logic denies local state in a screen's view", () => {
    eq(decide(viewLogicRule, write("src/screens/Stateful/Stateful.tsx", STATEFUL_VIEW)), "deny");
  });

  test("proof: component-folder-shape denies a flat screen file outside its own folder", () => {
    eq(decide(folderShapeRule, write("src/screens/Settings.tsx", "export const Settings = 1;\n")), "deny");
  });

  test("proof: component-types-file denies an inline interface in a screen's view", () => {
    eq(decide(typesFileRule, write(SCREEN, "interface Props { id: string }\nexport function Home(p: Props) { return null; }\n")), "deny");
  });

  test("proof: barrel-exports-only denies logic in a screen folder's index", () => {
    eq(decide(barrelRule, write("src/screens/Home/index.ts", "export const x = compute();\n")), "deny");
  });

  test("proof: hook-locality denies a src/hooks hook named after an existing screen", () => {
    const repoRoot = seededRepo(tmpdir, [SCREEN]);
    eq(decide(hookLocalityRule, writeIn(repoRoot, "src/hooks/useHome.ts", "export function useHome() {}\n")), "deny");
  });

  // --- proof: the installed shared package is searched for duplicates ------

  // `reuse-before-new` is advisory: the engine reports `ask`, and the host
  // decides how loudly to surface it, so `deny` must never be expected here.
  test("proof: reuse-before-new asks when a new util near-duplicates a file in the installed package", () => {
    const repoRoot = seededRepo(tmpdir, [`${PACKAGE_SRC}/utils/formatEuros.ts`]);
    eq(decide(reuseRule, writeIn(repoRoot, "src/utils/formatEuro.ts", "export function formatEuro() {}\n")), "ask");
  });

  test("proof: reuse-before-new asks when a new hook near-duplicates a hook in the installed package", () => {
    const repoRoot = seededRepo(tmpdir, [`${PACKAGE_SRC}/hooks/useSeasonPick.ts`]);
    eq(decide(reuseRule, writeIn(repoRoot, "src/hooks/useSeasonPicks.ts", "export function useSeasonPicks() {}\n")), "ask");
  });

  // The package folder is absent in a clone that has not run `npm ci` yet.
  // The engine skips a rule that throws, so a thrown error would show up here
  // as a "pass" where a "deny" is expected.
  test("proof: with the package folder missing, the app's own answers are unchanged and nothing throws", () => {
    const repoRoot = seededRepo(tmpdir, [SCREEN]);
    ok(Array.isArray(CONVENTIONS.sourceRoots), "conventions.sourceRoots must be declared");
    const missingRoots = CONVENTIONS.sourceRoots.filter((r) => !fs.existsSync(path.join(repoRoot, r)));
    deepEq(missingRoots, [PACKAGE_SRC]);

    eq(decide(anyRule, writeIn(repoRoot, "src/types/player.ts", "export type Player = { id: any };\n")), "deny");
    eq(decide(hookLocalityRule, writeIn(repoRoot, "src/hooks/useHome.ts", "export function useHome() {}\n")), "deny");
  });

  // --- proof: signing and Firebase files, and the store commands, ask ------

  for (const rel of [
    "android/app/upload.jks",
    "release.keystore",
    "ios/dist.p12",
    "keys/AuthKey_ABC123.p8",
    "ios/app.mobileprovision",
    "keys/play-service-account.json",
    "google-services.json",
    "android/app/google-services.json",
    "GoogleService-Info.plist",
    "ios/Squad/GoogleService-Info.plist",
  ]) {
    test(`proof: protected-paths asks before ${rel} is written`, () => {
      const result = decisionOf(protectedPathsRule, write(rel, "{}\n"));
      ok(result, "protected-paths should decide");
      eq(result.action, "ask");
    });
  }

  test("proof: protected-paths asks for a Windows-spelled path to a keystore and to a Firebase file", () => {
    for (const rel of ["android\\app\\upload.jks", "android\\app\\google-services.json", "ios\\GoogleService-Info.plist"]) {
      eq(
        decide(protectedPathsRule, { toolName: "Write", filePath: `C:\\repo\\${rel}`, content: "{}\n", git: { repoRoot: "C:\\repo" } }),
        "ask",
        rel,
      );
    }
  });

  for (const command of [
    "eas build -p android",
    "npx --yes eas-cli@latest submit",
    "eas update --branch x",
    "eas update:rollback",
    "./node_modules/.bin/eas build",
  ]) {
    test(`proof: forbidden-commands asks before "${command}"`, () => {
      eq(decide(forbiddenCommandsRule, shell(command)), "ask");
    });
  }

  // --- proof: branch names -------------------------------------------------

  // The `_default` pattern requires digits, so the short names the team
  // prefers ask there; this file's own pattern accepts them.
  for (const command of ["git checkout -b feature/short-description", "git switch -c fix/login"]) {
    test(`proof: branch-naming passes "${command}" where the default layer asks`, () => {
      eq(decide(branchNamingRule, { ...shell(command), project: DEFAULT_PROJECT }), "ask");
      eq(decide(branchNamingRule, shell(command)), "pass");
    });
  }

  // --- proof and pin: what the globs and aliases match ---------------------

  // The globs are read from the loaded config, never written here, so this
  // table tests the file and not the glob compiler: reverting the config
  // fails it. A "proof" entry is one the preset's own glob does not match.
  const GLOB_CASES = [
    { key: "componentFolders", path: "src/components/Foo/Foo.tsx", matches: true, proof: false },
    { key: "componentFolders", path: "src/screens/Home/Home.tsx", matches: true, proof: true },
    { key: "componentFolders", path: "src/app/_layout.tsx", matches: false, proof: false },
    { key: "componentFolders", path: "src/app/(tabs)/squad.tsx", matches: false, proof: false },
    { key: "sharedHooks", path: "src/hooks/useThing.ts", matches: true, proof: false },
    { key: "sharedHooks", path: "src/screens/Home/hooks/useThing.ts", matches: false, proof: false },
    { key: "apiLayer", path: "src/services/api/a.ts", matches: true, proof: false },
    { key: "apiLayer", path: `${PACKAGE}/services/api/seasonApi`, matches: true, proof: true },
    { key: "apiLayer", path: "@/services/api/seasonApi", matches: true, proof: true },
    { key: "apiLayer", path: `${PACKAGE}/services/api`, matches: false, proof: false },
    { key: "contractTypes", path: "src/types/player.ts", matches: true, proof: false },
    { key: "contractTypes", path: "src/screens/Home/types.ts", matches: false, proof: false },
  ];

  for (const c of GLOB_CASES) {
    const verb = c.matches ? "matches" : "does not match";
    test(`${c.proof ? "proof" : "pin"}: conventions.${c.key} ${verb} "${c.path}"`, () => {
      const re = globToRegex(CONVENTIONS[c.key]);
      ok(re, `conventions.${c.key} should compile to a regex`);
      eq(re.test(c.path), c.matches);
    });
  }

  // --- pin: route files are not judged as components -----------------------

  for (const rel of ROUTE_FILES) {
    test(`pin: no component rule judges the route file ${rel}`, () => {
      const content = 'import { useState } from "react";\nexport default function Route() {\n  const [a] = useState(0);\n  return null;\n}\n';
      for (const rule of [viewLogicRule, folderShapeRule, typesFileRule, barrelRule, apiBoundaryRule]) {
        eq(decide(rule, write(rel, content)), "pass", `${rule.id} on ${rel}`);
      }
    });
  }

  test("pin: a route importing the package's API layer passes, a documented gap while routes stay thin", () => {
    eq(decide(apiBoundaryRule, write("src/app/(tabs)/squad.tsx", `import { getSquad } from "${PACKAGE}/services/api/squadApi";\n`)), "pass");
  });

  // --- pin: the component tree is still guarded the way it was -------------

  test("pin: component-folder-shape still denies a flat component", () => {
    eq(decide(folderShapeRule, write("src/components/Badge.tsx", "export const Badge = 1;\n")), "deny");
  });

  test("pin: component-view-logic still denies local state in a shared component's view", () => {
    eq(decide(viewLogicRule, write("src/components/Stateful/Stateful.tsx", STATEFUL_VIEW)), "deny");
  });

  test("pin: no-explicit-any still denies a new any in the app's contract types", () => {
    eq(decide(anyRule, write("src/types/player.ts", "export type Player = { id: any };\n")), "deny");
  });

  test("pin: no-explicit-any passes an any outside the contract paths", () => {
    eq(decide(anyRule, write("src/utils/money.ts", "export const m = (x: any) => x;\n")), "pass");
  });

  test("pin: colocated-tests denies a test beside its screen, in src/app and in src/components, and passes one in __tests__", () => {
    for (const rel of ["src/screens/Home/Home.test.tsx", "src/app/Home.test.tsx", "src/components/Foo/Foo.test.tsx"]) {
      eq(decide(colocatedTestsRule, write(rel, "it('works', () => {});\n")), "deny", rel);
    }
    eq(decide(colocatedTestsRule, write("src/screens/Home/__tests__/Home.test.tsx", "it('works', () => {});\n")), "pass");
  });

  test("pin: api-import-boundary passes a screen's own hook importing the package's API layer", () => {
    eq(decide(apiBoundaryRule, write(SCREEN_HOOK, `import { getSeason } from "${PACKAGE}/services/api/seasonApi";\n`)), "pass");
  });

  test("pin: api-import-boundary passes a type-only import of the package's API layer", () => {
    eq(decide(apiBoundaryRule, write(SCREEN, `import type { Season } from "${PACKAGE}/services/api/index";\n`)), "pass");
  });

  test("pin: api-import-boundary passes a view importing a non-API package subpath", () => {
    eq(decide(apiBoundaryRule, write(SCREEN, `import { money } from "${PACKAGE}/utils/money";\n`)), "pass");
  });

  // A documented blind spot, not an endorsement: the rule tests the text of
  // the specifier against the API-layer glob, so the package's root barrel and
  // a specifier with no file after `services/api` carry nothing to match.
  test("pin: api-import-boundary does not see an import of the package's root barrel or of its API folder with no file", () => {
    eq(decide(apiBoundaryRule, write(SCREEN, `import { getSeason } from "${PACKAGE}";\n`)), "pass");
    eq(decide(apiBoundaryRule, write(SCREEN, `import { getSeason } from "${PACKAGE}/services/api";\n`)), "pass");
  });

  test("pin: hook-locality passes a hook inside its own screen folder and a shared hook with no matching screen", () => {
    const repoRoot = seededRepo(tmpdir, [SCREEN]);
    eq(decide(hookLocalityRule, writeIn(repoRoot, SCREEN_HOOK, "export function useHome() {}\n")), "pass");
    eq(decide(hookLocalityRule, writeIn(repoRoot, "src/hooks/useDebounce.ts", "export function useDebounce() {}\n")), "pass");
  });

  test("pin: a component-shaped folder inside the installed package does not make a src/hooks hook a violation", () => {
    const repoRoot = seededRepo(tmpdir, [`${PACKAGE_SRC}/components/Foo/Foo.tsx`]);
    eq(decide(hookLocalityRule, writeIn(repoRoot, "src/hooks/useFoo.ts", "export function useFoo() {}\n")), "pass");
  });

  test("pin: import-depth passes a two-folder climb and an aliased import", () => {
    eq(decide(importDepthRule, write("src/screens/Home/a/Deep.tsx", 'import { f } from "../../utils/f";\n')), "pass");
    eq(decide(importDepthRule, write(SCREEN, 'import icon from "@/assets/images/icon.png";\n')), "pass");
  });

  // A screen keeps its private parts in its own folder. None of them is a
  // component folder of its own unless it is shaped like one, so the helpers
  // around a view are not held to the component rules.
  test("pin: helpers nested inside a screen folder pass the component rules", () => {
    const repoRoot = seededRepo(tmpdir, [SCREEN]);
    const helpers = [
      ["src/screens/Home/utils/toLabel.ts", "export const toLabel = (n: number) => String(n);\n"],
      ["src/screens/Home/constants.ts", "export const LIMIT = 3;\n"],
      ["src/screens/Home/hooks/useTick.ts", "export function useTick() {}\n"],
      ["src/screens/Home/components/Row/Row.tsx", "export function Row() { return null; }\n"],
      ["src/screens/Home/components/Row/styles.ts", "export const styles = {};\n"],
      ["src/screens/Home/__tests__/useHome.test.ts", "it('works', () => {});\n"],
    ];

    for (const [rel, content] of helpers) {
      for (const rule of [folderShapeRule, viewLogicRule, typesFileRule, barrelRule, hookLocalityRule, colocatedTestsRule]) {
        eq(decide(rule, writeIn(repoRoot, rel, content)), "pass", `${rule.id} on ${rel}`);
      }
    }
  });

  test("pin: reuse-before-new still asks for a near-duplicate under src", () => {
    const repoRoot = seededRepo(tmpdir, ["src/utils/formatMoney.ts"]);
    eq(decide(reuseRule, writeIn(repoRoot, "src/utils/formatMoneys.ts", "export function formatMoneys() {}\n")), "ask");
  });

  // --- pin: files that must stay writable ----------------------------------

  for (const rel of [
    "app.json",
    "eas.json",
    "package.json",
    "src/types/service-accounts.ts",
    "docs/google-services.md",
    "service-account.json.example",
  ]) {
    test(`pin: protected-paths passes ${rel}`, () => {
      eq(decide(protectedPathsRule, write(rel, "{}\n")), "pass");
    });
  }

  for (const rel of [".npmrc", ".env.local"]) {
    test(`pin: protected-paths still asks for ${rel}, from the default layer`, () => {
      eq(decide(protectedPathsRule, write(rel, "x=1\n")), "ask");
    });
  }

  for (const command of [
    "eas build:list",
    "eas update:list",
    "eas whoami",
    "eas credentials",
    "npx expo start",
    'git commit -m "eas build"',
    'echo "eas build"',
  ]) {
    test(`pin: forbidden-commands passes "${command}"`, () => {
      eq(decide(forbiddenCommandsRule, shell(command)), "pass");
    });
  }

  // --- pin: the shape of the file itself -----------------------------------

  test("pin: the file declares the frontend stack, main as the base branch and its own match globs", () => {
    eq(REAL_PROJECT.id, "Softela.SoccerManager.Mobile");
    eq(REAL_PROJECT.stack, "frontend");
    deepEq(REAL_PROJECT.baseBranches, ["main"]);
    deepEq(REAL_PROJECT.match.remotes, ["*/Softela.SoccerManager.Mobile"]);
    deepEq(REAL_PROJECT.match.paths, ["Softela.SoccerManager.Mobile", "SoccerManager.Mobile"]);
  });

  test("pin: the glob conventions are strings and sourceRoots is the app's src plus the installed package", () => {
    for (const key of ["componentFolders", "sharedHooks", "apiLayer", "contractTypes"]) {
      eq(typeof CONVENTIONS[key], "string", key);
    }
    deepEq(CONVENTIONS.sourceRoots, ["src", PACKAGE_SRC]);
  });

  test("pin: the config declares both aliases the app's tsconfig is expected to carry", () => {
    deepEq(CONVENTIONS.pathAliases, { "@": "src", "@/assets": "assets" });
  });

  test("pin: the file protects three groups of secrets and holds one store-command entry, all of them ask-only", () => {
    deepEq(
      REAL_PROJECT.protectedPaths.map((entry) => entry.action),
      ["ask", "ask", "ask"],
    );
    eq(REAL_PROJECT.commands.forbidden.length, 1);
    eq(REAL_PROJECT.commands.forbidden[0].action, "ask");
  });
});
