import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  fetchChatHistory,
  clearChatHistory,
  sendMessageToAi,
  translateContent
} from "../services/aiService";
import { supabase } from "../services/supabaseService";

vi.mock("../services/supabaseService", () => {
  const mockFrom = vi.fn();
  const mockInvoke = vi.fn();
  return {
    supabase: {
      from: mockFrom,
      functions: {
        invoke: mockInvoke,
      },
    },
  };
});

describe("aiService", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    // Default online
    Object.defineProperty(navigator, "onLine", {
      value: true,
      writable: true,
      configurable: true
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("fetchChatHistory", () => {
    it("should fetch chat history successfully", async () => {
      const mockData = [
        { id: "1", role: "user", content: "hello", action_data: null, created_at: "2026-06-27T00:00:00Z" },
        { id: "2", role: "model", content: "hi there", action_data: { action: "NAVIGATE" }, created_at: "2026-06-27T00:00:01Z" }
      ];

      const mockOrder = vi.fn().mockResolvedValue({ data: mockData, error: null });
      const mockEq = vi.fn().mockReturnValue({ order: mockOrder });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as any);

      const history = await fetchChatHistory("test-user");

      expect(supabase.from).toHaveBeenCalledWith("ai_chat_history");
      expect(mockSelect).toHaveBeenCalledWith("id, role, content, action_data, created_at");
      expect(mockEq).toHaveBeenCalledWith("user_id", "test-user");
      expect(mockOrder).toHaveBeenCalledWith("created_at", { ascending: true });
      expect(history).toEqual([
        { id: "1", role: "user", content: "hello", action_data: null, created_at: "2026-06-27T00:00:00Z" },
        { id: "2", role: "model", content: "hi there", action_data: { action: "NAVIGATE" }, created_at: "2026-06-27T00:00:01Z" }
      ]);
    });

    it("should return empty array on database error", async () => {
      const mockOrder = vi.fn().mockResolvedValue({ data: null, error: new Error("DB Error") });
      const mockEq = vi.fn().mockReturnValue({ order: mockOrder });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as any);

      const history = await fetchChatHistory("test-user");
      expect(history).toEqual([]);
    });

    it("should return empty array when exception is thrown", async () => {
      vi.mocked(supabase.from).mockImplementation(() => {
        throw new Error("Unexpected crash");
      });

      const history = await fetchChatHistory("test-user");
      expect(history).toEqual([]);
    });
  });

  describe("clearChatHistory", () => {
    it("should clear history successfully", async () => {
      const mockEq = vi.fn().mockResolvedValue({ error: null });
      const mockDelete = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ delete: mockDelete } as any);

      const success = await clearChatHistory("test-user");

      expect(supabase.from).toHaveBeenCalledWith("ai_chat_history");
      expect(mockDelete).toHaveBeenCalled();
      expect(mockEq).toHaveBeenCalledWith("user_id", "test-user");
      expect(success).toBe(true);
    });

    it("should return false on database failure", async () => {
      const mockEq = vi.fn().mockResolvedValue({ error: new Error("DB Delete Error") });
      const mockDelete = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ delete: mockDelete } as any);

      const success = await clearChatHistory("test-user");
      expect(success).toBe(false);
    });
  });

  describe("sendMessageToAi", () => {
    it("should throw error immediately if offline", async () => {
      Object.defineProperty(navigator, "onLine", { value: false, configurable: true });

      await expect(sendMessageToAi("hello", "en")).rejects.toThrow("OFFLINE_ERROR");
      expect(supabase.functions.invoke).not.toHaveBeenCalled();
    });

    it("should call edge function and return response if successful", async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: { content: "Hello from AI", actionData: { action: "NAVIGATE", data: { page: "feed" } } },
        error: null
      } as any);

      const response = await sendMessageToAi("hello", "en");

      expect(supabase.functions.invoke).toHaveBeenCalledWith("ai-assistant", {
        body: { message: "hello", language: "en", mode: "chat" }
      });
      expect(response).toEqual({
        role: "model",
        content: "Hello from AI",
        actionData: { action: "NAVIGATE", data: { page: "feed" } }
      });
    });

    it("should retry with exponential backoff on failure and succeed if subsequent attempt succeeds", async () => {
      // First attempt fails, second succeeds
      vi.mocked(supabase.functions.invoke)
        .mockRejectedValueOnce(new Error("Timeout"))
        .mockResolvedValueOnce({
          data: { content: "Success after retry", actionData: null },
          error: null
        } as any);

      const promise = sendMessageToAi("hello", "en");

      // Advance timers to trigger the backoff wait
      await vi.advanceTimersByTimeAsync(1000);

      const response = await promise;

      expect(supabase.functions.invoke).toHaveBeenCalledTimes(2);
      expect(response.content).toBe("Success after retry");
    });

    it("should throw error after exhausting all 3 retries", async () => {
      vi.mocked(supabase.functions.invoke).mockRejectedValue(new Error("Persistent error"));

      const promise = sendMessageToAi("hello", "en");

      // Set up the rejection expectation to handle the rejection asynchronously
      const rejectionPromise = expect(promise).rejects.toThrow("Persistent error");

      // Attempt 1 fails -> wait 1000ms
      await vi.advanceTimersByTimeAsync(1000);
      // Attempt 2 fails -> wait 2000ms
      await vi.advanceTimersByTimeAsync(2000);
      // Attempt 3 fails -> throws

      await rejectionPromise;
      expect(supabase.functions.invoke).toHaveBeenCalledTimes(3);
    });
  });

  describe("translateContent", () => {
    it("should throw error if offline", async () => {
      Object.defineProperty(navigator, "onLine", { value: false, configurable: true });

      await expect(translateContent("hello", "te")).rejects.toThrow("OFFLINE_ERROR");
      expect(supabase.functions.invoke).not.toHaveBeenCalled();
    });

    it("should translate content successfully", async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: { content: "నమస్తే" },
        error: null
      } as any);

      const result = await translateContent("hello", "te");

      expect(supabase.functions.invoke).toHaveBeenCalledWith("ai-assistant", {
        body: { message: "hello", language: "te", mode: "translate" }
      });
      expect(result).toBe("నమస్తే");
    });

    it("should throw error when translation fails", async () => {
      vi.mocked(supabase.functions.invoke).mockResolvedValue({
        data: null,
        error: new Error("Translation service down")
      } as any);

      await expect(translateContent("hello", "te")).rejects.toThrow("Translation service down");
    });
  });
});
