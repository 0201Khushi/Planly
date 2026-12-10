import Groq from "groq-sdk";
import { applyRuleBasedExtraction } from "../lib/parse-utils.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { text } = req.body;

  if (!text || typeof text !== "string") {
    return res.status(400).json({ error: "Invalid input" });
  }

  try {
    const groq = new Groq({
      apiKey: process.env.GROQ_API_KEY,
    });

    // ================================
    // STEP 1: AI EXTRACTION
    // ================================
    const completion = await groq.chat.completions.create({
      model: "openai/gpt-oss-20b",
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `
You are a strict JSON generator.

Rules:
- Extract academic or event-related information
- Infer date, time, and venue if clearly present
- Generate a short, clean title (≤ 7 words)
- Move all extra details into notes
- Return ONLY valid JSON (no markdown, no text)

Schema:
{
  "title": string,
  "date": string,
  "time": string,
  "venue": string,
  "notes": string
}
          `.trim(),
        },
        {
          role: "user",
          content: text,
        },
      ],
    });

    const raw = completion.choices[0].message.content.trim();
    const parsed = JSON.parse(raw);
    return res.status(200).json(applyRuleBasedExtraction(text, parsed));

  } catch (err) {
    console.error("Parsing error:", err);

    return res.status(200).json(applyRuleBasedExtraction(text));
  }
}
