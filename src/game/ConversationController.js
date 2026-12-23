import { getFlaskUrl } from "../lib/flaskConfig";

/**
 * ConversationController.js
 * Evaluates learner utterances against the café roleplay scenario.
 * Features deterministic intent recognition with supportive fallbacks and optional AI enrichment.
 */

// Intent definitions with multilingual keyword patterns (Kannada script and Romanized phonetics)
const INTENT_RULES = [
  {
    intent: "ask_help",
    targetNode: "help",
    description: "Learner requests help, a hint, or asks how to say the phrase",
    patterns: [
      /ಸಹಾಯ/i,
      /ಹೇಗೆ\s*ಹೇಳ/i,
      /ಗೊತ್ತಿಲ್ಲ/i,
      /ತಿಳಿಯ/i,
      /ಹೇಳಿ/i,
      /\bhelp\b/i,
      /\bhint\b/i,
      /how\s*to\s*say/i,
      /what\s*to\s*say/i,
      /i\s*don'?t\s*know/i,
      /please\s*help/i,
      /what\s*should\s*i\s*say/i
    ]
  },
  {
    intent: "order_coffee",
    targetNode: "success",
    description: "Learner asks for coffee or expresses a desire for coffee",
    patterns: [
      /ಕಾಫಿ/i,
      /ಕಾಫೀ/i,
      /ಫಿಲ್ಟರ್/i,
      /\bcoffee\b/i,
      /\bkapi\b/i,
      /\bkafi\b/i,
      /\bkofi\b/i,
      /ಒಂದು\s*ಬೇಕು/i,
      /ವನ್ದ/i,
      /ವಂದು/i,
      /ಬೇಖ/i,
      /ಬೇಕ/i,
      /want\s*coffee/i,
      /order\s*coffee/i,
      /like\s*a?\s*coffee/i,
      /cup\s*of\s*coffee/i,
      /give\s*me\s*coffee/i
    ]
  },
  {
    intent: "greeting",
    targetNode: "greet_reply",
    description: "Learner greets Ravi or Mira without yet specifying an order",
    patterns: [
      /ನಮಸ್ಕಾರ/i,
      /ನಮಸ್ತೆ/i,
      /ಶುಭೋದಯ/i,
      /ಹಲೋ/i,
      /\bnamaskara\b/i,
      /\bnamaste\b/i,
      /\bhello\b/i,
      /\bhi\b/i,
      /\bhey\b/i,
      /good\s*morning/i
    ]
  }
];

/**
 * Deterministic classifier: matches recognized learner speech to a scenario branch.
 */
export function classifyUtterance(text) {
  if (!text || typeof text !== "string") {
    return {
      intent: "unclear",
      targetNode: "unclear",
      confidence: 0,
      matchedRule: null
    };
  }

  const cleanText = text.trim();

  for (const rule of INTENT_RULES) {
    for (const pattern of rule.patterns) {
      if (pattern.test(cleanText)) {
        return {
          intent: rule.intent,
          targetNode: rule.targetNode,
          confidence: 0.95,
          matchedRule: rule.description
        };
      }
    }
  }

  // Fallback for unclear or partially recognized input
  return {
    intent: "unclear",
    targetNode: "unclear",
    confidence: 0.2,
    matchedRule: "Unrecognized utterance"
  };
}

/**
 * Evaluates the learner's speech against the current node.
 * Uses deterministic classification, with optional AI fallback if available.
 */
export async function evaluateLearnerSpeech({
  transcript,
  currentNode,
  roleplayAction = null,
  userId = null,
  language = "Kannada"
}) {
  const cleanTranscript = (transcript || "").trim();

  if (!cleanTranscript) {
    return {
      success: false,
      error: "No speech recognized. Please try speaking again.",
      targetNode: currentNode.id || "greeting"
    };
  }

  // 1. Run deterministic intent classifier
  const classification = classifyUtterance(cleanTranscript);

  // If deterministic match has high confidence (e.g. coffee ordered, help asked, greeted), use it immediately!
  if (classification.confidence >= 0.8) {
    return {
      success: true,
      intent: classification.intent,
      targetNode: classification.targetNode,
      transcript: cleanTranscript,
      isAiGenerated: false
    };
  }

  // 2. If classification was unclear, try optional AI if available to see if Gemini understands the nuance
  if (roleplayAction && userId) {
    try {
      const aiResult = await Promise.race([
        roleplayAction({
          userId,
          language,
          message: cleanTranscript,
          scenarioId: "cafe_visual_novel",
          scenarioContext: "You are Ravi, the friendly owner of Old Town Café. A customer is talking to you. If they asked for coffee or drink, confirm politely. If they need help, guide them to say 'ಒಂದು ಕಾಫಿ ಬೇಕು'."
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("AI timeout")), 4000))
      ]);

      if (aiResult?.reply && !aiResult.reply.startsWith("[Error]")) {
        // Double-check if the learner actually intended coffee in their prompt
        const recheck = classifyUtterance(cleanTranscript);
        if (recheck.intent === "order_coffee") {
          return {
            success: true,
            intent: "order_coffee",
            targetNode: "success",
            transcript: cleanTranscript,
            customReply: aiResult.reply,
            isAiGenerated: true
          };
        }
      }
    } catch (aiErr) {
      console.warn("[ConversationController] AI service skipped or failed, using deterministic fallback:", aiErr.message);
    }
  }

  // 3. Fallback to supportive hint node so the user is never stuck
  return {
    success: true,
    intent: "unclear",
    targetNode: "unclear",
    transcript: cleanTranscript,
    isAiGenerated: false
  };
}

const FEEDBACK_LABELS = {
  success: "ಚೆನ್ನಾಗಿದೆ! (Well done!)",
  partial: "ಒಳ್ಳೆಯ ಪ್ರಯತ್ನ! (Good attempt!)",
  incorrect: "ಪರವಾಗಿಲ್ಲ, ಮತ್ತೊಮ್ಮೆ ಪ್ರಯತ್ನಿಸಿ. (That's okay, try again.)",
};

const EXPRESSION_BY_STATUS = {
  success: "happy",
  partial: "thoughtful",
  incorrect: "sad",
};

function hasKannadaScript(text) {
  return /[\u0C80-\u0CFF]/.test(text || "");
}

function fallbackClassifyStage(transcript, currentNode) {
  const t = (transcript || "").trim().toLowerCase();
  const stage = currentNode?.stage || 1;
  const kn = hasKannadaScript(t);

  if (!t || t.length < 2) return "incorrect";

  if (stage === 1) {
    if (/ಹೌದು|ಇಲ್ಲ|ಹೊಸದಾಗಿ|ನಮಸ್ಕಾರ|namaskara|houdu|illa|hosadagi|yes|new/.test(t)) {
      return kn ? "success" : "partial";
    }
    return kn ? "partial" : "incorrect";
  }
  if (stage === 2) {
    if (/ಹೆಸರು|ನಾನು|hesaru|naanu|my name|i am/.test(t)) {
      return kn ? "success" : "partial";
    }
    return t.split(/\s+/).length >= 1 && kn ? "success" : "partial";
  }
  if (stage === 3) {
    if (/ಇಂದ|ಬಂದಿದ್ದೇನೆ|ಬಂದೆ|ಮಂಗಳೂರು|ಬೆಂಗಳೂರು|ಉಡುಪಿ|ಮೈಸೂರು|from|bandiddene/.test(t)) {
      return kn ? "success" : "partial";
    }
    return kn ? "partial" : "incorrect";
  }
  if (stage === 4) {
    if (/ಓದುತ್ತಿದ್ದೇನೆ|ಕೋರ್ಸ್|ಕಂಪ್ಯೂಟರ್|ಸೈನ್ಸ್|ಇಂಜಿನಿಯರಿಂಗ್|course|studying|computer|science|engineering|btech|bca|cs/.test(t)) {
      return kn ? "success" : "partial";
    }
    return kn ? "partial" : "incorrect";
  }
  if (stage === 5) {
    return kn ? "success" : "partial";
  }
  if (stage === 6) {
    if (/ಸಂತೋಷ|ಭೇಟಿ|ಧನ್ಯವಾದ|ಮತ್ತೆ|ಸಿಗೋಣ|bye|nice|happy|thanks|dhanyavada|santosha/.test(t)) {
      return kn ? "success" : "partial";
    }
    return kn ? "partial" : "incorrect";
  }

  return kn ? "success" : "partial";
}

/**
 * Stage-aware evaluator for Chapter 1 (Ananya — Meeting Someone for the First Time).
 * Uses the existing Convex Gemini roleplay action when available, with a clean
 * deterministic fallback so the story always progresses smoothly.
 */
export async function evaluateChapter01Turn({
  transcript,
  currentNode,
  assessment = null,
  roleplayAction = null,
  userId = null,
  language = "Kannada",
}) {
  const cleanTranscript = (transcript || "").trim();
  if (!cleanTranscript) {
    return {
      status: "incorrect",
      expression: "sad",
      feedback: FEEDBACK_LABELS.incorrect,
      transcript: "",
      advance: false,
      targetNode: currentNode.id,
    };
  }

  // Reuse the exact same lessons /assess accuracy score when available
  let status;
  if (assessment && typeof assessment.accuracy === "number") {
    if (assessment.accuracy >= 80) {
      status = "success";
    } else if (assessment.accuracy >= 50) {
      status = "partial";
    } else {
      status = "incorrect";
    }
  } else {
    status = fallbackClassifyStage(cleanTranscript, currentNode);
  }
  let customReply = null;

  // 1. Try Sarvam Managed Agent via Flask /agent/chat when configured
  try {
    const flaskUrl = getFlaskUrl();
    const agentRes = await Promise.race([
      fetch(`${flaskUrl}/agent/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Bypass-Tunnel-Reminder": "true",
          "ngrok-skip-browser-warning": "true",
        },
        body: JSON.stringify({
          message: cleanTranscript,
          scenarioContext: `You are Ananya, a friendly 20-year-old college student in Karnataka meeting a new student for the first time near the veranda at 9 AM. Current stage: ${currentNode.stage || 1} (${currentNode.levelLabel || "Beginner"}). Speak warm, natural everyday Kannada in 1-2 short sentences.`,
        }),
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Sarvam agent timeout")), 6000)),
    ]);
    if (agentRes && agentRes.ok) {
      const agentData = await agentRes.json();
      if (agentData?.reply) {
        customReply = agentData.reply;
      }
    }
  } catch (agentErr) {
    console.warn("[ConversationController] Sarvam agent skipped, falling back to Gemini:", agentErr.message);
  }

  // 2. Fallback to existing Convex Gemini roleplay action
  if (!customReply && roleplayAction && userId) {
    try {
      const stageGoal = {
        1: "The student is answering if they are new here. Welcome them warmly and naturally ask their name next.",
        2: "The student just introduced themselves. Greet them by name if mentioned and ask where they are from.",
        3: "The student said where they are from. React positively and ask which course they are studying.",
        4: "The student mentioned their course. React warmly and ask how they are finding the campus so far.",
        5: "The student shared how they feel about the college. Respond naturally and warmly move toward saying nice to meet you.",
        6: "The student responded to nice to meet you. Say a warm goodbye ('ಮತ್ತೆ ಭೇಟಿಯಾಗೋಣ!').",
      }[currentNode.stage] || "Respond warmly in Kannada as Ananya, a friendly college student.";

      const aiResult = await Promise.race([
        roleplayAction({
          userId,
          language,
          message: cleanTranscript,
          scenarioId: "kannada_ch1_first_meeting",
          scenarioContext: `You are Ananya, a friendly college student in Karnataka meeting a new student for the first time near the veranda at 9 AM. Current stage: ${currentNode.stage || 1} (${currentNode.levelLabel || "Beginner"}). ${stageGoal} Keep replies short (1-2 natural Kannada sentences). Never act like a strict tutor or reveal evaluation logic. Accept valid alternative Kannada expressions and minor transcription differences. If the learner used English, gently encourage them to try Kannada.`,
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("AI timeout")), 5000)),
      ]);

      if (aiResult?.reply && !aiResult.reply.startsWith("[Error]")) {
        customReply = aiResult.reply;
      }
    } catch (aiErr) {
      console.warn("[ConversationController] Gemini turn skipped, using scripted transition:", aiErr.message);
    }
  }

  // Only advance when the learner's response is actually right (status === "success")
  const advance = status === "success";
  return {
    status,
    accuracy: typeof assessment?.accuracy === "number" ? assessment.accuracy : undefined,
    expression: EXPRESSION_BY_STATUS[status] || "neutral",
    feedback: FEEDBACK_LABELS[status] || FEEDBACK_LABELS.incorrect,
    transcript: cleanTranscript,
    advance,
    targetNode: advance && currentNode.next ? currentNode.next : currentNode.id,
    customReply,
  };
}
