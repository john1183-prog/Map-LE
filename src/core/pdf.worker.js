import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.mjs",
  import.meta.url,
).toString();

self.onmessage = async (e) => {
  const { fileBuffer } = e.data;

  try {
    const loadingTask = pdfjsLib.getDocument({ data: fileBuffer });
    const pdf = await loadingTask.promise;
    let extractedText = "";

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const textContent = await page.getTextContent();
      extractedText +=
        textContent.items.map((item) => item.str).join(" ") + "\n";

      self.postMessage({ type: "progress", current: i, total: pdf.numPages });
    }

    self.postMessage({ type: "complete", text: extractedText });
  } catch (err) {
    self.postMessage({ type: "error", error: err.message });
  }
};
