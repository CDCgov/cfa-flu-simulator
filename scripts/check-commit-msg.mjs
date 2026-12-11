// commit-msg hook: require conventional commit messages, since release.mjs
// derives changelogs from them.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const messagePath =
  process.argv[2] ||
  execFileSync("git", ["rev-parse", "--git-path", "COMMIT_EDITMSG"], {
    encoding: "utf8",
  }).trim();
const subject =
  readFileSync(messagePath, "utf8")
    .split("\n")
    .find((line) => line.trim() && !line.startsWith("#")) ?? "";

const pattern =
  /^(feat|fix|perf|refactor|docs?|test|chore|ci|build|style|revert|release)(\([\w.-]+\))?!?: .+/;

if (subject.startsWith("Merge ") || subject.startsWith("Revert ") || pattern.test(subject)) {
  process.exit(0);
}

console.error(`Commit message does not follow conventional commits:\n\n  ${subject}\n`);
console.error("Expected: <type>(<scope>)?: <summary>, e.g. feat: add vaccine presets");
console.error(
  "Types: feat fix perf refactor docs test chore ci build style revert release. Append ! for breaking changes.",
);
process.exit(1);
