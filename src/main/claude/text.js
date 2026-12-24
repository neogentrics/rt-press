'use strict';
// What a tool refuses with, in words meant for Claude and the writer. Anything else that goes wrong is said only as "couldn't do that".
class ToolError extends Error {}

const occurrences = (whole, part) => (part ? whole.split(part).length - 1 : 0);

module.exports = { ToolError, occurrences };
