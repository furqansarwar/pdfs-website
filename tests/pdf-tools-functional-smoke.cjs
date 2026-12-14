const { chromium } = require("playwright");
const JSZip = require("jszip");
const assert = require("node:assert/strict");

function makePdf() {
  const stream = "BT /F1 18 Tf 40 200 Td (PDFS Automated QA Test) Tj ET";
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

async function makeDocx() {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.folder("_rels").file(".rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.folder("word").file("document.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>PDFS Word conversion test</w:t></w:r></w:p><w:sectPr/></w:body></w:document>');
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ acceptDownloads: true });
  const pdf = makePdf();
  const docx = await makeDocx();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S4kAAAAASUVORK5CYII=", "base64");
  const browserErrors = [];
  page.on("pageerror", e => browserErrors.push(e.message));

  async function runTool(name, files, configure) {
    await page.locator('[data-tool="' + name + '"]').click();
    await page.locator("#toolModal.open").waitFor();
    await page.locator("#fileInput").setInputFiles(files);
    if (configure) await configure();
    const downloadPromise = page.waitForEvent("download", { timeout: 60000 });
    await page.locator("#processBtn").click();
    const download = await downloadPromise;
    assert.ok(download.suggestedFilename(), name + " must create a named download");
    console.log("PASS: " + name + " -> " + download.suggestedFilename());
    await page.locator("#modalClose").click();
    await page.locator("#toolModal").waitFor({ state: "hidden" });
  }

  try {
    await page.goto(process.env.BASE_URL || "https://furqansarwar.github.io/pdfs-website/", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.locator('[data-tool="merge"]').waitFor({ timeout: 30000 });

    await runTool("merge", [
      { name: "first.pdf", mimeType: "application/pdf", buffer: pdf },
      { name: "second.pdf", mimeType: "application/pdf", buffer: pdf }
    ]);
    await runTool("split", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf }, async () => {
      await page.locator("#pageRange").fill("1");
    });
    await runTool("compress", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf });
    await runTool("pdf-word", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf });
    await runTool("word-pdf", { name: "sample.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: docx });
    await runTool("pdf-jpg", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf });
    await runTool("pdf-excel", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf });
    await runTool("rotate", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf });
    await runTool("watermark", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf }, async () => {
      await page.locator("#watermarkText").fill("PDFS QA");
    });
    await runTool("protect", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf }, async () => {
      await page.locator("#protectPassword").fill("TestPass123");
      await page.locator("#confirmProtectPassword").fill("TestPass123");
    });
    await runTool("unlock", { name: "sample.pdf", mimeType: "application/pdf", buffer: pdf });

    await page.locator("#quickImageInput").setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: png });
    const quickDownload = page.waitForEvent("download", { timeout: 60000 });
    await page.locator("#quickImageConvert").click();
    const imagePdf = await quickDownload;
    assert.match(imagePdf.suggestedFilename(), /\.pdf$/i);
    console.log("PASS: featured Image to PDF -> " + imagePdf.suggestedFilename());

    assert.deepEqual(browserErrors, [], "Uncaught browser errors: " + browserErrors.join(" | "));
    console.log("PASS: no uncaught browser JavaScript errors across tool suite.");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
