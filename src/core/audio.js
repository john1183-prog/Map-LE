// Local reference to the Lo-Fi background track
const LOFI_TRACK_URL = "/assets/lofi-study-bg.mp3";
let bgAudioInstance = null;

/**
 * Initializes and plays the Lo-Fi background track at a subliminal volume.
 */
function playFocusBackground() {
  if (!bgAudioInstance) {
    bgAudioInstance = new Audio(LOFI_TRACK_URL);
    bgAudioInstance.loop = true;
    bgAudioInstance.volume = 0.02; // 2% volume to induce flow without distraction
  }
  bgAudioInstance.play().catch((err) => console.warn("Autoplay blocked:", err));
}

/**
 * Synthesizes text to speech using the native Web Speech API.
 * @param {string} text - The generated dialogue script or summary.
 */
export function synthesizePodcast(text) {
  if (!("speechSynthesis" in window)) {
    throw new Error("Web Speech API is not supported in this browser.");
  }

  // Cancel any ongoing speech to prevent overlapping audio chaos
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);

  // Optimize for a calm, relatable voice if available
  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    voices.find(
      (v) => v.lang.includes("en-NG") || v.name.includes("Natural"),
    ) || voices[0];
  if (preferredVoice) utterance.voice = preferredVoice;

  utterance.rate = 0.95; // Slightly slower for comprehension of technical material
  utterance.pitch = 1.0;

  utterance.onstart = () => {
    playFocusBackground();
    document.dispatchEvent(new CustomEvent("podcast:start"));
  };

  utterance.onend = () => {
    if (bgAudioInstance) {
      // Fade out background audio smoothly
      let vol = bgAudioInstance.volume;
      const fadeOut = setInterval(() => {
        if (vol > 0.005) {
          vol -= 0.005;
          bgAudioInstance.volume = vol;
        } else {
          clearInterval(fadeOut);
          bgAudioInstance.pause();
        }
      }, 200);
    }
    document.dispatchEvent(new CustomEvent("podcast:end"));
  };

  window.speechSynthesis.speak(utterance);
}

export function stopPodcast() {
  window.speechSynthesis.cancel();
  if (bgAudioInstance) bgAudioInstance.pause();
  document.dispatchEvent(new CustomEvent("podcast:end"));
}
