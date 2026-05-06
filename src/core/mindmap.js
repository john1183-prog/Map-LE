import mermaid from "mermaid";

// Initialize Mermaid strictly for programmatic rendering
mermaid.initialize({
  startOnLoad: false,
  theme: "dark",
  securityLevel: "strict",
  fontFamily: "Inter, sans-serif",
});

/**
 * Renders a Mermaid syntax string into an SVG and injects it into the DOM.
 * @param {string} containerId - The DOM element ID to inject the SVG into.
 * @param {string} mermaidSyntax - The AI-generated mind map string.
 */
export async function renderMindMap(containerId, mermaidSyntax) {
  const container = document.getElementById(containerId);
  if (!container) throw new Error(`Container ${containerId} not found`);

  try {
    // Generate a unique ID for the SVG to prevent DOM conflicts on the infinite canvas
    const { svg } = await mermaid.render(
      `mermaid-${Date.now()}`,
      mermaidSyntax,
    );
    container.innerHTML = svg;
  } catch (error) {
    console.error("Mermaid rendering failed due to malformed syntax:", error);
    container.innerHTML = `<p class="text-red-400 text-sm">Visualization failed to load.</p>`;
  }
}
