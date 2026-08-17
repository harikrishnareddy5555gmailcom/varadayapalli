export interface GeminiResult {
  text: string;
  actionData: any;
}

export function matchRoutineQuery(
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
        ? `గ్రామ పత్రాలు (Documents) విభాగంలో మీరు గ్రామ అధికారులు జారీ చేసిన నోటిఫికేషన్లు, జీవోలు మరియు ఫారాలను చూడవచ్చు.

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
    "చర్చలు", "మీటింగ్", "చర్చించు", "వేదిక",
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

  // 10. NEWS / FEED / ANNOUNCEMENTS / UPDATES
  if (containsAny([
    "news", "latest", "today", "update", "updates", "special", "announcement", "announcements",
    "what happened", "happening", "current", "recent", "new posts", "feed", "notice",
    "samacharam", "notify", "notification",
    "సమాచారం", "నేడు", "కొత్త", "అప్డేట్", "నోటీసు", "ప్రకటన", "వార్త",
    "వార్తలు", "సమాచారాలు", "అప్డేట్స్", "అనౌన్స్మెంట్", "నోటీసులు"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామంలో తాజా వార్తలు, ప్రకటనలు మరియు అప్డేట్లను మీరు **గ్రామ అప్‌డేట్లు (Village Updates)** లో చూడవచ్చు. అక్కడ మేంబర్లు పంచుకున్న అనౌన్స్మెంట్లు మరియు పోస్టులు చూడవచ్చు.\n\nమిమ్మల్ని అప్‌డేట్స్ పేజీకి తీసుకెళుతున్నాను...\n\`\`\`json\n{\n  "action": "NAVIGATE",\n  "data": {\n    "page": "feed"\n  }\n}\n\`\`\``
        : `The latest village news, posts, and announcements are available in the **Village Updates**. Members share updates, notices, and events there.\n\nTaking you to the Updates now...\n\`\`\`json\n{\n  "action": "NAVIGATE",\n  "data": {\n    "page": "feed"\n  }\n}\n\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: { page: "feed" }
      }
    };
  }

  // 11. EVENTS / MEETINGS / PROGRAMS
  if (containsAny([
    "event", "events", "program", "programs", "festival", "function", "upcoming", "schedule", "calendar",
    "samavesam", "panduga",
    "కార్యక్రమం", "కార్యక్రమాలు", "పండుగలు", "కార్యక్రమ", "త్వరలో", "షెడ్యూల్"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామంలో జరుగుతున్న కార్యక్రమాలు, సమావేశాలు మరియు పండుగల వివరాలను మీరు **కార్యక్రమాలు (Events)** పేజీలో చూడవచ్చు.\n\nఈవెంట్స్ స్క్రీన్ తెరుస్తున్నాను...\n\`\`\`json\n{\n  "action": "NAVIGATE",\n  "data": {\n    "page": "events"\n  }\n}\n\`\`\``
        : `You can view upcoming village events, programs, and festivals under the **Events** page.\n\nNavigating to Events...\n\`\`\`json\n{\n  "action": "NAVIGATE",\n  "data": {\n    "page": "events"\n  }\n}\n\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: { page: "events" }
      }
    };
  }

  // 12. DONATIONS / FUNDS
  if (containsAny([
    "donat", "donation", "fund", "funds", "contribute", "charity", "help money", "collection",
    "విరాళం", "విరాళాలు", "నిధులు", "సహాయం"
  ])) {
    return {
      text: language === "te"
        ? `గ్రామమును అభివృద్ధి చేసాసాకి విరాళాలు, నిధుల సంగ్రహణలు మరియు కాంపెయిన్ల వివరాలను **విరాళాలు (Donations)** పేజీలో చూడండి.\n\nవిరాళాల స్క్రీన్‌కి వెళుతున్నాను...\n\`\`\`json\n{\n  "action": "NAVIGATE",\n  "data": {\n    "page": "donations"\n  }\n}\n\`\`\``
        : `You can view and contribute to village donation campaigns and community fund collections under the **Donations** page.\n\nTaking you to Donations...\n\`\`\`json\n{\n  "action": "NAVIGATE",\n  "data": {\n    "page": "donations"\n  }\n}\n\`\`\``,
      actionData: {
        action: "NAVIGATE",
        data: { page: "donations" }
      }
    };
  }

  return null;
}

