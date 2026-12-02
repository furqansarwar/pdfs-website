const fs = require("node:fs");
const html = fs.readFileSync("edit-pdf.html", "utf8");
const scripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1])
  .filter(source => source.trim());

if (!scripts.length) {
  throw new Error("No inline JavaScript found in edit-pdf.html");
}

scripts.forEach((source, index) => {
  try {
    new Function(source);
    console.log("PASS: inline script " + (index + 1) + " parses successfully.");
  } catch (error) {
    console.error("FAIL: inline script " + (index + 1) + " has a syntax error:");
    console.error(error.stack || error.message);
    process.exitCode = 1;
  }
});
