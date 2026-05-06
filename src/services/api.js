const API_BASE_URL = "http://localhost:8000";

async function post(endpoint, body) {
  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${endpoint} failed: ${res.status}`);
  return res.json();
}

export async function fetchSummary(text) {
  return post("/summarize", { text });
}

export async function fetchOraclePrediction(notes_chunks, past_questions) {
  return post("/predict", { notes_chunks, past_questions });
}

export async function sendChatMessage(question, context) {
  const data = await post("/chat", { question, context });
  return data.answer;
}
