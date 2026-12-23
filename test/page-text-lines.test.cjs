"use strict";
// What is typed in the page box stays: list lines stay apart and a typed indent stays.
const assert = require("node:assert/strict");
const test = require("node:test");
const { fromText, toText } = require("../src/shared/page-text");

const words = (doc) => doc.content.map((p) => (p.content ?? []).map((n) => n.text ?? "").join(""));
const same = (text) => assert.deepEqual(fromText(toText(fromText(text))), fromText(text), text);
const N = "\u00a0";

test("each list line is a paragraph of its own", () => {
  assert.deepEqual(words(fromText("- one\n- two\n1. three\n2) four\n\u2022 five\n* six")), ["- one", "- two", "1. three", "2) four", "\u2022 five", "* six"]);
  assert.deepEqual(words(fromText("In the year\n1990. It ended")), ["In the year 1990. It ended"]);
  assert.equal(fromText("**bold** start\n**more**").content.length, 1);
  assert.equal(fromText("> - one\n> - two").content[0].content.length, 2);
  same("- one\n- *two*\n\n* * *\n\n> - a\n> - b");
});

test("a typed indent is kept, and saving it again changes nothing", () => {
  assert.deepEqual(words(fromText("    four spaces\n\n\ttab\n\n one stray")), [N.repeat(4) + "four spaces", N.repeat(4) + "tab", "one stray"]);
  assert.deepEqual(words(fromText("  *slanted* start")), [N.repeat(2) + "slanted start"]);
  assert.deepEqual(words(fromText(">   in a letter").content[0]), [N.repeat(2) + "in a letter"]);
  same("    four\n\n  *slanted*\n\n> \ttab in a letter\n\n{.Centred} no indent here");
});
