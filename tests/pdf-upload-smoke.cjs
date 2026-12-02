const { chromium } = require("playwright");
const assert = require("node:assert/strict");

function createOnePagePdf() {
  const stream = "BT /F1 18 Tf 40 200 Td (PDF Upload Smoke Test) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "\nendstream",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index++) {
    offsets.push(Buffer.byteLength(pdf, "binary"));
    pdf += (index + 1) + " 0 obj\n" + objects[index] + "\nendobj\n";
  }
  const xrefOffset = Buffer.byteLength(pdf, "binary");
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) {
    pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  }
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF\n";
  return Buffer.from(pdf, "binary");
}

async function uploadThroughButton(page, selector, pdfBuffer) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 15000 }),
    page.locator(selector).click({ timeout: 15000 }),
  ]);
  await chooser.setFiles({
    name: "pdf-upload-smoke-test.pdf",
    mimeType: "application/pdf",
    buffer: pdfBuffer,
  });

  await page.waitForFunction(
    () => document.querySelector("#status")?.textContent.includes("PDF ready."),
    null,
    { timeout: 60000 }
  );
  assert.equal((await page.locator("#pageLabel").innerText()).trim(), "Page 1 / 1");
  assert.equal(await page.locator("#canvasArea canvas").count(), 1);
  console.log("PASS: " + selector + " opened the picker and rendered a one-page PDF.");
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  try {
    const url = "https://furqansarwar.github.io/pdfs-website/edit-pdf.html";
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator("#emptyOpen").waitFor({ timeout: 30000 });

    const sample = createOnePagePdf();
    await uploadThroughButton(page, "#emptyOpen", sample);
    await uploadThroughButton(page, "#chooseBtn", sample);
    await uploadThroughButton(page, "#openBtn", sample);

    assert.deepEqual(pageErrors, [], "Browser JavaScript errors: " + pageErrors.join(" | "));
    console.log("PASS: all three PDF upload buttons work and PDF.js renders the test document.");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});