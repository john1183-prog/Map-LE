// ═══════════════════════════════════════════════════════════════
//  Akasha Lens — main.js  (single clean entry point)
//  All imports at top. One declaration per variable. No duplicates.
// ═══════════════════════════════════════════════════════════════

import Panzoom from "@panzoom/panzoom";
import "./style.css";
import { initializeIngest } from "./core/ingest.js";
import { synthesizePodcast, stopPodcast } from "./core/audio.js";
import { renderMindMap } from "./core/mindmap.js";
import {
  fetchOraclePrediction,
  fetchSummary,
  sendChatMessage,
} from "./services/api.js";
import { db } from "./core/db.js";

// ── DOM refs ────────────────────────────────────────────────────
const viewport = document.getElementById("viewport");
const canvasRoot = document.getElementById("canvas-root");
const btnUpload = document.getElementById("btn-upload");
const btnPodcast = document.getElementById("btn-podcast");
const btnOracle = document.getElementById("btn-oracle");
const btnChat = document.getElementById("btn-chat");
const uploadModal = document.getElementById("upload-modal");
const modalClose = document.getElementById("modal-close");
const modalBG = document.getElementById("modal-backdrop");
const dropZone = document.getElementById("drop-zone");
const fileInput = document.getElementById("file-input");
const isPastQ = document.getElementById("is-past-q");
const progressEl = document.getElementById("upload-progress");
const progressBar = document.getElementById("progress-bar");
const progressPct = document.getElementById("progress-pct");
const progressLbl = document.getElementById("progress-label");
const chatDrawer = document.getElementById("chat-drawer");
const chatClose = document.getElementById("chat-close");
const chatInput = document.getElementById("chat-input");
const chatSend = document.getElementById("chat-send");
const chatMsgs = document.getElementById("chat-messages");
const chatCtxLbl = document.getElementById("chat-context-label");
const oracleBadge = document.getElementById("oracle-badge");
const oracleCount = document.getElementById("oracle-count");
const oracleReset = document.getElementById("oracle-reset");
const podcastLbl = document.getElementById("podcast-label");

// ── State ────────────────────────────────────────────────────────
let activeMaterialId = null;
let podcastPlaying = false;

// ═══════════════════════════════════════════════════════════════
//  1. INFINITE CANVAS (Panzoom)
// ═══════════════════════════════════════════════════════════════
const panzoom = Panzoom(canvasRoot, {
  maxScale: 4,
  minScale: 0.15,
  cursor: "grab",
  excludeClass: "glass-panel",
});

viewport.addEventListener("wheel", panzoom.zoomWithWheel);
canvasRoot.addEventListener("panzoomstart", () => {
  canvasRoot.style.cursor = "grabbing";
});
canvasRoot.addEventListener("panzoomend", () => {
  canvasRoot.style.cursor = "grab";
});

// Center on load
setTimeout(() => {
  const { width, height } = viewport.getBoundingClientRect();
  panzoom.pan(width / 2 - 160, height / 2 - 100);
}, 100);

// ═══════════════════════════════════════════════════════════════
//  2. UPLOAD MODAL
// ═══════════════════════════════════════════════════════════════
function openModal() {
  uploadModal.classList.remove("hidden");
}
function closeModal() {
  uploadModal.classList.add("hidden");
  resetProgress();
}

btnUpload.addEventListener("click", openModal);
modalClose.addEventListener("click", closeModal);
modalBG.addEventListener("click", closeModal);

// Click-to-browse
dropZone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) handleFile(fileInput.files[0]);
});

// Drag & drop
dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add(
    "border-violet-500",
    "!border-solid",
    "bg-violet-500/5",
  );
});
dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove(
    "border-violet-500",
    "!border-solid",
    "bg-violet-500/5",
  );
});
dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove(
    "border-violet-500",
    "!border-solid",
    "bg-violet-500/5",
  );
  if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
});

// Also allow dropping anywhere on the canvas
canvasRoot.addEventListener("dragover", (e) => e.preventDefault());
canvasRoot.addEventListener("drop", (e) => {
  e.preventDefault();
  if (e.dataTransfer.files[0]) {
    openModal();
    handleFile(e.dataTransfer.files[0]);
  }
});

function resetProgress() {
  progressEl.classList.add("hidden");
  progressBar.style.width = "0%";
  progressPct.textContent = "0%";
}

async function handleFile(file) {
  const isAudio = file.type.startsWith("audio/");
  const isPQ = isPastQ.checked;
  const type = isAudio ? "audio" : isPQ ? "past_question" : "pdf";

  if (!file.type.includes("pdf") && !isAudio) {
    showToast("Only PDF and audio files are supported.", "error");
    return;
  }

  // Show progress
  progressEl.classList.remove("hidden");
  progressLbl.textContent = isAudio ? "Saving audio..." : "Extracting text...";

  if (isAudio) {
    // Store audio blob directly
    const id = await db.materials.add({
      title: file.name,
      type,
      content: file,
      uploadDate: Date.now(),
    });
    activeMaterialId = id;
    chatCtxLbl.textContent = file.name;
    progressBar.style.width = "100%";
    progressPct.textContent = "100%";
    showToast(`Audio saved: ${file.name}`, "success");
    setTimeout(() => {
      closeModal();
      spawnIsland(file.name, "🎙️ Audio material saved.", type, id);
    }, 600);
  } else {
    // Delegate PDF parsing to Web Worker via initializeIngest
    initializeIngest(file, type, {
      onProgress: (cur, total) => {
        const pct = Math.round((cur / total) * 100);
        progressBar.style.width = `${pct}%`;
        progressPct.textContent = `${pct}%`;
        progressLbl.textContent = `Page ${cur} of ${total}...`;
      },
      onComplete: async (text, savedId) => {
        activeMaterialId = savedId;
        chatCtxLbl.textContent = file.name;
        showToast(`Extracted! Generating summary...`, "success");
        closeModal();

        // Auto-generate summary island
        try {
          const { summary, mindmap } = await fetchSummary(text.slice(0, 8000));
          spawnIsland(file.name, summary, type, savedId, mindmap);
        } catch {
          spawnIsland(file.name, text.slice(0, 300) + "...", type, savedId);
        }
      },
      onError: (err) => {
        showToast(`Extraction failed: ${err}`, "error");
        closeModal();
      },
    });
  }
}

// ═══════════════════════════════════════════════════════════════
//  3. CANVAS ISLANDS
// ═══════════════════════════════════════════════════════════════
function spawnIsland(title, summary, type, materialId, mermaidData = null) {
  // Remove welcome island on first real material
  document.getElementById("welcome-island")?.remove();

  const x = 200 + Math.random() * 500;
  const y = 200 + Math.random() * 300;

  const island = document.createElement("div");
  island.className =
    "island absolute hover-breathe opacity-0 transition-opacity duration-700";
  island.style.cssText = `left:${x}px; top:${y}px; max-width:320px;`;
  island.dataset.materialId = materialId;
  island.dataset.type = type;

  const typeColors = {
    pdf: "text-cyan-400",
    past_question: "text-yellow-400",
    audio: "text-violet-400",
  };
  const typeIcons = { pdf: "📄", past_question: "📝", audio: "🎙️" };

  island.innerHTML = `
    <div class="flex items-start gap-3 mb-3">
      <span class="text-2xl mt-0.5">${typeIcons[type] || "📄"}</span>
      <div class="flex-1 min-w-0">
        <h3 class="text-sm font-semibold ${typeColors[type] || "text-cyan-400"} truncate">${title}</h3>
        <span class="text-xs text-gray-600">${new Date().toLocaleDateString()}</span>
      </div>
    </div>
    <p class="text-xs text-gray-400 leading-relaxed mb-3">${summary}</p>
    <div class="flex gap-2 flex-wrap">
      <button class="island-btn text-xs text-violet-400 hover:text-violet-300" data-action="mindmap" data-id="${materialId}">🧠 Mind Map</button>
      <button class="island-btn text-xs text-cyan-400 hover:text-cyan-300" data-action="chat" data-id="${materialId}">💬 Chat</button>
      <button class="island-btn text-xs text-yellow-400 hover:text-yellow-300" data-action="podcast" data-id="${materialId}">🎧 Listen</button>
    </div>
    ${mermaidData ? `<div class="mindmap-container mt-3 pt-3 border-t border-white/5" id="map-${materialId}"></div>` : ""}
  `;

  canvasRoot.appendChild(island);

  // Fade in
  requestAnimationFrame(() => {
    island.classList.remove("opacity-0");
    island.classList.add("opacity-100");
  });

  // Render mind map if available
  if (mermaidData) {
    renderMindMap(`map-${materialId}`, mermaidData).catch(console.error);
  }

  // Island button handlers
  island.querySelectorAll(".island-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = parseInt(btn.dataset.id);
      const action = btn.dataset.action;
      if (action === "chat") activateChatFor(id, title);
      if (action === "podcast") handlePodcastForMaterial(id, summary);
      if (action === "mindmap") handleMindMapForMaterial(id, island);
    });
  });
}

// ═══════════════════════════════════════════════════════════════
//  4. ORACLE MODE
// ═══════════════════════════════════════════════════════════════
btnOracle.addEventListener("click", async () => {
  btnOracle.textContent = "⟳ Consulting Oracle...";
  btnOracle.classList.add("animate-pulse");

  try {
    const notes = await db.chunks.toArray();
    const pastQs = await db.materials
      .where("type")
      .equals("past_question")
      .toArray();
    const notesText = notes.map((n) => n.text || "");
    const pastQsText = pastQs
      .map((m) => m.content?.slice?.(0, 200) || "")
      .filter(Boolean);

    if (!notesText.length) {
      showToast("Upload lecture notes before running Oracle.", "warn");
      return;
    }
    if (!pastQsText.length) {
      showToast(
        "Upload past question papers (mark the checkbox) to enable Oracle.",
        "warn",
      );
      return;
    }

    const { high_priority_indices } = await fetchOraclePrediction(
      notesText,
      pastQsText,
    );

    const islands = document.querySelectorAll('.island[data-type="pdf"]');
    let count = 0;
    islands.forEach((island, idx) => {
      if (high_priority_indices.includes(idx)) {
        island.style.boxShadow = "0 0 24px rgba(255, 193, 7, 0.4)";
        island.style.borderColor = "#ffc107";
        island.style.opacity = "1";
        count++;
      } else {
        island.style.opacity = "0.25";
      }
    });

    oracleCount.textContent = count;
    oracleBadge.classList.remove("hidden");
    oracleBadge.classList.add("flex");
    showToast(
      `Oracle identified ${count} high-priority zone${count !== 1 ? "s" : ""}.`,
      "success",
    );
  } catch (err) {
    showToast("Oracle failed. Is the backend running?", "error");
    console.error(err);
  } finally {
    btnOracle.textContent = "◈ Oracle";
    btnOracle.classList.remove("animate-pulse");
  }
});

oracleReset.addEventListener("click", () => {
  document.querySelectorAll(".island").forEach((island) => {
    island.style.opacity = "1";
    island.style.boxShadow = "";
    island.style.borderColor = "";
  });
  oracleBadge.classList.add("hidden");
  oracleBadge.classList.remove("flex");
});

// ═══════════════════════════════════════════════════════════════
//  5. PODCAST / AUDIO OVERVIEW
// ═══════════════════════════════════════════════════════════════
btnPodcast.addEventListener("click", () => {
  if (!activeMaterialId) {
    showToast("Select a material first.", "warn");
    return;
  }
  togglePodcast("Loading summary...");
});

async function handlePodcastForMaterial(id, cachedSummary) {
  activeMaterialId = id;
  togglePodcast(cachedSummary);
}

function togglePodcast(text) {
  if (podcastPlaying) {
    stopPodcast();
  } else {
    synthesizePodcast(text);
  }
}

document.addEventListener("podcast:start", () => {
  podcastPlaying = true;
  podcastLbl.textContent = "Stop";
  btnPodcast.classList.add("text-cyan-400");
});

document.addEventListener("podcast:end", () => {
  podcastPlaying = false;
  podcastLbl.textContent = "Overview";
  btnPodcast.classList.remove("text-cyan-400");
});

// ═══════════════════════════════════════════════════════════════
//  6. CHAT DRAWER
// ═══════════════════════════════════════════════════════════════
btnChat.addEventListener("click", () => toggleChatDrawer());
chatClose.addEventListener("click", () => toggleChatDrawer(false));

function toggleChatDrawer(open = null) {
  const isOpen = !chatDrawer.classList.contains("translate-x-full");
  const show = open !== null ? open : !isOpen;
  chatDrawer.classList.toggle("translate-x-full", !show);
}

function activateChatFor(materialId, title) {
  activeMaterialId = materialId;
  chatCtxLbl.textContent = title;
  toggleChatDrawer(true);
}

async function handleMindMapForMaterial(materialId, islandEl) {
  const mat = await db.materials.get(materialId);
  if (!mat?.content) return;
  const text = typeof mat.content === "string" ? mat.content : "";
  try {
    const { mindmap } = await fetchSummary(text.slice(0, 4000));
    let container = islandEl.querySelector(".mindmap-container");
    if (!container) {
      container = document.createElement("div");
      container.className =
        "mindmap-container mt-3 pt-3 border-t border-white/5";
      container.id = `map-${materialId}-${Date.now()}`;
      islandEl.querySelector(".flex.gap-2").after(container);
    }
    await renderMindMap(container.id, mindmap);
  } catch (err) {
    showToast("Mind map generation failed.", "error");
  }
}

chatSend.addEventListener("click", sendChat);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendChat();
});

async function sendChat() {
  const msg = chatInput.value.trim();
  if (!msg) return;

  appendChatMsg(msg, "user");
  chatInput.value = "";

  const thinkingEl = appendChatMsg("...", "assistant thinking");

  try {
    let context = "";
    if (activeMaterialId) {
      const mat = await db.materials.get(activeMaterialId);
      context =
        typeof mat?.content === "string" ? mat.content.slice(0, 6000) : "";
    }
    const reply = await sendChatMessage(msg, context);
    thinkingEl.querySelector("p").textContent = reply;
    thinkingEl.classList.remove("thinking");
  } catch {
    thinkingEl.querySelector("p").textContent =
      "Backend unavailable. Check that the FastAPI server is running.";
    thinkingEl.classList.remove("thinking");
    thinkingEl.classList.add("error");
  }
}

function appendChatMsg(text, role) {
  const div = document.createElement("div");
  div.className = `chat-msg ${role}`;
  div.innerHTML = `<p class="text-sm">${text}</p>`;
  chatMsgs.appendChild(div);
  chatMsgs.scrollTop = chatMsgs.scrollHeight;
  return div;
}

// ═══════════════════════════════════════════════════════════════
//  7. TOAST SYSTEM
// ═══════════════════════════════════════════════════════════════
function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  const colors = {
    success: "border-green-500/40 text-green-300",
    error: "border-red-500/40 text-red-300",
    warn: "border-yellow-500/40 text-yellow-300",
    info: "border-white/10 text-gray-300",
  };
  const toast = document.createElement("div");
  toast.className = `glass-panel px-5 py-3 rounded-xl text-sm border pointer-events-auto transition-all duration-300 opacity-0 ${colors[type] || colors.info}`;
  toast.textContent = message;
  container.appendChild(toast);
  requestAnimationFrame(() =>
    toast.classList.replace("opacity-0", "opacity-100"),
  );
  setTimeout(() => {
    toast.classList.replace("opacity-100", "opacity-0");
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Expose globally for debugging
window.akasha = { db, showToast, spawnIsland };
