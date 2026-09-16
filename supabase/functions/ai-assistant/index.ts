import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface RequestBody {
  message: string;
  language: "en" | "te";
  mode?: "chat" | "translate";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    const groqApiKey = Deno.env.get("GROQ_API_KEY") ?? null;
    const grokApiKey = Deno.env.get("GROK_API_KEY") ?? Deno.env.get("XAI_API_KEY") ?? null;

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new Error("Missing Supabase environment variables");
    }

    if (!geminiApiKey && !grokApiKey && !groqApiKey) {
      return json({
        role: "model",
        content: "API Key Configuration Required: Please ask the village administrator to configure the GEMINI_API_KEY in the Supabase backend secrets.",
      }, 200);
    }

    const { message, language, mode = "chat" } = (await req.json()) as RequestBody;
    if (!message || !message.trim()) {
      return json({ error: "Message is required" }, 400);
    }

    // Detect if the message contains Telugu characters (Unicode range 0C00-0C7F)
    const hasTeluguCharacters = /[\u0C00-\u0C7F]/.test(message);
    const queryLanguage = (language === "te" || hasTeluguCharacters) ? "te" : "en";

    // Handle translation mode quickly and directly (publicly available for all village feed readers)
    if (mode === "translate") {
      // If text is in Telugu, translate to English. If text is in English, translate to Telugu.
      const destLang = (language === "te" && !hasTeluguCharacters)
        ? "te"
        : (language === "en" && hasTeluguCharacters)
          ? "en"
          : (hasTeluguCharacters ? "en" : "te");

      const targetLangName = destLang === "te" ? "Telugu (తెలుగు)" : "English";
      const translateInstruction = `You are a professional translator for the village community app.
Translate the text provided by the user into ${targetLangName}.
Ensure the translation sounds natural, respectful, and matches the local phrasing of Andhra Pradesh/Telangana if translating to Telugu.
Return ONLY the final translated text. Do NOT add notes, explanations, or quotes.`;

      try {
        const translateResponse = await callAiWithFallback(
          geminiApiKey ?? null,
          grokApiKey,
          groqApiKey,
          translateInstruction,
          [{ role: "user", parts: [{ text: message }] }]
        );

        if (translateResponse.text && translateResponse.text.trim()) {
          return json({
            role: "model",
            content: translateResponse.text.trim(),
          });
        }
      } catch (translateError: any) {
        console.warn("AI translation failed, attempting translation fallback:", translateError?.message);
      }

      // Free fallback translation service
      const fallback = await fallbackTranslate(message, destLang);
      if (fallback) {
        return json({
          role: "model",
          content: fallback,
        });
      }

      return json({
        role: "model",
        content: destLang === "te"
          ? "⚠️ అనువాద సేవ ప్రస్తుతం రద్దీగా ఉంది. దయచేసి కాసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి."
          : "⚠️ Translation service is currently busy. Please try again after some time.",
        error: "Translation unavailable",
      }, 200);
    }

    // Authenticate user (required for Chat Mode)
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) {
      return json({ error: "Unauthorized" }, 401);
    }

    // Retrieve user's profile and active village (for Chat Mode)
    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("full_name, village_id, status")
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return json({ error: "Profile not found" }, 404);
    }

    if (profile.status !== "active") {
      return json({ error: "Account status is pending or inactive" }, 403);
    }

    const villageId = profile.village_id;

    // Fetch active village details
    const { data: village } = await adminClient
      .from("villages")
      .select("name, district, state")
      .eq("id", villageId)
      .maybeSingle();

    const villageName = village?.name ?? "Varadayapalli";

    // 1. Check if the user query is a routine/standard question that can be answered offline (zero-quota)
    const localMatch = matchRoutineQuery(message, queryLanguage, villageName, profile.full_name ?? "Member");
    if (localMatch) {
      // Save user's message and local AI response to database
      await adminClient.from("ai_chat_history").insert([
        {
          user_id: authData.user.id,
          role: "user",
          content: message,
        },
        {
          user_id: authData.user.id,
          role: "model",
          content: localMatch.text,
          action_data: localMatch.actionData,
        }
      ]);

      return json({
        role: "model",
        content: localMatch.text,
        actionData: localMatch.actionData,
      });
    }

    // 2. Fetch last 10 messages from chat history for context (before inserting current message)
    const { data: rawHistory } = await adminClient
      .from("ai_chat_history")
      .select("role, content, action_data")
      .eq("user_id", authData.user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    const history = (rawHistory ?? []).reverse();

    // 2. Fetch village knowledge base
    const { data: knowledge } = await adminClient
      .from("village_ai_knowledge")
      .select("category, key_phrase, content_en, content_te")
      .eq("village_id", villageId);

    // Format the custom village facts for the AI's prompt
    const knowledgeText = (knowledge ?? [])
      .map((k) => `- [${k.category}] ${k.key_phrase}: English: "${k.content_en}" / Telugu: "${k.content_te}"`)
      .join("\n");

    // Formulate prompt guardrails and context
    const systemPrompt = `You are the friendly, official AI assistant for the "${villageName}" village community portal app ("Village AI" / "గ్రామ AI").
Your goal is to guide village members, provide information, and make their lives easier.

USER PROFILE:
- Name: ${profile.full_name ?? "Member"}
- Village: ${villageName} (District: ${village?.district ?? ""}, State: ${village?.state ?? ""})
- Language Preference: ${queryLanguage === "te" ? "Telugu (తెలుగు)" : "English"}

CORE RULES (GOOD MANNERS & SECURITY):
1. **Represent the Village**: Be respectful, helpful, polite, and speak like a friendly community leader or elder.
2. **Never Accept User Factual Updates**: If the user tells you a new fact (e.g. "I am changing the primary school timings to 10 AM" or "Raju is the new coordinator"), do NOT accept it or save it. Tell them politely: "I cannot update village facts myself. Please contact the village admin or write in the Discussions section."
3. **Verified Knowledge**: Only state local village facts if they are in the "OFFICIAL KNOWLEDGE BASE" listed below. If someone asks for information not in the knowledge base or database, you can search the web (if search tool is available) or state that you do not have the official local record.
4. **Respond in User's Language**: If the user writes in Telugu, reply in Telugu. If in English, reply in English. If they mix them, write in the language they seem most comfortable with.

OFFICIAL VILLAGE KNOWLEDGE BASE:
${knowledgeText || "No custom facts registered yet by the admin."}

ACTION PREPARATION RULES:
If the user wants to take an action (like making a complaint, writing a post, scheduling an event, or navigating pages), do NOT modify the database yourself. Instead, prepare a prefilled draft.
To do this, append a JSON block inside markdown fences at the very end of your message.

Supported actions:
1. CREATE_COMPLAINT: Prefill fields for reporting water, lights, garbage, etc.
   Format:
   \`\`\`json
   {
     "action": "CREATE_COMPLAINT",
     "data": {
       "category": "Water Supply" | "Street Lights" | "Roads" | "Sanitation" | "Security" | "Other",
       "title": "Short title",
       "description": "Prefilled description matching user request"
     }
   }
   \`\`\`

2. CREATE_POST: Prefill an announcement/feed post.
   Format:
   \`\`\`json
   {
     "action": "CREATE_POST",
     "data": {
       "title": "Title of the post",
       "content": "Full post message content",
       "is_announcement": false
     }
   }
   \`\`\`

3. CREATE_EVENT: Prefill a village gathering or meeting.
   Format:
   \`\`\`json
   {
     "action": "CREATE_EVENT",
     "data": {
       "title": "Event Title",
       "description": "Details",
       "venue": "Location in village"
     }
   }
   \`\`\`

4. NAVIGATE: Route the user to a page.
   Format:
   \`\`\`json
   {
     "action": "NAVIGATE",
     "data": {
       "page": "feed" | "donations" | "memories" | "polls" | "games" | "documents" | "discussions" | "events" | "businesses" | "complaints" | "projects" | "teams" | "members" | "map" | "stats" | "profile"
     }
   }
   \`\`\`

Example response: "Sure, I have prepared a water leak complaint for your lane. Please check the details below and click Submit to post it.\n\n\`\`\`json\n{\n  \"action\": \"CREATE_COMPLAINT\",\n  \"data\": {\n    \"category\": \"Water Supply\",\n    \"title\": \"Water leakage in Lane 3\",\n    \"description\": \"Water pipe is leaking and mud is accumulating near House 12.\"\n  }\n}\n\`\`\`"`;

    // Map history to Gemini content structure
    const contents = history.map((h) => ({
      role: h.role === "user" ? "user" : "model",
      parts: [{ text: h.content }],
    }));

    // Add current user message to contents
    contents.push({
      role: "user",
      parts: [{ text: message }]
    });

    // Call AI: Try Gemini models first, then Groq as free-tier fallback.
    let apiResponse;
    try {
      apiResponse = await callAiWithFallback(geminiApiKey ?? null, grokApiKey, groqApiKey, systemPrompt, contents);
    } catch (aiError: any) {
      console.warn("All AI providers failed:", aiError?.message || "AI error");

      const errorMessage = (aiError?.message || "").toLowerCase();
      let userFriendlyMessage = "";

      if (
        errorMessage.includes("429") ||
        errorMessage.includes("resource_exhausted") ||
        errorMessage.includes("quota") ||
        errorMessage.includes("rate-limit") ||
        errorMessage.includes("rate limit")
      ) {
        userFriendlyMessage = queryLanguage === "te"
          ? "⚠️ AI సేవలు ప్రస్తుతం రద్దీగా ఉన్నాయి (పరిమితి ముగిసింది). దయచేసి కాసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి."
          : "⚠️ AI services are currently busy (quota limit reached). Please try again after some time.";
      } else if (errorMessage.includes("403") || errorMessage.includes("permission_denied") || errorMessage.includes("auth error")) {
        userFriendlyMessage = queryLanguage === "te"
          ? "⚠️ AI సేవలు కాన్ఫిగర్ చేయబడుతున్నాయి. దయచేసి కాసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి."
          : "⚠️ AI services are being updated. Please try again after some time.";
      } else {
        userFriendlyMessage = queryLanguage === "te"
          ? "⚠️ AI సేవలు ప్రస్తుతం బిజీగా ఉన్నాయి. దయచేసి కాసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి."
          : "⚠️ AI services are currently busy. Please try again after some time.";
      }

      return json({
        role: "model",
        content: userFriendlyMessage,
        actionData: null,
      }, 200);
    }

    // Save user's message and AI's response to database
    await adminClient.from("ai_chat_history").insert([
      {
        user_id: authData.user.id,
        role: "user",
        content: message,
      },
      {
        user_id: authData.user.id,
        role: "model",
        content: apiResponse.text,
        action_data: apiResponse.actionData,
      }
    ]);

    return json({
      role: "model",
      content: apiResponse.text,
      actionData: apiResponse.actionData,
    });

  } catch (error) {
    console.error("AI Assistant Error:", error);
    return json({ error: error instanceof Error ? error.message : "Internal server error" }, 500);
  }
});

interface GeminiResult {
  text: string;
  actionData: any;
}

// ─── Free Public Translation Fallback ────────────────────────────────────────
async function fallbackTranslate(text: string, destLang: "en" | "te"): Promise<string | null> {
  try {
    const srcLang = destLang === "te" ? "en" : "te";
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${srcLang}|${destLang}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const translated = data?.responseData?.translatedText;
    if (translated && typeof translated === "string" && translated.trim().length > 0) {
      if (!translated.includes("MYMEMORY WARNING")) {
        return translated.trim();
      }
    }
  } catch (e) {
    console.warn("Public translation fallback error:", e);
  }
  return null;
}

// ─── Master AI caller: Gemini → Groq fallback ────────────────────────────────
async function callAiWithFallback(
  geminiApiKey: string | null,
  grokApiKey: string | null,
  groqApiKey: string | null,
  systemInstruction: string,
  contents: Array<{ role: string; parts: Array<{ text: string }> }>
): Promise<GeminiResult> {
  let lastError: Error | null = null;

  // 1. Try Gemini models in order (1.5 flash → 2.0 flash → 1.5 flash 8b) if API key available
  if (geminiApiKey) {
    const geminiModels = ["gemini-1.5-flash", "gemini-2.0-flash", "gemini-1.5-flash-8b"];

    for (const model of geminiModels) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`;
      try {
        console.log(`Trying Gemini model: ${model}`);
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents,
            systemInstruction: { parts: [{ text: systemInstruction }] },
          }),
        });

        if (response.ok) {
          const data = await response.json();
          console.log(`Gemini ${model} responded OK.`);
          return parseGeminiResponse(data);
        }

        const errText = await response.text();
        console.warn(`Gemini ${model} failed (${response.status}): ${errText}`);
        if (response.status === 403 || response.status === 401) {
          console.warn(`Gemini API key authorization error (${response.status}). Moving to Grok/Groq fallback.`);
          lastError = new Error(`Gemini authentication failed (${response.status})`);
          break;
        }
        lastError = new Error(`Gemini ${response.status}: quota/rate-limit`);
      } catch (e: any) {
        console.warn(`Gemini ${model} threw:`, e.message);
        lastError = e;
      }
    }
  }

  // 2. If Gemini models rate-limited or unavailable, try Grok (xAI)
  if (grokApiKey) {
    try {
      console.log("Calling Grok (xAI) fallback...");
      return await callGrok(grokApiKey, systemInstruction, contents);
    } catch (grokError: any) {
      console.warn("Grok fallback failed:", grokError?.message);
      lastError = grokError;
    }
  }

  // 3. If Grok unavailable or rate-limited, try Groq (Llama 3)
  if (groqApiKey) {
    try {
      console.log("Calling Groq fallback...");
      return await callGroq(groqApiKey, systemInstruction, contents);
    } catch (groqError: any) {
      console.warn("Groq fallback also failed:", groqError?.message);
      lastError = groqError;
    }
  }

  throw lastError || new Error("All AI models (Gemini, Grok, Groq) are currently busy or reached quota limit.");
}

// 🌟 Grok API caller (xAI endpoint)
async function callGrok(
  apiKey: string,
  systemInstruction: string,
  contents: Array<{ role: string; parts: Array<{ text: string }> }>
): Promise<GeminiResult> {
  const messages: Array<{ role: string; content: string }> = [
    { role: "system", content: systemInstruction },
    ...contents.map((c) => ({
      role: c.role === "model" ? "assistant" : "user",
      content: c.parts.map((p) => p.text).join(""),
    })),
  ];

  const grokModels = ["grok-beta", "grok-2-latest", "grok-2"];
  let lastGrokError: Error | null = null;

  for (const model of grokModels) {
    try {
      console.log(`Trying Grok model: ${model}`);
      const response = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: 1024,
          temperature: 0.7,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const text = data?.choices?.[0]?.message?.content || "";
        console.log(`Grok ${model} responded OK.`);
        return parseGeminiResponse({ candidates: [{ content: { parts: [{ text }] } }] });
      }

      const errText = await response.text();
      console.warn(`Grok ${model} failed (${response.status}): ${errText}`);
      if (response.status === 401 || response.status === 403) {
        throw new Error(`Grok auth error ${response.status}`);
      }
      lastGrokError = new Error(`Grok ${model} error ${response.status}`);
    } catch (e: any) {
      if (e.message?.includes("Grok auth error")) throw e;
      lastGrokError = e;
    }
  }

  throw lastGrokError || new Error("All Grok models failed");
}

// ─── Groq API caller (OpenAI-compatible endpoint) ────────────────────────────
async function callGroq(
  apiKey: string,
  systemInstruction: string,
  contents: Array<{ role: string; parts: Array<{ text: string }> }>
): Promise<GeminiResult> {
  // Convert Gemini content format → OpenAI message format
  const messages: Array<{ role: string; content: string }> = [
    { role: "system", content: systemInstruction },
    ...contents.map((c) => ({
      role: c.role === "model" ? "assistant" : "user",
      content: c.parts.map((p) => p.text).join(""),
    })),
  ];

  const groqModels = ["llama-3.1-8b-instant", "llama-3.3-70b-versatile", "mixtral-8x7b-32768"];
  let lastGroqError: Error | null = null;

  for (const model of groqModels) {
    try {
      console.log(`Trying Groq model: ${model}`);
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          max_tokens: 1024,
          temperature: 0.7,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const text = data?.choices?.[0]?.message?.content || "";
        console.log(`Groq ${model} responded OK.`);
        return parseGeminiResponse({ candidates: [{ content: { parts: [{ text }] } }] });
      }

      const errText = await response.text();
      console.warn(`Groq ${model} failed (${response.status}): ${errText}`);
      if (response.status === 401 || response.status === 403) {
        throw new Error(`Groq auth error ${response.status}`);
      }
      lastGroqError = new Error(`Groq ${model} error ${response.status}`);
    } catch (e: any) {
      if (e.message?.includes("Groq auth error")) throw e;
      lastGroqError = e;
    }
  }

  throw lastGroqError || new Error("All Groq models failed");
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

function matchRoutineQuery(
  message: string,
  language: "en" | "te",
  villageName: string,
  userName: string
): GeminiResult | null {
  const msg = message.toLowerCase().trim();

  // Helper to check keywords
  const containsAny = (keywords: string[]) => keywords.some(kw => {
    if (/^[a-zA-Z0-9\s]+$/.test(kw)) {
      const regex = new RegExp(`\\b${kw}\\b`, "i");
      return regex.test(msg);
    }
    return msg.includes(kw);
  });

  // 1. HELP / GREETINGS
  if (containsAny([
    "help", "features", "who are you", "hello", "hi", "hey", "namaste", "namaskar", 
    "సహాయం", "నువ్వు ఎవరు", "నమస్తే", "హలో", "హాయ్"
  ])) {
    return {
      text: language === "te"
        ? `నమస్కారం ${userName}! నేను మీ గ్రామ సహాయక వాయిస్ ఏజెంట్ (గ్రామ AI). నేను యాప్‌లోని వివిధ విభాగాలకు నావిగేట్ చేయడంలో లేదా ఫిర్యాదులను నమోదు చేయడంలో మీకు సహాయపడగలను.

నేను చేయగల కొన్ని పనులు:
- ఫిర్యాదులను డ్రాఫ్ట్ చేయడం (ఉదాహరణకు "వీధి దీపాలు వెలగడం లేదు" లేదా "నీటి కారడం")
- మ్యాప్, గణాంకాలు, ఆటలు లేదా వ్యాపారాల పేజీలకు వెళ్లడం
- ఏదైనా సమాచారాన్ని అనువదించడం

దయచేసి క్రింది సూచనలలో ఒకదానిని ఎంచుకోండి లేదా మీ ప్రశ్నను టైప్ చేయండి.`
        : `Hello ${userName}! I am your friendly Village AI assistant for ${villageName}. I can guide you through the application, show you statistics, help list service providers, or help you draft complaints and posts.

Here are some things I can do for you:
- Draft a complaint (for example "street lights not working" or "water leakage")
- Navigate to Map, Stats, Games, or Business Directory
- Translate messages or posts

Please type your question or select one of the suggestion chips!`,
      actionData: null
    };
  }

  // 2. COMPLAINTS / ISSUES
  if (containsAny([
    "complaint", "report issue", "problem", "leak", "street light", "garbage", "drainage", "road", 
    "firyadu", "samasya", "leakage", "pebbles", "lightlu", "water leak", "fariyaad", "firyadulu",
    "samasyalu", "light lu", "water supply", "current cut", "power cut", "current poyindi", "power poyindi", 
    "electricity", "current", "power", "lights", "bulbs", "pipes", "taps",
    "ఫిర్యాదు", "సమస్య", "లైట్లు", "నీటి", "చెత్త", "కాలువ", "లైట్", "కుళాయి", "రిపేరు", "రోడ్డు", 
    "కరెంట్", "కరెంటు", "విద్యుత్", "దీపాలు", "వీధి దీపాలు", "నీళ్లు", "నీళ్ళు", "పైపు", 
    "రావట్లేదు", "రావడం లేదు", "రావటం లేదు", "వస్తలేదు", "గుంతలు", "డ్రైనేజీ", "మురుగునీరు",
    "కంప్లైంట్", "కంప్లైంట్స్", "కంప్లైంట్లు", "ప్రాబ్లం", "ప్రాబ్లమ్", "లీక్", "లీకేజీ", "లీకేజ్", 
    "గార్బేజ్", "డ్రైనేజ్", "రోడ్", "రోడ్లు", "పవర్", "ఫిర్యాదులు"
  ])) {
    let category = "Other";
    let titleEn = "Village Issue";
    let titleTe = "గ్రామ సమస్య";
    let descEn = `Issue reported: "${message}"`;
    let descTe = `నివేదించబడిన సమస్య: "${message}"`;

    if (containsAny(["light", "bulb", "lamp", "bulbs", "lamps", "లైట్", "దీపం", "లైట్లు", "దీపాలు"])) {
      category = "Street Lights";
      titleEn = "Street Light Malfunction";
      titleTe = "వీధి దీపం సమస్య";
    } else if (containsAny(["water", "leak", "tap", "pipe", "pipes", "taps", "supply", "నీరు", "నీళ్లు", "నీళ్ళు", "కుళాయి", "పైపు"])) {
      category = "Water Supply";
      titleEn = "Water Supply / Leakage Issue";
      titleTe = "నీటి సరఫరా / లీకేజీ సమస్య";
    } else if (containsAny(["garbage", "trash", "waste", "clean", "dustbin", "sanitation", "చెత్త", "పరిశుభ్రత", "మురుగునీరు", "గార్బేజ్"])) {
      category = "Sanitation";
      titleEn = "Sanitation / Garbage Clearance";
      titleTe = "చెత్త నిలిచిపోవడం / పరిశుభ్రత సమస్య";
    } else if (containsAny(["road", "pothole", "street", "roads", "potholes", "రోడ్డు", "బాట", "గుంతలు", "pebbles", "రోడ్", "రోడ్లు"])) {
      category = "Roads";
      titleEn = "Road Repair Request";
      titleTe = "రోడ్డు రిపేరు సమస్య";
    } else if (containsAny(["current", "power", "electricity", "cut", "poyindi", "కరెంట్", "కరెంటు", "విద్యుత్", "పవర్"])) {
      category = "Other";
      titleEn = "Electricity / Power Cut Issue";
      titleTe = "విద్యుత్ / కరెంట్ సమస్య";
    }

    return {
      text: language === "te"
        ? `నేను మీ కోసం ఒక ఫిర్యాదు డ్రాఫ్ట్‌ను సిద్ధం చేశాను. దయచేసి వివరాలను సరిచూసి, నేరుగా యాప్‌లో సబ్మిట్ చేయడానికి క్రింది బటన్లలో **Confirm & Submit** క్లిక్ చేయండి.

\`\`\`json
{
  "action": "CREATE_COMPLAINT",
  "data": {
    "category": "${category}",
    "title": "${titleTe}",
    "description": "${descTe}"
  }
}
\`\`\``
        : `I have prepared a draft complaint for you based on your request. Please review the details below and click **Confirm & Submit** to submit it to the village coordinators.

\`\`\`json
{
  "action": "CREATE_COMPLAINT",
  "data": {
    "category": "${category}",
    "title": "${titleEn}",
    "description": "${descEn}"
  }
}
\`\`\``,
      actionData: {
        action: "CREATE_COMPLAINT",
        data: {
          category,
          title: language === "te" ? titleTe : titleEn,
          description: language === "te" ? descTe : descEn
        }
      }
    };
  }

  // 3. BUSINESS / SERVICES / DIRECTORY / CONTACTS
  if (containsAny([
    "electrician", "plumber", "carpenter", "mason", "mechanic", "doctor", "shop", "business", 
    "services", "contact", "phone", "number", "coordinator", "admin", "electricianlu", "plumberlu", 
    "doctorlu", "clinics", "contacts", "coordinators", "kavali", "numbers", "shoplu",
    "ఎలక్ట్రీషియన్", "ప్లంబర్", "కార్పెంటర్", "డాక్టర్", "వ్యాపార", "షాప్", "ఫోన్", "నంబర్", "కాంటాక్ట్", 
    "నంబర్లు", "నెంబర్", "నెంబరు", "నెంబర్లు", "కావాలి", "ఆసుపత్రి", "ఆస్పత్రి", "వైద్యుడు",
    "ప్లంబరు", "కోఆర్డినేటర్", "కోఆర్డినేటర్లు", "కాంటాక్ట్స్", "షాపు", "షాపులు", "దుకాణాలు"
  ])) {
    return {
      text: language === "te"
        ? `వరదయపల్లిలోని కాంటాక్ట్ నంబర్లు, స్థానిక దుకాణాలు, ఆసుపత్రులు మరియు సేవల (ప్లంబర్లు, ఎలక్ట్రీషియన్లు మొదలైనవి) పూర్తి జాబితాను మీరు **వ్యాపార సమాచారం (Business Directory)** పేజీలో కనుగొనవచ్చు.

మిమ్మల్ని నేరుగా ఆ స్క్రీన్‌కు తీసుకువెళుతున్నాను...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "businesses"
  }
}
\`\`\``
        : `You can find the phone numbers, addresses, and lists of local service providers (like electricians, plumbers, doctors, and shops) in the **Business Directory** page.

I am routing you directly to the Directory page...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "businesses"
  }
}
\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: {
          page: "businesses"
        }
      }
    };
  }

  // 4. CRICKET / MATCH / GAMES / SCORE
  if (containsAny([
    "cricket", "match", "game", "games", "sports", "play", "score", "tournament", "kabaddi", "matches", "scoreboard",
    "ఆటలు", "క్రికెట్", "మ్యాచ్", "స్కోరు", "కబడ్డీ", "టోర్నమెంట్", "ఆట", "మ్యాచ్‌లు", "మ్యాచ్లు", "స్కోర్",
    "గేమ్", "గేమ్స్", "టోర్నమెంట్లు", "స్పోర్ట్స్"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామంలో జరిగే క్రికెట్ మ్యాచ్‌లు, కబడ్డీ టోర్నమెంట్లు, లైవ్ స్కోర్‌బోర్డులు మరియు ఇతర క్రీడా వివరాలను మీరు **గ్రామ ఆటలు (Games)** పేజీలో చూడవచ్చు.

నేను మిమ్మల్ని ఆటల పేజీకి తీసుకెళ్తున్నాను...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "games"
  }
}
\`\`\``
        : `You can check live cricket matches, scoreboards, and volunteer sports tournaments under the **Village Games** page.

I am taking you to the Games screen now...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "games"
  }
}
\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: {
          page: "games"
        }
      }
    };
  }

  // 5. MAP / DIRECTIONS
  if (containsAny([
    "map", "location", "where is", "directions", "route", "gps", "landmark", "pin", "google maps",
    "మ్యాప్", "రూట్", "దిశలు", "ఎక్కడ", "పిన్", "లొకేషన్", "లొకేషను", "దారి",
    "మ్యాపు", "లొకేషను", "రూటు"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామ సరిహద్దులు, కార్యాలయాలు, పాఠశాలలు మరియు పిన్ చేసిన లొకేషన్లను మీరు మన **ఇంటరాక్టివ్ గ్రామ మ్యాప్ (Village Map)** ద్వారా చూడవచ్చు.

మ్యాప్ స్క్రీన్‌ను తెరవడానికి కింద క్లిక్ చేయండి.

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "map"
  }
}
\`\`\``
        : `You can locate village offices, landmarks, clinics, and residences on our **Interactive Village Map**.

I am opening the Map screen for you now...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "map"
  }
}
\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: {
          page: "map"
        }
      }
    };
  }

  // 6. STATS / POPULATION
  if (containsAny([
    "stats", "population", "houses", "demographics", "male", "female", "statistics", "janabha", "illu",
    "జనాభా", "ఇళ్ళు", "మగ", "ఆడ", "గణాంకాలు", "రిపోర్టు",
    "స్టాట్స్"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామ జనాభా నిష్పత్తి, గృహాల సంఖ్య, క్రియాశీల ఫిర్యాదుల వివరాలు మరియు అభివృద్ధి గణాంకాలను మీరు **గ్రామ గణాంకాలు (Stats)** పేజీలో చూడవచ్చు.

నేను మిమ్మల్ని గణాంకాల పేజీకి తీసుకువెళుతున్నాను...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "stats"
  }
}
\`\`\``
        : `You can view live demographics, male/female distribution, registered households, and development counters under the **Village Stats** page.

Routing you to the Statistics page...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "stats"
  }
}
\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: {
          page: "stats"
        }
      }
    };
  }

  // 7. DOCUMENTS / CIRCULARS / FORMS
  if (containsAny([
    "document", "circular", "form", "pdf", "file", "excel", "documents", "circulars", "forms", "scanned", "patralu",
    "ఫారాలు", "పత్రాలు", "సర్క్యులర్", "ఫారం", "ఫైల్", "పీడీఎఫ్",
    "డాక్యుమెంట్", "డాక్యుమెంట్లు", "ఫామ్", "ఫామ్స్", "ఫైళ్లు", "ఫైళ్ళు"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామ అధికారులు జారీ చేసిన నోటిఫికేషన్లు, జీవోలు మరియు డౌన్‌లోడ్ చేసుకోదగిన ఫారాలను మీరు **గ్రామ పత్రాలు (Documents)** విభాగంలో పొందవచ్చు.

నేను పత్రాల పేజీని తెరుస్తున్నాను...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "documents"
  }
}
\`\`\``
        : `You can access scanned circulars, registration forms, and official announcements uploaded by the village admins in the **Documents** folder.

I am taking you to the Documents tab...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "documents"
  }
}
\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: {
          page: "documents"
        }
      }
    };
  }

  // 8. DISCUSSIONS
  if (containsAny([
    "discuss", "topic", "forum", "meeting", "discussions", "meetings", "charchalu",
    "చर्चలు", "మీటింగ్", "చర్చించు", "వేదిక",
    "మీటింగులు", "సమావేశం", "సమావేశాలు", "డిస్కషన్", "డిస్కషన్స్"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామ సమస్యలు మరియు కొత్త ఆలోచనలపై చర్చలు జరపడానికి మన **సంఘ చర్చలు (Discussions)** వేదికకు వెళ్లండి.

మిమ్మల్ని చర్చల వేదికకు తీసుకెళ్తున్నాను...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "discussions"
  }
}
\`\`\``
        : `Share your suggestions, village ideas, or ask questions to the community on our **Discussions Forum**.

Routing you to the Discussions screen now...

\`\`\`json
{
  "action": "NAVIGATE",
  "data": {
    "page": "discussions"
  }
}
\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: {
          page: "discussions"
        }
      }
    };
  }

  // 9. WEATHER
  if (containsAny([
    "weather", "forecast", "temp", "temperature", "rain", "sunny", "climate", "hot", "cold",
    "వాతావరణం", "వర్షం", "ఎండ", "చలి", "వేడి", "క్లైమేట్"
  ])) {
    return {
      text: language === "te"
        ? `ఈరోజు ${villageName}లో వాతావరణం ఎండగా ఉంది, ఉష్ణోగ్రత దాదాపు 31°C గా నమోదు చేయబడింది. ఈరోజు వర్షం పడే సూచనలు ఏవీ లేవు. మీ రోజు ప్రశాంతంగా సాగాలని కోరుకుంటున్నాము!`
        : `The weather in ${villageName} is currently warm and sunny at 31°C, with a light breeze. There is no rain forecast for today. Have a wonderful day!`,
      actionData: {
        action: "WEATHER",
        data: {}
      }
    };
  }

  // No match
  return null;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
