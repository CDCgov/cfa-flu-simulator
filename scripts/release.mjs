// Single-repo release script. The version is chosen explicitly; the changelog
// is generated from conventional commits with git-cliff.
//
//   node scripts/release.mjs                           prompt for the bump
//   node scripts/release.mjs [major|minor|patch|x.y.z] skip the bump prompt
//
// Bumps package.json and model/Cargo.toml (plus model/Cargo.lock), regenerates
// CHANGELOG.md, and optionally commits and tags v<version>.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import * as prompts from "@clack/prompts";

const root = fileURLToPath(new URL("..", import.meta.url));
const gitCliffBin = join(root, "node_modules/.bin/git-cliff");
const packageJsonPath = join(root, "package.json");
const cargoTomlPath = join(root, "model/Cargo.toml");
const cargoLockPath = join(root, "model/Cargo.lock");
const changelogPath = join(root, "CHANGELOG.md");

const SEMVER = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?$/;
const LEVELS = ["patch", "minor", "major"];
const USAGE = "release.mjs [major|minor|patch|x.y.z]";

function fail(message) {
  prompts.log.error(message);
  process.exit(1);
}

// Unwraps a prompt result, exiting if the user pressed Ctrl-C or Esc.
function answer(value) {
  if (prompts.isCancel(value)) {
    prompts.cancel("Release cancelled.");
    process.exit(130);
  }
  return value;
}

function sh(command, args, { trim = true } = {}) {
  try {
    const output = execFileSync(command, args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return trim ? output.trim() : output;
  } catch (err) {
    fail(`${command} ${args.join(" ")} failed:\n${err.stderr ?? err.message}`);
  }
}

// Streams output to the terminal for commands whose progress matters, such as
// git commit running the pre-commit hook.
function run(command, args) {
  try {
    execFileSync(command, args, { cwd: root, stdio: ["ignore", "inherit", "inherit"] });
  } catch {
    fail(`${command} ${args.join(" ")} failed`);
  }
}

function tagExists(tag) {
  return sh("git", ["tag", "--list", tag]) === tag;
}

function normalizeSemver(input) {
  return input.replace(/^v/, "");
}

function bump(current, level) {
  if (SEMVER.test(level)) return normalizeSemver(level);
  const match = SEMVER.exec(current);
  if (!match) fail(`Current version "${current}" is not semver`);
  const [major, minor, patch] = match.slice(1, 4).map(Number);
  switch (level) {
    case "major":
      return `${major + 1}.0.0`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
    default:
      fail(`Expected major, minor, patch or a version like 1.2.3, got "${level}"`);
  }
}

function unreleasedCommits() {
  const context = JSON.parse(sh(gitCliffBin, ["--unreleased", "--context"]));
  return context.reduce((total, release) => total + release.commits.length, 0);
}

// git-cliff trims each release, so re-insert the blank line between releases.
// A release with no commits (e.g. promoting 0.x to 1.0.0 as-is) gets no
// section from git-cliff, so write one by hand.
function buildChangelog(nextVersion, commitCount) {
  const tag = `v${nextVersion}`;
  let body = sh(gitCliffBin, ["--tag", tag]);
  if (commitCount === 0 && !body.startsWith(`## [${nextVersion}]`)) {
    const date = new Date().toISOString().slice(0, 10);
    body = `## [${nextVersion}] - ${date}\n\nNo changes.\n${body}`;
  }
  return "# Changelog\n\n" + body.replace(/\n(## \[)/g, "\n\n$1") + "\n";
}

function formatMarkdown(filePath) {
  try {
    execFileSync("panache", ["format", filePath], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    if (err.code === "ENOENT") {
      prompts.log.warn("panache not found on PATH; CHANGELOG.md was not formatted");
      return;
    }
    fail(`panache format ${filePath} failed:\n${err.stderr ?? err.message}`);
  }
}

// Replaces the version field inside [package] without touching dependency lines.
function updateCargoToml(filePath, nextVersion) {
  const lines = readFileSync(filePath, "utf8").split("\n");
  let inPackage = false;
  let updated = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("[")) {
      inPackage = trimmed === "[package]";
      continue;
    }
    if (inPackage && /^version\s*=\s*"[^"]*"/.test(trimmed)) {
      lines[i] = lines[i].replace(/^(version\s*=\s*)"[^"]*"/, `$1"${nextVersion}"`);
      updated = true;
      break;
    }
  }
  if (!updated) fail(`Could not find [package] version in ${filePath}`);
  writeFileSync(filePath, lines.join("\n"));
}

async function chooseLevel(currentVersion, requestedLevel) {
  if (requestedLevel) return requestedLevel;
  const choice = answer(
    await prompts.select({
      message: `Bump version (${currentVersion})`,
      options: [
        ...LEVELS.map((level) => ({
          value: level,
          label: level,
          hint: bump(currentVersion, level),
        })),
        { value: "custom", label: "custom", hint: "exact version" },
      ],
    }),
  );
  if (choice !== "custom") return choice;
  return answer(
    await prompts.text({
      message: "Version",
      placeholder: "0.1.0 or 0.1.0-beta.1",
      validate: (value) =>
        SEMVER.test(value ?? "") ? undefined : "Enter a version like 0.1.0 or 0.1.0-beta.1",
    }),
  );
}

// Tags may have been pushed from another clone or created on GitHub, so fetch
// before checking tag existence and computing changelog ranges.
function fetchTags() {
  try {
    execFileSync("git", ["fetch", "--tags", "--quiet"], {
      cwd: root,
      stdio: "ignore",
      timeout: 15000,
    });
  } catch {
    prompts.log.warn("Could not fetch tags; changelog ranges and tag checks use local tags only");
  }
}

function changedFiles(candidatePaths) {
  const relativePaths = candidatePaths.map((filePath) => relative(root, filePath));
  const status = sh("git", ["status", "--porcelain", "--", ...relativePaths], {
    trim: false,
  }).trimEnd();
  if (!status) return [];
  return status
    .split("\n")
    .filter(Boolean)
    .map((line) => line.slice(3));
}

async function release(requestedLevel) {
  if (!prompts.isTTY(process.stdin) && !requestedLevel) {
    fail(`Not a terminal. Pass the bump argument instead: ${USAGE}`);
  }
  prompts.intro("release");
  fetchTags();

  const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
  const currentVersion = packageJson.version ?? "0.0.0";
  const nextVersion = bump(currentVersion, await chooseLevel(currentVersion, requestedLevel));
  const tag = `v${nextVersion}`;

  if (tagExists(tag)) fail(`${tag} is already tagged`);
  const isFirstRelease = currentVersion === "0.0.0";
  if (!isFirstRelease && nextVersion !== currentVersion && !tagExists(`v${currentVersion}`)) {
    prompts.log.warn(`v${currentVersion} was never tagged`);
  }

  const commitCount = unreleasedCommits();
  if (commitCount === 0 && !isFirstRelease) {
    prompts.log.warn("No conventional commits since the last tag");
  }

  packageJson.version = nextVersion;
  writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + "\n");
  updateCargoToml(cargoTomlPath, nextVersion);
  sh("cargo", ["update", "--manifest-path", "model/Cargo.toml", "--workspace", "--offline"]);
  writeFileSync(changelogPath, buildChangelog(nextVersion, commitCount));
  formatMarkdown(changelogPath);
  prompts.log.step(`${packageJson.name}: ${currentVersion} -> ${nextVersion}`);

  const releaseFiles = changedFiles([
    packageJsonPath,
    cargoTomlPath,
    cargoLockPath,
    changelogPath,
  ]);
  const message = `release: ${tag}`;
  if (releaseFiles.length === 0) {
    const shouldTag =
      prompts.isTTY(process.stdin) &&
      answer(await prompts.confirm({ message: `No file changes. Tag as "${tag}"?`, initialValue: false }));
    if (shouldTag) {
      sh("git", ["tag", "-a", tag, "-m", tag]);
      prompts.outro(`Tagged ${tag}. Push with:\n   git push origin main --follow-tags`);
    } else {
      prompts.outro(`Not tagged. By hand:\n   git tag -a ${tag} -m ${tag}`);
    }
    return;
  }

  const shouldCommit =
    prompts.isTTY(process.stdin) &&
    answer(
      await prompts.confirm({
        message: `Commit and tag as "${message}"?`,
        initialValue: false,
      }),
    );

  if (shouldCommit) {
    sh("git", ["add", "--", ...releaseFiles]);
    prompts.log.step("Committing (the pre-commit hook runs the checks)");
    run("git", ["commit", "-m", message, "--only", "--", ...releaseFiles]);
    sh("git", ["tag", "-a", tag, "-m", tag]);
    prompts.outro(`Tagged ${tag}. Push with:\n   git push origin main --follow-tags`);
  } else {
    const fileList = releaseFiles.join(" ");
    prompts.outro(
      `Not committed. By hand:\n   git add -- ${fileList}\n   git commit -m "${message}" --only -- ${fileList}\n   git tag -a ${tag} -m ${tag}`,
    );
  }
}

const args = process.argv.slice(2);
if (args.length > 1) fail(`Expected at most one argument, got: ${args.join(" ")}\nUsage: ${USAGE}`);
if (args.length === 1 && !LEVELS.includes(args[0]) && !SEMVER.test(args[0])) {
  fail(`Expected major, minor, patch or a version like 1.2.3, got "${args[0]}"`);
}
await release(args[0]);
