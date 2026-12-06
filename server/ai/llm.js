import "dotenv/config";
import { ChatMistralAI } from "@langchain/mistralai";

let llmInstance = null;

export function getLLM() {
  if (!llmInstance) {
    const apiKey = process.env.MISTRAL_API_KEY;
    if (!apiKey || /your[_-]|dummy-key/i.test(apiKey)) {
      throw new Error("MISTRAL_API_KEY is not configured");
    }
    llmInstance = new ChatMistralAI({
      apiKey: apiKey || "dummy-key",
      model: process.env.MISTRAL_MODEL || "mistral-small-latest",
      temperature: 0.3,
      maxRetries: 2,
    });
  }
  return llmInstance;
}

export default getLLM;
