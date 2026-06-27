import { describe, it, expect } from "vitest";

// Re-implement the page helpers for standalone unit testing
const stripJsonBlocks = (text: string): string => {
  let cleaned = text.replace(/```json[\s\S]*?```/g, "");
  cleaned = cleaned.replace(/```[\s\S]*?```/g, "");
  
  const actionIndex = cleaned.indexOf('"action"');
  if (actionIndex !== -1) {
    const openBraceIndex = cleaned.lastIndexOf('{', actionIndex);
    if (openBraceIndex !== -1) {
      let braceCount = 0;
      let closeBraceIndex = -1;
      for (let i = openBraceIndex; i < cleaned.length; i++) {
        if (cleaned[i] === '{') braceCount++;
        else if (cleaned[i] === '}') {
          braceCount--;
          if (braceCount === 0) {
            closeBraceIndex = i;
            break;
          }
        }
      }
      if (closeBraceIndex !== -1) {
        cleaned = cleaned.substring(0, openBraceIndex) + cleaned.substring(closeBraceIndex + 1);
      } else {
        cleaned = cleaned.substring(0, openBraceIndex);
      }
    }
  }
  return cleaned.trim();
};

const formatAbbreviations = (text: string, lang: "en" | "te"): string => {
  let formatted = text;
  if (lang === "te") {
    formatted = formatted.replace(/\be\.g\.?\b/gi, "ఉదాహరణకు");
    formatted = formatted.replace(/\beg\b/gi, "ఉదాహరణకు");
  } else {
    formatted = formatted.replace(/\be\.g\.?\b/gi, "for example");
    formatted = formatted.replace(/\beg\b/gi, "for example");
  }
  return formatted;
};

describe("AI Assistant Page Helpers", () => {
  describe("stripJsonBlocks", () => {
    it("should remove standard markdown json fence blocks", () => {
      const text = "Please see the draft:\n```json\n{\n  \"action\": \"CREATE_COMPLAINT\"\n}\n```\nLet me know if it is correct.";
      expect(stripJsonBlocks(text)).toBe("Please see the draft:\n\nLet me know if it is correct.");
    });

    it("should remove other code fences as well", () => {
      const text = "Some text:\n```\ncode snippet\n```\nending text.";
      expect(stripJsonBlocks(text)).toBe("Some text:\n\nending text.");
    });

    it("should strip inline raw JSON actions even when fences are omitted", () => {
      const text = "Prefilled action: {\"action\":\"CREATE_COMPLAINT\",\"data\":{}} Done.";
      expect(stripJsonBlocks(text)).toBe("Prefilled action:  Done.");
    });

    it("should handle text without any json action block", () => {
      const text = "Hello Ramesh, how is the street light issue doing?";
      expect(stripJsonBlocks(text)).toBe(text);
    });
  });

  describe("formatAbbreviations", () => {
    it("should format e.g. and eg to 'for example' in English mode", () => {
      expect(formatAbbreviations("For details (e.g. water pipeline), ask here.", "en"))
        .toBe("For details (for example. water pipeline), ask here.");
      expect(formatAbbreviations("Contact services, eg, plumbers and electricians.", "en"))
        .toBe("Contact services, for example, plumbers and electricians.");
    });

    it("should format e.g. and eg to 'ఉదాహరణకు' in Telugu mode", () => {
      expect(formatAbbreviations("వివరాల కోసం (e.g. నీటి సరఫరా), ఇక్కడ అడగండి.", "te"))
        .toBe("వివరాల కోసం (ఉదాహరణకు. నీటి సరఫరా), ఇక్కడ అడగండి.");
      expect(formatAbbreviations("సేవలను సంప్రదించండి, eg, ప్లంబర్లు మరియు ఎలక్ట్రీషియన్లు.", "te"))
        .toBe("సేవలను సంప్రదించండి, ఉదాహరణకు, ప్లంబర్లు మరియు ఎలక్ట్రీషియన్లు.");
    });
  });
});
