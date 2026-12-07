import { readFileSync } from "node:fs";

const [, , version, changelog = new URL("../CHANGELOG.md", import.meta.url)] = process.argv;
const lines = readFileSync(changelog, "utf8").split(/\r?\n/u);
const heading = lines.indexOf(`## ${version}`);
const next = lines.findIndex((line, index) => index > heading && line.startsWith("## "));
const notes =
  heading === -1
    ? ""
    : lines
        .slice(heading + 1, next === -1 ? undefined : next)
        .join("\n")
        .trim();

if (notes === "") {
  console.error(`Release notes for ${version} are missing or empty.`);
  process.exitCode = 1;
} else {
  console.log(notes);
}
