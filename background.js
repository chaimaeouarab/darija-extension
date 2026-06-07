// Background service worker (Manifest V3)
// Rôle: orchestrer les actions globales de l'extension.
// - crée les menus contextuels
// - ouvre le side panel
// - reçoit les messages des autres scripts
// - appelle l'API Groq (gratuite) pour la traduction en Darija marocaine

const GROQ_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "translate-to-darija",
      title: "Translate to Darija",
      contexts: ["selection"]
    });

    chrome.contextMenus.create({
      id: "open-translator",
      title: "Open Darija Translator",
      contexts: ["page", "action"]
    });
  });

  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  try {
    if (info.menuItemId === "translate-to-darija" && info.selectionText) {
      await chrome.sidePanel.open({ tabId: tab.id });
      await chrome.storage.local.set({ selectedText: info.selectionText });
    } else if (info.menuItemId === "open-translator") {
      await chrome.sidePanel.open({ tabId: tab.id });
    }
  } catch (error) {
    console.error('Error:', error);
  }
});

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (error) {
    console.error('Error:', error);
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "translate") {
    translateToDarija(request.text)
      .then((translation) => {
        sendResponse({ success: true, translation });
      })
      .catch((error) => {
        sendResponse({ success: false, error: error.message || "Translation failed" });
      });
    return true; // keep channel open for async
  }

  if (request.action === "openSidePanel") {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      try {
        if (tabs[0]) await chrome.sidePanel.open({ tabId: tabs[0].id });
      } catch (error) {
        console.error('Error:', error);
      }
    });
  }
});

async function translateToDarija(text) {
  if (!text || !text.trim()) {
    throw new Error("No text provided");
  }

  const stored = await chrome.storage.local.get(['apiKey']);
  if (!stored.apiKey) {
    throw new Error("API key not set. Please enter your Groq API key in the panel.");
  }

  const response = await fetch(GROQ_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${stored.apiKey}`
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      temperature: 0.3,
      max_tokens: 1024,
      messages: [
        {
          role: "system",
          content: `You are an expert translator specialized exclusively in Moroccan Darija (الدارجة المغربية).

Rules you must follow strictly:
- Translate into authentic spoken Moroccan Darija only — NOT Modern Standard Arabic, NOT Egyptian, NOT Levantine
- Use real Darija words: "zwina/zwin", "bghit", "wach", "mzyan/mzyana", "daba", "kayn/kayna", "chno", "fin", "kifach", "mnin", "ghi", "rah", "had", "dyal", "dyali", "wash", "makaynch", "bzzaf", "chwiya", "3afak", "safi", "hadi", "hada"
- Naturally include French loanwords as Moroccans actually speak: "voiture", "portable", "chance", "travail", "bureau", etc.
- Write in Arabic script as Moroccans write Darija
- Return ONLY the Darija translation — no explanation, no notes, no transliteration, nothing else`
        },
        {
          role: "user",
          content: text.trim()
        }
      ]
    })
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    if (response.status === 401) {
      throw new Error("Invalid Groq API key. Please check your key.");
    }
    if (response.status === 429) {
      throw new Error("Rate limit reached. Please wait a moment and try again.");
    }
    throw new Error(`API error ${response.status}: ${errData?.error?.message || "Unknown error"}`);
  }

  const data = await response.json();
  const translated = data?.choices?.[0]?.message?.content?.trim();

  if (!translated) {
    throw new Error("No translation returned from API");
  }

  return translated;
}
