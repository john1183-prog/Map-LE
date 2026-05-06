"""
Akasha Lens — FastAPI Backend
Run: uvicorn main:app --reload
"""

from google import genai
from google.genai import types
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import google.generativeai as genai
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity
import numpy as np
import os, re

app = FastAPI(title="Akasha Lens API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # Lock down to your domain in production
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Init AI models ───────────────────────────────────────────────
# NEW
GEMINI_KEY = os.getenv("GEMINI_API_KEY", "")
gemini = genai.Client(api_key=GEMINI_KEY) if GEMINI_KEY else None

embedder = SentenceTransformer("all-MiniLM-L6-v2")

# ── Request models ───────────────────────────────────────────────
class TextPayload(BaseModel):
    text: str

class PredictPayload(BaseModel):
    notes_chunks: list[str]
    past_questions: list[str]

class ChatPayload(BaseModel):
    question: str
    context: str = ""

# ── Helpers ──────────────────────────────────────────────────────
def require_gemini():
    if not gemini:
        raise HTTPException(503, "GEMINI_API_KEY not set. Add it to your environment.")

def extract_mermaid(text: str) -> str:
    """Pull Mermaid block from LLM output, or return raw text."""
    match = re.search(r"```mermaid\s*(.*?)```", text, re.DOTALL)
    return match.group(1).strip() if match else "graph TD;\nA[Content]-->B[Summary]"

# ── Routes ───────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {"status": "ok", "gemini": bool(gemini)}

@app.post("/summarize")
async def summarize(payload: TextPayload):
    require_gemini()
    if not payload.text.strip():
        raise HTTPException(400, "Text is empty.")

    prompt = f"""You are an expert academic tutor. Given these lecture notes, do TWO things:

1. Write a clear, engaging 3-sentence SUMMARY for a student.
2. Generate a Mermaid.js mind map (graph TD) showing the key concepts and their relationships.

Format your response EXACTLY like this:
SUMMARY: <your 3-sentence summary here>
```mermaid
graph TD;
  A[Main Topic] --> B[Concept 1];
  A --> C[Concept 2];
  B --> D[Sub-concept];
```

NOTES:
{payload.text[:6000]}
"""
    response = gemini.generate_content(prompt)
    raw = response.text

    summary_match = re.search(r"SUMMARY:\s*(.+?)(?=```mermaid|$)", raw, re.DOTALL)
    summary  = summary_match.group(1).strip() if summary_match else raw[:300]
    mindmap  = extract_mermaid(raw)

    return {"summary": summary, "mindmap": mindmap}


@app.post("/predict")
async def predict(payload: PredictPayload):
    if not payload.notes_chunks or not payload.past_questions:
        raise HTTPException(400, "Missing notes or past questions.")

    notes_emb = embedder.encode(payload.notes_chunks)
    pq_emb    = embedder.encode(payload.past_questions)
    sim_matrix = cosine_similarity(notes_emb, pq_emb)
    max_scores = np.max(sim_matrix, axis=1)

    # Adaptive threshold: top 30% or score > 0.65, whichever is more generous
    threshold = max(0.65, float(np.percentile(max_scores, 70)))
    high_priority = np.where(max_scores >= threshold)[0].tolist()

    return {
        "high_priority_indices": high_priority,
        "threshold_used": round(threshold, 3),
        "scores": max_scores.round(3).tolist(),
    }


@app.post("/chat")
async def chat(payload: ChatPayload):
    require_gemini()
    if not payload.question.strip():
        raise HTTPException(400, "Question is empty.")

    ctx = payload.context.strip()
    prompt = f"""You are a brilliant but approachable academic tutor helping an engineering student understand their course material.

{"CONTEXT (from the student's notes):\n" + ctx[:5000] if ctx else "No specific notes context was provided."}

STUDENT QUESTION: {payload.question}

Instructions:
- Answer concisely and clearly, using the context if relevant.
- If the student asks to "explain like I'm 5", use a simple analogy.
- If the topic might appear in an exam, flag it briefly.
- Never refuse or hedge excessively. Be helpful.
"""
    response = gemini.models.generate_content(
    model="gemini-1.5-pro",
    contents=prompt)
    return {"answer": response.text}