"use strict";
// A whole manuscript in one Word file, its headings typed as plain paragraphs, is split into its chapters.
const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { openBookFile } = require("../src/main/import/open");
const { Session } = require("../src/main/press/session");
const { openStore } = require("../src/main/press/store");
const { tempDir, writeDocx } = require("./helpers/docx.cjs");

const words = (n) => ({ text: `Made-up sentence number ${n} goes on for a little while about nothing in particular.` });
const heading = (text) => ({ text });
const manuscript = (lines) => {
  const dir = tempDir("rtpress-manuscript-");
  // A line that starts with ^ is a group's heading: nothing stands under it but the next heading.
  writeDocx(dir, "Manuscript.docx", lines.flatMap((line, i) => (line.startsWith("^") ? [heading(line.slice(1))] : [heading(line), words(i), words(i + 100)])));
  return dir;
};
const session = () => new Session({ store: openStore(path.join(tempDir("rtpress-project-"), "book")), workDir: tempDir("rtpress-work-"), fontFolder: tempDir("rtpress-fonts-") });
const titles = (book, type) => book.sections.filter((s) => s.type === type).map((s) => s.title);

test("Import Chapters splits a folder holding one manuscript at its chapter lines", () => {
  const dir = manuscript(["Chapter 1: One", "Chapter 2: Two", "Chapter 3: Three"]);
  const press = session();
  const got = press.readFolder(dir);
  assert.equal(got.error, undefined);
  assert.deepEqual(titles(got.read.book, "chapter").length, 3);
  press.close?.();
});

test("episodes are the groups above the chapters when a file has both, and chapters when it has only them", () => {
  const both = openBookFile(path.join(manuscript(["^Episode 1: A", "Chapter 1: One", "Chapter 2: Two", "^Episode 2: B", "Chapter 3: Three"]), "Manuscript.docx"));
  assert.equal(titles(both.book, "part").length, 2);
  assert.equal(titles(both.book, "chapter").length, 3);
  const only = openBookFile(path.join(manuscript(["Episode 1: A", "Episode 2: B"]), "Manuscript.docx"));
  assert.equal(titles(only.book, "chapter").length, 2);
});

test("a folder with one chapter file is still one chapter", () => {
  const press = session();
  const got = press.readFolder(manuscript(["Chapter 1: Alone"]));
  assert.equal(titles(got.read.book, "chapter").length, 1);
  assert.equal(got.read.book.source.from, "word-folder");
  press.close?.();
});
