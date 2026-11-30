export async function callGeminiJSON<T>(prompt: string, modelOverride?: string): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY');

  const model = modelOverride || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const requestBody = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json' },
  });

  let lastError: Error | null = null;

  // Retry on transient 429/503 responses or JSON parse failures
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: requestBody,
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok) {
      const errText = await res.text();
      if ((res.status === 429 || res.status === 503) && attempt < 2) {
        lastError = new Error(`Gemini ${model} error ${res.status}: ${errText.slice(0, 200)}`);
        await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
        continue;
      }
      throw new Error(`Gemini ${model} error ${res.status}: ${errText.slice(0, 300)}`);
    }

    const data = await res.json();
    const rawText: string | undefined = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Empty response from Gemini');

    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    try {
      return JSON.parse(cleaned) as T;
    } catch {
      lastError = new Error(
        `Gemini returned invalid JSON (attempt ${attempt + 1}/3). Preview: ${cleaned.slice(0, 200)}`
      );
      if (attempt < 2) continue;
    }
  }

  throw lastError ?? new Error('Gemini JSON call failed after 3 attempts');
}
