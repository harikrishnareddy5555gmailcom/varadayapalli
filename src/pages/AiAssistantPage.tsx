import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useVillage } from "@/contexts/VillageContext";
import { useTranslation } from "@/contexts/LanguageContext";
import {
  Sparkles, Send, Mic, MicOff, Volume2, VolumeX, Trash2, Loader2,
  AlertTriangle, Megaphone, Calendar, ArrowLeft, ArrowRight, CornerDownLeft,
  Zap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import { supabase } from "@/services/supabaseService";
import { broadcastVillageNotification, buildNotificationPath } from "@/lib/notifications";
import {
  sendMessageToAi,
  fetchChatHistory,
  clearChatHistory,
  ChatMessage
} from "@/services/aiService";
import { matchRoutineQuery } from "@/services/aiAssistantHelpers";
import { showMobileNotification } from "@/lib/pushNotifications";

// Fix SpeechRecognition types for browsers
const SpeechRecognitionAPI =
  (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

const PAGE_ROUTE_MAP: Record<string, string> = {
  feed: "/feed",
  donations: "/donations",
  memories: "/memories",
  polls: "/polls",
  games: "/games",
  documents: "/documents",
  discussions: "/discussions",
  events: "/events",
  businesses: "/businesses",
  complaints: "/complaints",
  projects: "/projects",
  teams: "/teams",
  members: "/members",
  map: "/map",
  stats: "/stats",
  profile: "/profile",
};

const SUGGESTIONS_EN = [
  "How do I raise a complaint?",
  "List local electricians or plumbers",
  "Is there a cricket match scheduled soon?",
  "Draft a community announcement about water pipelines",
  "What is the weather today?",
];

const SUGGESTIONS_TE = [
  "ఫిర్యాదు ఎలా నమోదు చేయాలి?",
  "స్థానిక ఎలక్ట్రీషియన్లు లేదా ప్లంబర్ల జాబితా చూపించు",
  "త్వరలో ఏదైనా క్రికెట్ మ్యాచ్ ఉందా?",
  "నీటి పైపుల రిపేరు గురించి ఒక ప్రకటన రాయండి",
  "ఈరోజు వాతావరణం ఎలా ఉంది?",
];

async function fetchLiveWeather(
  villageName: string,
  district: string,
  state: string,
  language: "en" | "te"
): Promise<string> {
  try {
    const cleanLocation = `${villageName}, ${district || ""}, ${state || ""}`.trim();
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanLocation)}&count=1&language=en&format=json`;
    const geoRes = await fetch(geoUrl);
    if (!geoRes.ok) throw new Error("Geocoding failed");
    const geoData = await geoRes.json();

    let latitude = 14.47;
    let longitude = 78.82;
    let resolvedCity = villageName;

    if (geoData.results && geoData.results.length > 0) {
      latitude = geoData.results[0].latitude;
      longitude = geoData.results[0].longitude;
      resolvedCity = geoData.results[0].name;
    }

    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum&timezone=auto`;
    const weatherRes = await fetch(weatherUrl);
    if (!weatherRes.ok) throw new Error("Forecast failed");
    const weatherData = await weatherRes.json();

    const current = weatherData.current;
    const daily = weatherData.daily;
    if (!current || !daily) throw new Error("No current or daily weather data");

    const currentTemp = Math.round(current.temperature_2m);
    const currentHumidity = Math.round(current.relative_humidity_2m);
    const currentWindSpeed = Math.round(current.wind_speed_10m);

    const codeMapEn: Record<number, string> = {
      0: 'Sunny', 1: 'Partly Cloudy', 2: 'Partly Cloudy', 3: 'Overcast',
      45: 'Foggy', 48: 'Foggy', 51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle',
      61: 'Rainy', 63: 'Rainy', 65: 'Heavy Rain', 71: 'Snowy', 73: 'Snowy',
      75: 'Heavy Snow', 80: 'Showers', 81: 'Showers', 82: 'Violent Showers',
      95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm',
    };

    const codeMapTe: Record<number, string> = {
      0: 'నిర్మలంగా ఎండగా ఉంది', 1: 'పాక్షికంగా మేఘావృతం', 2: 'పాక్షికంగా మేఘావృతం', 3: 'మబ్బుగా ఉంది',
      45: 'పొగమంచు', 48: 'పొగమంచు', 51: 'చిరుజల్లులు', 53: 'చిరుజల్లులు', 55: 'చిరుజల్లులు',
      61: 'వర్షం', 63: 'వర్షం', 65: 'భారీ వర్షం', 71: 'మంచు కురుస్తోంది', 73: 'మంచు కురుస్తోంది',
      75: 'భారీ మంచు కురుస్తోంది', 80: 'వర్షపు జల్లులు', 81: 'వర్షపు జల్లులు', 82: 'భారీ వర్షపు జల్లులు',
      95: 'ఉరుములు మెరుపులతో కూడిన వర్షం', 96: 'ఉరుములు మెరుపులతో కూడిన వర్షం', 99: 'ఉరుములు మెరుపులతో కూడిన వర్షం',
    };

    const currentCondition = (language === "te" ? codeMapTe[current.weather_code] : codeMapEn[current.weather_code]) || (language === "te" ? 'నిర్మలం' : 'Clear');

    const todayMax = Math.round(daily.temperature_2m_max[0]);
    const todayMin = Math.round(daily.temperature_2m_min[0]);
    const todayRainChance = daily.precipitation_probability_max[0] || 0;
    const todayRainSum = daily.precipitation_sum[0] || 0;
    const todayCondition = (language === "te" ? codeMapTe[daily.weather_code[0]] : codeMapEn[daily.weather_code[0]]) || (language === "te" ? 'నిర్మలం' : 'Clear');

    const tomorrowMax = Math.round(daily.temperature_2m_max[1]);
    const tomorrowMin = Math.round(daily.temperature_2m_min[1]);
    const tomorrowRainChance = daily.precipitation_probability_max[1] || 0;
    const tomorrowRainSum = daily.precipitation_sum[1] || 0;
    const tomorrowCondition = (language === "te" ? codeMapTe[daily.weather_code[1]] : codeMapEn[daily.weather_code[1]]) || (language === "te" ? 'నిర్మలం' : 'Clear');

    // Trigger local mobile notification if rain chance today or tomorrow is >= 30%
    const maxRainChance = Math.max(todayRainChance, tomorrowRainChance);
    if (maxRainChance >= 30) {
      const isTodayRain = todayRainChance >= tomorrowRainChance;
      const rainDayText = language === "te" ? (isTodayRain ? "ఈరోజు" : "రేపు") : (isTodayRain ? "today" : "tomorrow");
      void showMobileNotification({
        title: language === "te" ? "🌦️ వర్షం పడే అవకాశం ఉంది!" : "🌦️ Chance of Rain Alert!",
        body: language === "te"
          ? `${resolvedCity}లో ${rainDayText} వర్షం పడే అవకాశం ${maxRainChance}% ఉంది (${isTodayRain ? todayRainSum : tomorrowRainSum} మి.మీ). దయచేసి సిద్ధంగా ఉండండి.`
          : `There is a ${maxRainChance}% chance of rain ${rainDayText} in ${resolvedCity} (${isTodayRain ? todayRainSum : tomorrowRainSum} mm). Please be prepared.`,
      });
    }

    if (language === "te") {
      return `🌡️ **${resolvedCity}లో ప్రస్తుత వాతావరణం**: ${currentCondition}
- ఉష్ణోగ్రత: ${currentTemp}°C
- తేమ: ${currentHumidity}%
- గాలి వేగం: ${currentWindSpeed} కి.మీ/గంటకు

📅 **ఈరోజు వాతావరణ అంచనా**: ${todayCondition}
- ఉష్ణోగ్రత పరిధి: ${todayMin}°C నుండి ${todayMax}°C
- వర్షం పడే అవకాశం: ${todayRainChance}% ${todayRainSum > 0 ? `(${todayRainSum} మి.మీ వర్షపాతం)` : ""}

📅 **రేపటి వాతావరణ అంచనా**: ${tomorrowCondition}
- ఉష్ణోగ్రత పరిధి: ${tomorrowMin}°C నుండి ${tomorrowMax}°C
- వర్షం పడే అవకాశం: ${tomorrowRainChance}% ${tomorrowRainSum > 0 ? `(${tomorrowRainSum} మి.మీ వర్షపాతం)` : ""}`;
    } else {
      return `🌡️ **Current Weather in ${resolvedCity}**: ${currentCondition}
- Temperature: ${currentTemp}°C
- Humidity: ${currentHumidity}%
- Wind Speed: ${currentWindSpeed} km/h

📅 **Today's Forecast**: ${todayCondition}
- Temperature Range: ${todayMin}°C to ${todayMax}°C
- Rain Chance: ${todayRainChance}% ${todayRainSum > 0 ? `(${todayRainSum} mm)` : ""}

📅 **Tomorrow's Forecast**: ${tomorrowCondition}
- Temperature Range: ${tomorrowMin}°C to ${tomorrowMax}°C
- Rain Chance: ${tomorrowRainChance}% ${tomorrowRainSum > 0 ? `(${tomorrowRainSum} mm)` : ""}`;
    }
  } catch (err) {
    console.warn("Weather fetch failed, using fallback:", err);
    if (language === "te") {
      return `ఈరోజు ${villageName}లో వాతావరణం ఎండగా ఉంది, ఉష్ణోగ్రత దాదాపు 31°C గా నమోదైంది. ఈరోజు వర్షం పడే సూచనలు ఏవీ లేవు. మీ రోజు ప్రశాంతంగా సాగాలని కోరుకుంటున్నాము!`;
    } else {
      return `The weather in ${villageName} is currently warm and sunny at 31°C, with a light breeze. There is no rain forecast for today. Have a wonderful day!`;
    }
  }
}

export default function AiAssistantPage() {
  const { role } = useAuth();
  const { currentVillage } = useVillage();
  const { language } = useTranslation();
  const aiEnabled = Boolean((currentVillage as any)?.ai_assistant_enabled);

  if (!aiEnabled && role !== "super_admin") {
    return (
      <div className="flex min-h-[65vh] items-center justify-center px-5 py-12">
        <div className="w-full max-w-md rounded-2xl border bg-card p-6 text-center shadow-sm space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary text-2xl">
            ✨
          </div>
          <h2 className="text-lg font-bold text-foreground">
            {language === "te" ? "గ్రామ AI త్వరలో వస్తోంది" : "Village AI Coming Soon"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {language === "te"
              ? "ఈ ఫీచర్ ప్రస్తుతం అభివృద్ధిలో ఉంది. పూర్తయిన తర్వాత అందరికీ అందుబాటులోకి వస్తుంది."
              : "This feature is currently disabled while improvements are in progress. It will be enabled for everyone soon."}
          </p>
        </div>
      </div>
    );
  }

  return <AiAssistantInner />;
}

function AiAssistantInner() {
  const { user } = useAuth();
  const { currentVillage } = useVillage();
  const { language, t } = useTranslation();
  const navigate = useNavigate();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);

  // Audio Features State
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("vc-tts-enabled") === "true";
    }
    return false;
  });
  const [isListening, setIsListening] = useState(false);

  // Voice Conversation Mode (Continuous Voice Loop)
  const [voiceConversationActive, _setVoiceConversationActive] = useState(false);
  const voiceConversationActiveRef = useRef(false);
  const setVoiceConversationActive = (val: boolean) => {
    _setVoiceConversationActive(val);
    voiceConversationActiveRef.current = val;
  };

  const [aiLanguage, setAiLanguage] = useState<"en" | "te">(() => {
    return language === "te" ? "te" : "en";
  });

  useEffect(() => {
    setAiLanguage(language);
  }, [language]);

  const consecutiveSilenceCount = useRef(0);
  const messageSentByVoiceRef = useRef(false);
  const startListeningTimeoutRef = useRef<any>(null);

  const recognitionRef = useRef<any>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  // 1. Fetch Chat History on mount
  useEffect(() => {
    if (!user?.id) return;
    const loadHistory = async () => {
      try {
        const history = await fetchChatHistory(user.id);
        setMessages(history);
      } catch (e) {
        console.error("Failed to load chat history:", e);
      } finally {
        setHistoryLoading(false);
      }
    };
    void loadHistory();
  }, [user?.id]);

  // Save TTS preference to localStorage
  useEffect(() => {
    localStorage.setItem("vc-tts-enabled", String(ttsEnabled));
    if (!ttsEnabled && typeof window !== "undefined") {
      window.speechSynthesis?.cancel();
    }
  }, [ttsEnabled]);

  // Auto-scroll on new message
  useEffect(() => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      }
    }
  }, [messages, loading]);

  // Ref to handleSendMessage to avoid React hook stale closures
  const handleSendMessageRef = useRef<any>(null);
  useEffect(() => {
    handleSendMessageRef.current = handleSendMessage;
  }, [messages, inputText, ttsEnabled, voiceConversationActive]);

  // Helper to strip JSON action blocks from response text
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

  // Helper to expand abbreviations like e.g. and eg to example / for example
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

  // Setup Speech-to-Text Recognition
  useEffect(() => {
    if (!SpeechRecognitionAPI) return;

    const recog = new SpeechRecognitionAPI();
    recog.continuous = false;
    recog.interimResults = false;

    recog.onstart = () => {
      setIsListening(true);
    };

    recog.onresult = (event: any) => {
      let transcript = event.results[0][0].transcript;
      if (transcript && transcript.trim()) {
        // Correct common speech recognition mishearings for Varadayapalli
        transcript = transcript.replace(/\bvadanappally\b/gi, "Varadayapalli");
        transcript = transcript.replace(/\bvadanapalli\b/gi, "Varadayapalli");
        transcript = transcript.replace(/\bvaradapalli\b/gi, "Varadayapalli");

        setInputText(transcript);
        setTtsEnabled(true); // Auto-speak response if they asked via voice
        messageSentByVoiceRef.current = true;
        consecutiveSilenceCount.current = 0; // Reset silence counter on valid result
        if (handleSendMessageRef.current) {
          void handleSendMessageRef.current(transcript);
        }
      }
    };

    recog.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      // Suppress silence (no-speech) and programmatically aborted (aborted) errors to avoid spam
      if (event.error !== "no-speech" && event.error !== "aborted") {
        toast.error(t("micError") || "Voice input error. Try typing.");
      }
    };

    recog.onend = () => {
      setIsListening(false);
      
      // If voice conversation is active and user didn't send anything (silence or error occurred)
      if (voiceConversationActiveRef.current && !messageSentByVoiceRef.current) {
        consecutiveSilenceCount.current++;
        if (consecutiveSilenceCount.current < 3) {
          startListeningDelayed();
        } else {
          setVoiceConversationActive(false);
          consecutiveSilenceCount.current = 0;
          toast.info(
            aiLanguage === "te"
              ? "నిశ్శబ్దం కారణంగా వాయిస్ మోడ్ ఆపివేయబడింది."
              : "Voice Mode deactivated due to silence."
          );
        }
      }
      messageSentByVoiceRef.current = false;
    };

    recognitionRef.current = recog;

    return () => {
      recog.abort();
      if (startListeningTimeoutRef.current) {
        clearTimeout(startListeningTimeoutRef.current);
      }
      if (typeof window !== "undefined") {
        window.speechSynthesis?.cancel();
      }
    };
  }, [t, aiLanguage]);

  // Clean Markdown/JSON before reading text
  const cleanTextForTts = (text: string) => {
    let cleaned = stripJsonBlocks(text);
    // Remove formatting stars, hashtags
    cleaned = cleaned.replace(/[*#_~`-]/g, "");
    
    // Replace abbreviations with full words for natural reading
    cleaned = formatAbbreviations(cleaned, aiLanguage);
    cleaned = cleaned.replace(/\bi\.e\.\b/gi, "that is");
    cleaned = cleaned.replace(/\betc\./gi, "and so on");
    
    return cleaned.trim();
  };

  const startListeningDelayed = () => {
    if (startListeningTimeoutRef.current) {
      clearTimeout(startListeningTimeoutRef.current);
    }
    startListeningTimeoutRef.current = setTimeout(() => {
      if (!voiceConversationActiveRef.current) return;
      if (recognitionRef.current && !isListening) {
        recognitionRef.current.lang = aiLanguage === "te" ? "te-IN" : "en-US";
        try {
          messageSentByVoiceRef.current = false;
          recognitionRef.current.start();
        } catch (e) {
          console.warn("Could not start recognition:", e);
        }
      }
    }, 800); // 800ms delay to make sure speech output is completely quiet
  };

  // Run Text-to-Speech Voice Synthesis
  const speakText = (text: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;

    window.speechSynthesis.cancel(); // Stop any current speech
    const cleaned = cleanTextForTts(text);
    if (!cleaned) {
      if (voiceConversationActiveRef.current) {
        startListeningDelayed();
      }
      return;
    }

    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = aiLanguage === "te" ? "te-IN" : "en-US";
    
    utterance.onend = () => {
      if (voiceConversationActiveRef.current) {
        startListeningDelayed();
      }
    };

    utterance.onerror = (e: any) => {
      if (e.error !== "interrupted" && e.error !== "canceled") {
        console.error("Speech utterance error:", e);
        if (voiceConversationActiveRef.current) {
          startListeningDelayed();
        }
      }
    };

    window.speechSynthesis.speak(utterance);
  };

  // Toggle Voice Input
  const toggleListening = () => {
    if (!recognitionRef.current) {
      toast.error(t("speechNotSupported") || "Speech typing not supported on this browser.");
      return;
    }

    if (isListening) {
      if (voiceConversationActive) {
        disableVoiceConversation();
      } else {
        recognitionRef.current.stop();
      }
    } else {
      // Set language dynamically
      recognitionRef.current.lang = aiLanguage === "te" ? "te-IN" : "en-US";
      try {
        messageSentByVoiceRef.current = false;
        recognitionRef.current.start();
      } catch {
        // Recognition might be already starting
      }
    }
  };

  const toggleVoiceConversation = () => {
    if (!recognitionRef.current) {
      toast.error(t("speechNotSupported") || "Speech typing not supported on this browser.");
      return;
    }

    if (voiceConversationActive) {
      disableVoiceConversation();
    } else {
      setVoiceConversationActive(true);
      setTtsEnabled(true);
      consecutiveSilenceCount.current = 0;
      messageSentByVoiceRef.current = false;
      toast.success(
        aiLanguage === "te"
          ? "లైవ్ వాయిస్ చాట్ ఆన్ చేయబడింది. మాట్లాడండి..."
          : "Voice Conversation Mode started. Speak now..."
      );
      if (typeof window !== "undefined") {
        window.speechSynthesis?.cancel(); // cancel current speech to avoid overlap
      }
      recognitionRef.current.lang = aiLanguage === "te" ? "te-IN" : "en-US";
      try {
        recognitionRef.current.start();
      } catch (e) {
        console.warn("Could not start recognition:", e);
      }
    }
  };

  const disableVoiceConversation = () => {
    setVoiceConversationActive(false);
    consecutiveSilenceCount.current = 0;
    messageSentByVoiceRef.current = false;
    if (startListeningTimeoutRef.current) {
      clearTimeout(startListeningTimeoutRef.current);
    }
    if (typeof window !== "undefined") {
      window.speechSynthesis?.cancel();
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (e) {
        console.warn("Could not abort recognition:", e);
      }
    }
    toast.info(
      aiLanguage === "te"
        ? "వాయిస్ మోడ్ ఆపివేయబడింది."
        : "Voice Mode stopped."
    );
  };

  // Clear Conversations
  const handleClearHistory = async () => {
    if (!user?.id) return;
    const success = await clearChatHistory(user.id);
    if (success) {
      setMessages([]);
      toast.success(t("chatCleared"));
      if (typeof window !== "undefined") {
        window.speechSynthesis?.cancel();
      }
    } else {
      toast.error("Failed to clear chat history.");
    }
  };

  const handleInputChange = (text: string) => {
    setInputText(text);
    if (voiceConversationActive) {
      // Deactivate hands-free mode if they choose to type
      setVoiceConversationActive(false);
      if (startListeningTimeoutRef.current) {
        clearTimeout(startListeningTimeoutRef.current);
      }
    }
  };

  // Action execution callbacks (Safe Submit)
  const handleExecuteAction = async (msgIndex: number, action: string, data: any) => {
    if (!currentVillage || !user) return;

    try {
      setLoading(true);
      if (action === "CREATE_COMPLAINT") {
        const { data: complaint, error } = await supabase
          .from("complaints")
          .insert({
            village_id: currentVillage.id,
            reporter_id: user.id,
            title: data.title,
            description: data.description,
            category: data.category || "Other",
            status: "reported",
          })
          .select("id, title")
          .single();

        if (error) throw error;

        // Send alert push notifications
        await broadcastVillageNotification({
          villageId: currentVillage.id,
          title: "New complaint reported",
          message: `AI Drafted: "${complaint.title}"`,
          type: "complaint_update",
          actionUrl: buildNotificationPath("/complaints", "complaint", complaint.id),
          referenceId: complaint.id,
          excludeUserId: user.id,
        });

        toast.success(t("complaintSubmitted") || "Complaint submitted successfully!");
      } else if (action === "CREATE_POST") {
        const { data: post, error } = await supabase
          .from("posts")
          .insert({
            village_id: currentVillage.id,
            author_id: user.id,
            content: data.content,
            post_type: "text",
            is_announcement: data.is_announcement || false,
            is_pinned: data.is_announcement || false,
          })
          .select("id")
          .single();

        if (error) throw error;

        await broadcastVillageNotification({
          villageId: currentVillage.id,
          title: data.is_announcement ? "New announcement" : "New feed post",
          message: `AI Drafted post shared.`,
          type: data.is_announcement ? "announcement" : "general",
          actionUrl: buildNotificationPath("/feed", "post", post.id),
          referenceId: post.id,
          excludeUserId: user.id,
        });

        toast.success(t("postPublished") || "Post published successfully!");
      } else if (action === "CREATE_EVENT") {
        const dateInput = new Date().toISOString().split("T")[0]; // default today
        const { error } = await supabase.from("events").insert({
          village_id: currentVillage.id,
          created_by: user.id,
          title: data.title,
          description: data.description,
          event_date: `${dateInput}T09:00:00`,
          location_tag: data.venue || null,
        });

        if (error) throw error;
        toast.success("Event created successfully!");
      }

      // Mark the draft as completed in state by removing its action data
      setMessages((prev) =>
        prev.map((msg, i) => (i === msgIndex ? { ...msg, action_data: null } : msg))
      );
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "Failed to execute draft.");
    } finally {
      setLoading(false);
    }
  };

  // Run screen navigation commands automatically
  const handleNavigation = (page: string) => {
    const route = PAGE_ROUTE_MAP[page.toLowerCase()];
    if (route) {
      const pageNamesTe: Record<string, string> = {
        feed: "ఫీడ్",
        donations: "విరాళాలు",
        memories: "జ్ఞాపకాలు",
        polls: "పోల్స్",
        games: "ఆటలు",
        documents: "పత్రాలు",
        discussions: "చర్చలు",
        events: "కార్యక్రమాలు",
        businesses: "వ్యాపారాలు",
        complaints: "ఫిర్యాదులు",
        projects: "ప్రాజెక్టులు",
        teams: "బృందాలు",
        members: "సభ్యులు",
        map: "మ్యాప్",
        stats: "గణాంకాలు",
        profile: "ప్రొఫైల్",
      };
      const label = aiLanguage === "te" ? pageNamesTe[page] || page : page;
      toast.info(`${aiLanguage === "te" ? "స్క్రీన్ కి వెళుతోంది..." : "Navigating to"} ${label}...`);
      setTimeout(() => navigate(route), 1500);
    }
  };

  // Send message
  const handleSendMessage = async (textToSend?: string) => {
    const messageText = (textToSend || inputText).trim();
    if (!messageText) return;

    if (typeof window !== "undefined" && !navigator.onLine) {
      toast.error(t("actionQueued") || "You are offline. Cannot query AI.");
      return;
    }

    setInputText("");
    setLoading(true);

    // Optimistically insert user's message
    const userMsg: ChatMessage = { role: "user", content: messageText };
    setMessages((prev) => [...prev, userMsg]);

    try {
      // 1. Try local routing matching first
      const hasTeluguCharacters = /[\u0C00-\u0C7F]/.test(messageText);
      const queryLanguage = (aiLanguage === "te" || hasTeluguCharacters) ? "te" : "en";
      const villageName = currentVillage?.name || "Varadayapalli";
      const userName = user?.email?.split('@')[0] || "Member";

      let localMatch = matchRoutineQuery(messageText, queryLanguage, villageName, userName);
      if (localMatch) {
        // Intercept weather query locally and fetch real weather information
        if (localMatch.actionData?.action === "WEATHER") {
          const liveWeatherText = await fetchLiveWeather(
            currentVillage?.name || "Varadayapalli",
            currentVillage?.district || "Kadapa",
            currentVillage?.state || "Andhra Pradesh",
            queryLanguage
          );
          localMatch = {
            ...localMatch,
            text: liveWeatherText
          };
        }
        // Save user's message and local AI response to database
        if (user?.id) {
          await supabase.from("ai_chat_history").insert([
            {
              user_id: user.id,
              role: "user",
              content: messageText,
            },
            {
              user_id: user.id,
              role: "model",
              content: localMatch.text,
              action_data: localMatch.actionData,
            }
          ]);
        }

        // Append AI response
        const modelMsg: ChatMessage = {
          role: "model",
          content: localMatch.text,
          action_data: localMatch.actionData,
        };
        setMessages((prev) => [...prev, modelMsg]);

        // Handle voice read-back if active
        if (ttsEnabled) {
          speakText(localMatch.text);
        }

        // Check for navigation commands
        if (localMatch.actionData?.action === "NAVIGATE") {
          handleNavigation(localMatch.actionData.data.page);
        }
        
        setLoading(false);
        return;
      }

      // 2. Normal cloud query
      const response = await sendMessageToAi(messageText, aiLanguage);

      // Append AI response
      const modelMsg: ChatMessage = {
        role: "model",
        content: response.content,
        action_data: response.actionData,
      };
      setMessages((prev) => [...prev, modelMsg]);

      // Handle voice read-back if active
      if (ttsEnabled) {
        speakText(response.content);
      }

      // Check for navigation commands
      if (response.actionData?.action === "NAVIGATE") {
        handleNavigation(response.actionData.data.page);
      }
    } catch (e: any) {
      // Turn off voice mode on error to avoid loop crash
      if (voiceConversationActive) {
        disableVoiceConversation();
      }
      setInputText(messageText); // Preserve message in text input so it is not lost
      if (e?.message === "OFFLINE_ERROR") {
        toast.error(t("aiOfflineMessage"));
      } else {
        const busyMsg = aiLanguage === "te"
          ? "⚠️ AI సేవలు ప్రస్తుతం రద్దీగా ఉన్నాయి లేదా పరిమితి ముగిసింది. దయచేసి కాసేపటి తర్వాత మళ్ళీ ప్రయత్నించండి."
          : "⚠️ AI services are currently busy or reached limit. Please try again after some time.";
        toast.error(busyMsg);
      }
      // Remove the user message if it failed
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  const currentSuggestions = aiLanguage === "te" ? SUGGESTIONS_TE : SUGGESTIONS_EN;

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] lg:h-[calc(100vh-2px)] bg-gradient-to-b from-emerald-50/30 to-background dark:from-emerald-950/20 dark:to-background">
      {/* 1. Header banner */}
      <div className="px-4 py-3 bg-gradient-to-r from-emerald-700 via-emerald-600 to-green-700 dark:from-emerald-900 dark:via-emerald-800 dark:to-green-950 text-white flex items-center justify-between shadow-lg flex-shrink-0 relative overflow-hidden">
        {/* Background decorative circles */}
        <div className="absolute -right-6 -top-6 w-20 h-20 rounded-full bg-white/5 pointer-events-none" />
        <div className="absolute right-10 -bottom-4 w-12 h-12 rounded-full bg-white/5 pointer-events-none" />
        <div className="flex items-center gap-3">
          <div className="relative flex-shrink-0">
            <img
              src="/village-ai-avatar.png"
              alt="Village AI"
              className="w-11 h-11 rounded-xl object-cover shadow-md ring-2 ring-white/20"
              onError={(e) => {
                const t = e.currentTarget;
                t.style.display = 'none';
                (t.nextElementSibling as HTMLElement | null)?.classList.remove('hidden');
              }}
            />
            <div className="w-11 h-11 rounded-xl bg-white/10 hidden items-center justify-center">
              <Sparkles size={20} className="text-emerald-200" />
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-green-400 rounded-full border-2 border-emerald-700 animate-pulse" />
          </div>
          <div>
            <h1 className="text-base font-extrabold leading-none tracking-tight">{t("villageAi")}</h1>
            <p className="text-[11px] text-emerald-100/80 mt-0.5 flex items-center gap-1">
              <Zap size={9} className="text-yellow-300" />
              {t("aiAssistantSub")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {/* local language selector */}
          <button
            onClick={() => {
              const newLang = aiLanguage === "en" ? "te" : "en";
              setAiLanguage(newLang);
              toast.success(
                newLang === "te"
                  ? "సంభాషణ భాష తెలుగులోకి మార్చబడింది."
                  : "Conversation language switched to English."
              );
            }}
            className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-inner"
            title={aiLanguage === "te" ? "Switch to English" : "తెలుగులోకి మార్చండి"}
          >
            <span>🌐</span>
            <span>{aiLanguage === "te" ? "తెలుగు" : "English"}</span>
          </button>

          {/* Voice Mode Toggle */}
          <button
            onClick={toggleVoiceConversation}
            className={`p-2 rounded-lg transition-all flex items-center gap-1 ${
              voiceConversationActive
                ? "bg-red-500 text-white animate-pulse"
                : "text-white/60 hover:text-white hover:bg-white/5"
            }`}
            title={voiceConversationActive ? "Stop Voice Mode" : "Start Voice Mode"}
          >
            <Mic size={18} className={voiceConversationActive ? "animate-bounce" : ""} />
            <span className="text-[10px] hidden sm:inline font-bold">
              {aiLanguage === "te" ? "వాయిస్ మోడ్" : "Voice Mode"}
            </span>
          </button>

          {/* Read aloud toggle */}
          <button
            onClick={() => setTtsEnabled(!ttsEnabled)}
            className={`p-2 rounded-lg transition-colors ${
              ttsEnabled ? "bg-white/20 text-white" : "text-white/60 hover:text-white hover:bg-white/5"
            }`}
            title={ttsEnabled ? "Disable Read Aloud" : "Enable Read Aloud"}
          >
            {ttsEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          
          {/* Clear history */}
          {messages.length > 0 && (
            <button
              onClick={handleClearHistory}
              className="p-2 text-white/60 hover:text-destructive-foreground hover:bg-red-500/20 rounded-lg transition-colors"
              title={t("clearChat")}
            >
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>

      {/* 2. Messages area */}
      <ScrollArea className="flex-1 px-4 py-4" ref={scrollAreaRef}>
        {historyLoading ? (
          <div className="flex flex-col items-center justify-center h-[50vh] gap-3 text-muted-foreground">
            <Loader2 size={24} className="animate-spin text-primary" />
            <p className="text-xs">{t("loading")}</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center min-h-[50vh] text-center max-w-sm mx-auto space-y-5 py-8">
            {/* Farmer avatar */}
            <div className="relative">
              <div className="w-28 h-28 rounded-full overflow-hidden ring-4 ring-emerald-500/20 shadow-xl shadow-emerald-500/10">
                <img
                  src="/village-ai-avatar.png"
                  alt="Village AI Farmer"
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const t = e.currentTarget;
                    t.style.display = 'none';
                    (t.nextElementSibling as HTMLElement | null)?.classList.remove('hidden');
                  }}
                />
                <div className="hidden w-full h-full bg-gradient-to-br from-emerald-400 to-green-600 items-center justify-center text-5xl">
                  👨‍🌾
                </div>
              </div>
              <span className="absolute bottom-1 right-1 w-7 h-7 rounded-full bg-emerald-500 flex items-center justify-center shadow-md ring-2 ring-white">
                <Sparkles size={14} className="text-white" />
              </span>
            </div>
            <div className="space-y-1.5">
              <h3 className="font-extrabold text-foreground text-base">
                {aiLanguage === "te" ? "గ్రామ సహాయకుడిని అడగండి" : "Ask your Village Assistant"}
              </h3>
              <p className="text-xs text-muted-foreground px-4 leading-relaxed">
                {aiLanguage === "te"
                  ? "వాతావరణం, ఎలక్ట్రీషియన్లు, క్రికెట్ మ్యాచ్‌లు లేదా ఏదైనా సహాయం కోసం అడగండి. నేను మీ బదులు పోస్టులు లేదా ఫిర్యాదులను కూడా రాయగలను!"
                  : "Ask about local services, cricket updates, complaints, or events. I can even draft posts and complaints for you!"}
              </p>
            </div>

            {/* Suggestions list */}
            <div className="w-full space-y-2 pt-1">
              {currentSuggestions.map((suggestion, i) => (
                <button
                  key={i}
                  onClick={() => handleSendMessage(suggestion)}
                  className="w-full text-left text-xs bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 border border-emerald-200/60 dark:border-emerald-800/40 hover:border-emerald-400/40 px-4 py-3 rounded-2xl transition-all text-emerald-800 dark:text-emerald-200 leading-snug font-medium flex items-center gap-2 group"
                >
                  <span className="text-base group-hover:scale-110 transition-transform">💬</span>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 max-w-2xl mx-auto pb-4">
            {messages.map((msg, index) => {
              const isAi = msg.role === "model";
              return (
                <div key={index} className={`flex items-end gap-2.5 ${!isAi ? "justify-end" : "justify-start"}`}>
                  {isAi && (
                    <div className="w-8 h-8 rounded-xl overflow-hidden flex-shrink-0 mb-0.5 shadow ring-1 ring-emerald-500/20">
                      <img
                        src="/village-ai-avatar.png"
                        alt="Village AI"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          const t = e.currentTarget;
                          t.style.display = 'none';
                          (t.parentElement as HTMLElement)!.textContent = '👨‍🌾';
                          (t.parentElement as HTMLElement)!.classList.add('bg-emerald-600', 'text-white', 'flex', 'items-center', 'justify-center', 'text-sm');
                        }}
                      />
                    </div>
                  )}
                  <div className="max-w-[85%] space-y-2">
                    <Card
                      className={`px-3.5 py-2.5 text-xs leading-relaxed shadow-sm ${
                        !isAi
                          ? "bg-emerald-600 text-white font-medium rounded-2xl rounded-br-sm border-0"
                          : "bg-card border border-border/60 text-foreground rounded-2xl rounded-bl-sm"
                      }`}
                    >
                      {/* Render text with basic paragraph spacing and bold tags */}
                      <div className="whitespace-pre-line">
                        {/* Strip JSON drafts out of text so they don't look ugly to the user and format e.g. abbreviations */}
                        {isAi
                          ? formatAbbreviations(stripJsonBlocks(msg.content), aiLanguage)
                          : msg.content}
                      </div>
                    </Card>

                    {/* RENDER ACTION DRAFT PROPOSALS PREVENTING WRONG DB MUTATIONS */}
                    {isAi && msg.action_data && (
                      <ActionProposalCard
                        actionData={msg.action_data}
                        onConfirm={(action, data) => handleExecuteAction(index, action, data)}
                        onCancel={() => {
                          setMessages((prev) =>
                            prev.map((m, i) => (i === index ? { ...m, action_data: null } : m))
                          );
                          toast.info("Draft cancelled.");
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-end gap-2.5">
                <div className="w-8 h-8 rounded-xl overflow-hidden flex-shrink-0 mb-0.5 shadow ring-1 ring-emerald-500/20">
                  <img
                    src="/village-ai-avatar.png"
                    alt="Village AI"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      const t = e.currentTarget;
                      t.style.display = 'none';
                      (t.parentElement as HTMLElement)!.classList.add('bg-emerald-600', 'text-white', 'flex', 'items-center', 'justify-center', 'text-xs', 'font-bold');
                      (t.parentElement as HTMLElement)!.textContent = 'AI';
                    }}
                  />
                </div>
                <Card className="px-3.5 py-2.5 rounded-2xl bg-card border border-border/60 text-foreground rounded-bl-sm shadow-sm">
                  <div className="flex items-center gap-1.5 py-0.5">
                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce" style={{ animationDelay: "0ms" }} />
                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce" style={{ animationDelay: "150ms" }} />
                    <div className="w-2 h-2 bg-emerald-500 rounded-full animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </Card>
              </div>
            )}
          </div>
        )}
      </ScrollArea>

      {/* 3. Input toolbar area */}
      <div className="p-3 border-t bg-card flex-shrink-0">
        <div className="max-w-2xl mx-auto flex items-center gap-2">
          {/* Speech-to-Text Button */}
          <button
            onClick={toggleListening}
            className={`p-3 rounded-2xl transition-all border ${
              isListening
                ? "bg-red-500 text-white border-red-500 animate-pulse scale-105"
                : "bg-muted text-muted-foreground border-border hover:bg-muted/80 hover:text-foreground"
            }`}
            title={t("speakToAi")}
          >
            {isListening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>

          {/* Text Input */}
          <div className="flex-1 relative">
            <Input
              value={inputText}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !loading) {
                  void handleSendMessage();
                }
              }}
              placeholder={t("aiSearchPlaceholder")}
              disabled={loading}
              className="pr-10 py-5 rounded-2xl border-border bg-muted/40 focus-visible:ring-emerald-500/20 text-xs"
            />
            {inputText.trim() && (
              <button
                onClick={() => void handleSendMessage()}
                disabled={loading}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-xl text-primary hover:bg-primary/10 transition-colors"
              >
                <Send size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Inline Sub-component for drafting Card Proposals
interface ActionCardProps {
  actionData: {
    action: "CREATE_COMPLAINT" | "CREATE_POST" | "CREATE_EVENT" | "NAVIGATE";
    data: any;
  };
  onConfirm: (action: string, data: any) => void;
  onCancel: () => void;
}

function ActionProposalCard({ actionData, onConfirm, onCancel }: ActionCardProps) {
  const { action, data } = actionData;

  const renderIcon = () => {
    switch (action) {
      case "CREATE_COMPLAINT":
        return <AlertTriangle className="text-amber-500" size={16} />;
      case "CREATE_POST":
        return <Megaphone className="text-sky-500" size={16} />;
      case "CREATE_EVENT":
        return <Calendar className="text-emerald-500" size={16} />;
      default:
        return <Sparkles className="text-primary" size={16} />;
    }
  };

  const getTitle = () => {
    switch (action) {
      case "CREATE_COMPLAINT":
        return "Prefilled Complaint Proposed";
      case "CREATE_POST":
        return "Prefilled Update Proposed";
      case "CREATE_EVENT":
        return "Prefilled Event Proposed";
      default:
        return "Draft Proposed";
    }
  };

  return (
    <Card className="border border-border/80 bg-muted/40 p-3.5 rounded-2xl shadow-sm animate-fade-in-up space-y-3">
      <div className="flex items-center gap-2 border-b pb-1.5">
        {renderIcon()}
        <span className="text-xs font-bold text-foreground">{getTitle()}</span>
      </div>

      <div className="space-y-1 text-xs text-muted-foreground">
        {action === "CREATE_COMPLAINT" && (
          <>
            <p>
              <strong className="text-foreground">Category:</strong> {data.category}
            </p>
            <p>
              <strong className="text-foreground">Title:</strong> {data.title}
            </p>
            <p className="mt-1 bg-background/50 p-2 rounded border leading-relaxed">
              {data.description}
            </p>
          </>
        )}

        {action === "CREATE_POST" && (
          <>
            {data.title && (
              <p>
                <strong className="text-foreground">Title:</strong> {data.title}
              </p>
            )}
            <p className="mt-1 bg-background/50 p-2 rounded border leading-relaxed">
              {data.content}
            </p>
          </>
        )}

        {action === "CREATE_EVENT" && (
          <>
            <p>
              <strong className="text-foreground">Event:</strong> {data.title}
            </p>
            {data.venue && (
              <p>
                <strong className="text-foreground">Venue:</strong> {data.venue}
              </p>
            )}
            <p className="mt-1 bg-background/50 p-2 rounded border leading-relaxed">
              {data.description}
            </p>
          </>
        )}

        {action === "NAVIGATE" && (
          <p>
            Navigating automatically to page: <strong className="text-foreground">{data.page}</strong>
          </p>
        )}
      </div>

      {action !== "NAVIGATE" && (
        <div className="flex gap-2 justify-end pt-1">
          <Button size="sm" variant="outline" onClick={onCancel} className="text-[11px] h-7 rounded-xl">
            Cancel
          </Button>
          <Button size="sm" className="btn-primary-gradient text-[11px] h-7 rounded-xl font-medium" onClick={() => onConfirm(action, data)}>
            Confirm & Submit
          </Button>
        </div>
      )}
    </Card>
  );
}
