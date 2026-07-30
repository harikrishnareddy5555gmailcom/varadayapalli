import { describe, it, expect } from "vitest";

// Re-implement the pure Edge Function business logic for standalone unit testing
interface GeminiResult {
  text: string;
  actionData: any;
}

function parseGeminiResponse(data: any): GeminiResult {
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  let actionData = null;

  // Extract json action block if present
  try {
    const jsonMatch = text.match(/```json\s*([\s\S]*?)\s*```/);
    if (jsonMatch && jsonMatch[1]) {
      const parsed = JSON.parse(jsonMatch[1].trim());
      if (parsed?.action && parsed?.data) {
        actionData = parsed;
      }
    }
  } catch {
    // Ignore JSON parsing errors from chat text
  }

  return { text, actionData };
}

import { matchRoutineQuery } from "../services/aiAssistantHelpers";

describe("Edge Function Business Logic", () => {
  describe("parseGeminiResponse", () => {
    it("should return text and null actionData when no JSON block is present", () => {
      const input = {
        candidates: [
          {
            content: {
              parts: [{ text: "Hello! I am here to help you." }]
            }
          }
        ]
      };
      const result = parseGeminiResponse(input);
      expect(result.text).toBe("Hello! I am here to help you.");
      expect(result.actionData).toBeNull();
    });

    it("should successfully extract JSON block when candidate format matches", () => {
      const input = {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: 'Here is your draft complaint.\n```json\n{\n  "action": "CREATE_COMPLAINT",\n  "data": {\n    "category": "Water Supply",\n    "title": "Water Leak",\n    "description": "Pipe broken"\n  }\n}\n```'
                }
              ]
            }
          }
        ]
      };
      const result = parseGeminiResponse(input);
      expect(result.text).toContain("Here is your draft complaint.");
      expect(result.actionData).toEqual({
        action: "CREATE_COMPLAINT",
        data: {
          category: "Water Supply",
          title: "Water Leak",
          description: "Pipe broken"
        }
      });
    });

    it("should ignore actionData if JSON is malformed", () => {
      const input = {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: "Bad block.\n```json\n{\n  \"action\": \"CREATE_COMPLAINT\",\n  \"data\": {\n    \"category\": \n  }\n}\n```"
                }
              ]
            }
          }
        ]
      };
      const result = parseGeminiResponse(input);
      expect(result.text).toContain("Bad block.");
      expect(result.actionData).toBeNull();
    });
  });

  describe("matchRoutineQuery", () => {
    const user = "Ramesh";
    const village = "Varadayapalli";

    it("should match greetings and return help info (English)", () => {
      const query = "hello, who are you?";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.text).toContain("friendly Village AI assistant");
      expect(result!.text).toContain(user);
      expect(result!.actionData).toBeNull();
    });

    it("should match greetings and return help info (Telugu)", () => {
      const query = "నమస్తే";
      const result = matchRoutineQuery(query, "te", village, user);
      expect(result).not.toBeNull();
      expect(result!.text).toContain("నమస్కారం Ramesh!");
      expect(result!.actionData).toBeNull();
    });

    it("should match water supply issues and propose complaint (English)", () => {
      const query = "water leak in lane 2";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("CREATE_COMPLAINT");
      expect(result!.actionData.data.category).toBe("Water Supply");
      expect(result!.actionData.data.title).toBe("Water Supply / Leakage Issue");
    });

    it("should match light issues and propose complaint (Telugu)", () => {
      const query = "స్ట్రీట్ లైట్ బల్బ్ వెలగడం లేదు";
      const result = matchRoutineQuery(query, "te", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("CREATE_COMPLAINT");
      expect(result!.actionData.data.category).toBe("Street Lights");
      expect(result!.actionData.data.title).toBe("వీధి దీపం సమస్య");
    });

    it("should match plumbing directory search and navigate to businesses", () => {
      const query = "electrician number";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("NAVIGATE");
      expect(result!.actionData.data.page).toBe("businesses");
    });

    it("should match cricket score/sports and navigate to games", () => {
      const query = "cricket tournament matches";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("NAVIGATE");
      expect(result!.actionData.data.page).toBe("games");
    });

    it("should match maps and navigate to map", () => {
      const query = "show village map route";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("NAVIGATE");
      expect(result!.actionData.data.page).toBe("map");
    });

    it("should match stats and navigate to stats", () => {
      const query = "demographics population stats";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("NAVIGATE");
      expect(result!.actionData.data.page).toBe("stats");
    });

    it("should match documents and navigate to documents", () => {
      const query = "circulars GO download forms";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("NAVIGATE");
      expect(result!.actionData.data.page).toBe("documents");
    });

    it("should match discussions and navigate to discussions", () => {
      const query = "charchalu forums meetings";
      const result = matchRoutineQuery(query, "te", village, user);
      expect(result).not.toBeNull();
      expect(result!.actionData.action).toBe("NAVIGATE");
      expect(result!.actionData.data.page).toBe("discussions");
    });

    it("should match weather and return local weather details (English)", () => {
      const query = "what is the weather today?";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).not.toBeNull();
      expect(result!.text).toContain("The weather in Varadayapalli is currently warm and sunny");
      expect(result!.actionData.action).toBe("WEATHER");
    });

    it("should match weather and return local weather details (Telugu)", () => {
      const query = "ఈరోజు వాతావరణం ఎలా ఉంది?";
      const result = matchRoutineQuery(query, "te", village, user);
      expect(result).not.toBeNull();
      expect(result!.text).toContain("ఈరోజు Varadayapalliలో వాతావరణం ఎండగా ఉంది");
      expect(result!.actionData.action).toBe("WEATHER");
    });

    it("should return null for queries that do not match routing rules", () => {
      const query = "what is the recipe for Biryani?";
      const result = matchRoutineQuery(query, "en", village, user);
      expect(result).toBeNull();
    });
  });
});
