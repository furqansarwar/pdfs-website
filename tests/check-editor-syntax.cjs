const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("edit-pdf.html", "utf8");
const scripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1])
  .filter(source => source.trim());

if (!scripts.length) {
  throw new Error("No inline JavaScript found in edit-pdf.html");
}

let failed = false;
scripts.forEach((source, index) => {
  const filename = "edit-pdf-inline-script-" + (index + 1) + ".js";
  try {
    new vm.Script(source, { filename });
    console.log("PASS: " + filename + " parses successfully.");
  } catch (error) {
    failed = true;
    console.error("FAIL: " + filename + " has a syntax error:");
    console.error(error.stack || error.message);
    const match = String(error.stack || "").match(new RegExp(filename + ":(\\d+):(\\d+)"));
    if (match) {
      const lines = source.split("\n");
      const line = Number(match[1]);
      console.error("Context around line " + line + ":");
      for (let n = Math.max(1, line - 5); n <= Math.min(lines.length, line + 5); n++) {
        console.error(String(n).padStart(4, " ") + (n === line ? " > " : "   ") + lines[n - 1]);
      }
    }
  }
});

if (failed) process.exitCode = 1;
