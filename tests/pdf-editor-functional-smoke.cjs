const { chromium } = require("playwright");
const assert = require("node:assert/strict");

function makePdf() {
  const stream = "BT /F1 18 Tf 40 200 Td (PDF Upload Smoke Test) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, "binary"));
    pdf += (i + 1) + " 0 obj\n" + objects[i] + "\nendobj\n";
  }
  const xref = Buffer.byteLength(pdf, "binary");
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(pdf, "binary");
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.goto("https://furqansarwar.github.io/pdfs-website/edit-pdf.html", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator("#emptyOpen").waitFor({ timeout: 30000 });
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.locator("#emptyOpen").click()
    ]);
    await chooser.setFiles({ name: "editor-functional-test.pdf", mimeType: "application/pdf", buffer: makePdf() });
    await page.locator("#status").filter({ hasText: "PDF ready." }).waitFor({ timeout: 30000 });
    await page.locator(".textLayer span").first().waitFor({ timeout: 15000 });

    const selection = await page.locator(".textLayer span").first().evaluate(el => {
      const node = el.firstChild;
      if (!node || node.nodeType !== Node.TEXT_NODE) throw new Error("PDF text layer has no selectable text node");
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, Math.min(3, node.textContent.length));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.dispatchEvent(new Event("selectionchange"));
      return sel.toString();
    });
    assert.ok(selection.length > 0, "PDF text must be selectable");
    await page.waitForTimeout(300);
    const debugSelection = await page.evaluate(() => {
      const s = window.getSelection();
      const n = s?.anchorNode;
      return { selected: s?.toString(), selectedText: document.querySelector("#selectedText")?.textContent,
        anchorNode: n?.nodeName, anchorParent: n?.parentElement?.outerHTML?.slice(0, 300),
        layer: n?.parentElement?.closest?.(".textLayer")?.className || null,
        pageNo: typeof pageNo === "undefined" ? "undefined" : pageNo,
        pageViewport: typeof pageViewport === "undefined" ? "undefined" : !!pageViewport };
    });
    console.log("DEBUG selection:", JSON.stringify(debugSelection));
    if (errors.length) console.log("DEBUG browser errors:", JSON.stringify(errors));
    await page.waitForFunction(() => {
      const value = document.querySelector("#selectedText")?.textContent?.trim() || "";
      return value.length > 0 && value !== "Nothing selected yet" && !value.startsWith("Replacement added.");
    }, null, { timeout: 10000 });
    await page.locator("#replacement").fill("ABC");
    await page.locator("#applyBtn").waitFor({ state: "visible" });
    await page.waitForFunction(() => !document.querySelector("#applyBtn")?.disabled, null, { timeout: 10000 });
    await page.locator("#applyBtn").click();
    await page.locator(".replacement-preview").filter({ hasText: "ABC" }).waitFor({ timeout: 10000 });
    assert.ok(await page.locator(".mask").count() > 0, "selected PDF text should be covered for replacement");
    console.log("PASS: selectable PDF text and replacement preview.");

    await page.locator("#undoTool").click();
    await page.waitForFunction(() => document.querySelectorAll(".mask").length === 0);
    console.log("PASS: undo removes the last text replacement.");

    await page.locator("#editorTab").click();
    const beforeZoom = await page.locator(".page-wrap").evaluate(el => el.getBoundingClientRect().width);
    await page.locator("#zoomInTool").click();
    await page.waitForFunction(before => document.querySelector(".page-wrap")?.getBoundingClientRect().width > before, beforeZoom);
    await page.locator("#zoomOutTool").click();
    console.log("PASS: zoom in and zoom out.");

    const beforeRotate = await page.locator(".page-wrap").evaluate(el => {
      const r = el.getBoundingClientRect(); return { width: r.width, height: r.height };
    });
    await page.locator("#rotateTool").click();
    await page.waitForFunction(() => document.querySelector("#status")?.textContent?.startsWith("Page rotated."));
    const afterRotate = await page.locator(".page-wrap").evaluate(el => {
      const r = el.getBoundingClientRect(); return { width: r.width, height: r.height };
    });
    assert.ok(Math.abs(afterRotate.width - beforeRotate.height) < 3 && Math.abs(afterRotate.height - beforeRotate.width) < 3,
      "rotation should swap the page dimensions");
    console.log("PASS: rotate page.");

    await page.locator('[data-mode="highlight"]').click();
    const rect = await page.locator(".page-wrap").evaluate(el => {
      const r = el.getBoundingClientRect(); return { x: r.x, y: r.y };
    });
    await page.mouse.move(rect.x + 40, rect.y + 50);
    await page.mouse.down();
    await page.mouse.move(rect.x + 120, rect.y + 90, { steps: 5 });
    await page.mouse.up();
    await page.locator(".anno-highlight").waitFor({ timeout: 10000 });
    console.log("PASS: highlight drawing.");

    await page.locator("#undoTool").click();
    await page.waitForFunction(() => document.querySelectorAll(".anno-highlight").length === 0);
    console.log("PASS: undo removes the highlight.");

    await page.locator('[data-mode="text"]').click();
    await page.locator("#toolTextInput").fill("Editor test note");
    await page.locator("#placeToolBtn").click();
    const box = await page.locator(".page-wrap").boundingBox();
    await page.mouse.click(box.x + 80, box.y + 120);
    await page.locator(".anno-text").filter({ hasText: "Editor test note" }).waitFor({ timeout: 10000 });
    console.log("PASS: add text annotation.");

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      page.locator("#saveBtn").click()
    ]);
    assert.match(download.suggestedFilename(), /-edited\.pdf$/);
    await page.waitForFunction(() => document.querySelector("#status")?.textContent?.includes("Edited PDF downloaded."));
    console.log("PASS: edited PDF downloads.");

    assert.deepEqual(errors, [], "Browser runtime errors: " + errors.join(" | "));
    console.log("PASS: no uncaught browser JavaScript errors.");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
