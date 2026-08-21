import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

// Free tier: Google AI Studio (Gemini). No credit card required.
// Get a key at https://aistudio.google.com/apikey
const GEMINI_MODEL = "gemini-3.6-flash";

const SYSTEM_PROMPT = `You are a professional fashion stylist and image consultant reviewing a photo of someone's outfit.

Respond with STRICT JSON only — no markdown code fences, no commentary before or after, nothing but the JSON object. Match this exact shape:

{
  "styleLabel": "a short 2-4 word style archetype, e.g. 'Elevated Streetwear'",
  "overallScore": <number 1.0-10.0, one decimal place>,
  "colorHarmony": <integer 0-100, how well the colors work together>,
  "fitTailoring": <integer 0-100, how well the clothes fit the body>,
  "trendRelevance": <integer 0-100, how current the outfit reads today>,
  "checklist": [<exactly 5 short, specific, actionable improvement tips, each under 90 characters, ordered by impact>]
}

Be honest and specific — reference actual colors, garments, proportions, and fit issues you can see in the photo. Do not default to generic praise; if something is off, say so plainly in the checklist. Never include any text outside the JSON object.`;

app.post("/api/analyze", async (req, res) => {
  try {
    const { imageBase64, mediaType } = req.body || {};

    if (!imageBase64 || !mediaType) {
      return res
        .status(400)
        .json({ error: "imageBase64 and mediaType are required" });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "Server is missing GEMINI_API_KEY. Add it to server/.env",
      });
    }

    const callGemini = () =>
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": process.env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            system_instruction: {
              parts: [{ text: SYSTEM_PROMPT }],
            },
            contents: [
              {
                role: "user",
                parts: [
                  { text: "Analyze this outfit and return the JSON." },
                  {
                    inline_data: {
                      mime_type: mediaType,
                      data: imageBase64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
            },
          }),
        }
      );

    // Free-tier Gemini occasionally returns 503 (overloaded) or 429 (rate
    // limited) under high demand — both are transient, so retry a few times
    // with a short backoff before giving up.
    const MAX_ATTEMPTS = 3;
    let geminiRes;
    let lastErrText = "";
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      geminiRes = await callGemini();
      if (geminiRes.ok) break;

      lastErrText = await geminiRes.text();
      const isRetryable = geminiRes.status === 503 || geminiRes.status === 429;
      console.error(
        `Gemini API error (attempt ${attempt}/${MAX_ATTEMPTS}):`,
        geminiRes.status,
        lastErrText
      );

      if (!isRetryable || attempt === MAX_ATTEMPTS) break;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }

    if (!geminiRes.ok) {
      const isRetryable = geminiRes.status === 503 || geminiRes.status === 429;
      return res.status(502).json({
        error: isRetryable
          ? "The AI service is under heavy load right now. Please try again in a moment."
          : "Analysis service returned an error",
      });
    }

    const data = await geminiRes.json();
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const cleaned = rawText.replace(/```json|```/g, "").trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (e) {
      console.error("Failed to parse model output as JSON:", rawText);
      return res.status(502).json({ error: "Could not parse the analysis result" });
    }

    res.json(parsed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Unexpected server error" });
  }
});

app.get("/api/health", (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`StyleCheck AI backend running on http://localhost:${PORT}`);
});