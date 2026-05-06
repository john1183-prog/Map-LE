import Dexie from "dexie";

// Initialize the IndexedDB database
export const db = new Dexie("AkashaLensDB");

// Define the schema (only indexed properties need to be declared)
db.version(1).stores({
  materials: "++id, title, type, uploadDate", // Stores PDF/Audio metadata and raw Blobs
  chunks: "++id, materialId, chunkIndex", // Stores text chunks and their Float32Array vectors
  chats: "++id, materialId, role, timestamp", // Stores RAG chat history linked to materials
});

/**
 * Helper to securely save a new material and its extracted text/blob.
 */
export async function saveMaterial(title, type, rawData) {
  return await db.materials.add({
    title,
    type,
    content: rawData, // Can be a Blob or extracted String
    uploadDate: Date.now(),
  });
}
