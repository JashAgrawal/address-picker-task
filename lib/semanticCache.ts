import { GoogleGenerativeAI } from "@google/generative-ai";

const API_KEY = process.env.NEXT_PUBLIC_GEMINI_API_KEY;

export async function checkSemanticCache(query: string, cacheKeys: string[]): Promise<string | null> {
    if (!API_KEY) {
        console.warn("Gemini API Key not found. Semantic cache disabled.");
        return null;
    }

    if (cacheKeys.length === 0) return null;

    try {
        const genAI = new GoogleGenerativeAI(API_KEY);
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

        const prompt = `
      You are a semantic similarity checker for address searches.
      I have a list of cached address queries: ${JSON.stringify(cacheKeys)}.
      The user is searching for: "${query}".
      Is the user's search semantically equivalent or referring to the same location as any of the cached queries?
      If yes, return the EXACT cached query string.
      If no, return "NO".
      Only return the string, no other text.
    `;

        const result = await model.generateContent(prompt);
        const response = result.response;
        const text = response.text().trim();

        if (text !== "NO" && cacheKeys.includes(text)) {
            return text;
        }
        return null;

    } catch (error) {
        console.error("Error checking semantic cache:", error);
        return null;
    }
}
