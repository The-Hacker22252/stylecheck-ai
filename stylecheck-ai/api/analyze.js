// Vercel serverless function. Deployed automatically at POST /api/analyze
// when this project is deployed on Vercel — no separate server needed in
// production. (Local dev still uses server/index.js + Express, unchanged.)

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

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { imageBase64, mediaType } = req.body || {};

    if (!imageBase64 || !mediaType) {
      return res
        .status(400)
        .json({ error: "imageBase64 and mediaType are required" });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        error: "Server is missing GEMINI_API_KEY. Set it in Vercel project settings.",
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
    // limited) under high demand — both are transient, so retry a couple
    // times with a short backoff before giving up. Kept short here since
    // Vercel's free plan caps function execution at ~10s.
    const MAX_ATTEMPTS = 2;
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
      await new Promise((r) => setTimeout(r, 600));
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

    res.status(200).json(parsed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Unexpected server error" });
  }
}