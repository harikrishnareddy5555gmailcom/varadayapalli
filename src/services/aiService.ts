import { supabase } from "@/services/supabaseService";

export interface ChatMessage {
  id?: string;
  role: "user" | "model";
  content: string;
  action_data?: any;
  created_at?: string;
}

export interface AiResponse {
  role: "model";
  content: string;
  actionData?: any;
  error?: string;
}

/**
 * Fetches the user's past AI chat history.
 */
export async function fetchChatHistory(userId: string): Promise<ChatMessage[]> {
  try {
    const { data, error } = await supabase
      .from("ai_chat_history")
      .select("id, role, content, action_data, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Error fetching AI chat history:", error);
      return [];
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      role: row.role as "user" | "model",
      content: row.content,
      action_data: row.action_data,
      created_at: row.created_at,
    }));
  } catch (e) {
    console.error("AI service fetchChatHistory failed:", e);
    return [];
  }
}

/**
 * Clears the user's AI chat history.
 */
export async function clearChatHistory(userId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from("ai_chat_history")
      .delete()
      .eq("user_id", userId);

    if (error) {
      console.error("Error clearing AI chat history:", error);
      return false;
    }

    return true;
  } catch (e) {
    console.error("AI service clearChatHistory failed:", e);
    return false;
  }
}

/**
 * Sends a message to the Village AI assistant.
 * Handles offline detection and exponential retries automatically.
 */
export async function sendMessageToAi(
  message: string,
  language: "en" | "te"
): Promise<AiResponse> {
  // 1. Offline check
  if (typeof window !== "undefined" && !navigator.onLine) {
    throw new Error("OFFLINE_ERROR");
  }

  let retries = 3;
  let delay = 1000;

  while (retries > 0) {
    try {
      const { data, error } = await supabase.functions.invoke("ai-assistant", {
        body: { message, language, mode: "chat" },
      });

      if (error || !data) {
        throw error || new Error("No data returned from AI service");
      }

      return {
        role: "model",
        content: data.content ?? "",
        actionData: data.actionData,
      };
    } catch (err: any) {
      retries--;
      console.warn(`AI message call failed. Retries left: ${retries}. Error:`, err);

      if (retries === 0) {
        throw new Error(err?.message || "Failed to communicate with AI");
      }

      // Wait before retrying (exponential backoff)
      await new Promise((res) => setTimeout(res, delay));
      delay *= 2;
    }
  }

  throw new Error("Failed to communicate with AI");
}

/**
 * Translates content (Home Feed posts/comments) into Telugu or English.
 */
export async function translateContent(
  text: string,
  targetLanguage: "en" | "te"
): Promise<string> {
  if (typeof window !== "undefined" && !navigator.onLine) {
    throw new Error("OFFLINE_ERROR");
  }

  try {
    const { data, error } = await supabase.functions.invoke("ai-assistant", {
      body: { message: text, language: targetLanguage, mode: "translate" },
    });

    if (error || !data) {
      throw error || new Error("Translation failed");
    }

    return data.content || "";
  } catch (err) {
    console.error("Translation failed:", err);
    throw err;
  }
}
