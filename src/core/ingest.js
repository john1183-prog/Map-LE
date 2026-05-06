import { db } from "./db.js";

export function initializeIngest(
  file,
  type,
  { onProgress, onComplete, onError },
) {
  const reader = new FileReader();

  reader.onload = async (e) => {
    const fileBuffer = e.target.result;
    const worker = new Worker(new URL("./pdf.worker.js", import.meta.url), {
      type: "module",
    });
    worker.postMessage({ fileBuffer });

    worker.onmessage = async (ev) => {
      const { type: msgType, text, current, total, error } = ev.data;

      if (msgType === "progress") onProgress?.(current, total);

      if (msgType === "complete") {
        const id = await db.materials.add({
          title: file.name,
          type,
          content: text,
          uploadDate: Date.now(),
        });
        const chunks = text.match(/.{1,500}/g) || [];
        await db.chunks.bulkAdd(
          chunks.map((chunk, i) => ({
            materialId: id,
            chunkIndex: i,
            text: chunk,
          })),
        );
        worker.terminate();
        onComplete?.(text, id);
      }

      if (msgType === "error") {
        worker.terminate();
        onError?.(error);
      }
    };
  };

  reader.readAsArrayBuffer(file);
}
