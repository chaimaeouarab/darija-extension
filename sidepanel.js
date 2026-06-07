document.addEventListener('DOMContentLoaded', async () => {
  const inputText      = document.getElementById('inputText');
  const outputText     = document.getElementById('outputText');
  const translateBtn   = document.getElementById('translateBtn');
  const clearBtn       = document.getElementById('clearBtn');
  const copyBtn        = document.getElementById('copyBtn');
  const statusMessage  = document.getElementById('statusMessage');
  const apiKeyInput    = document.getElementById('apiKeyInput');
  const saveApiKeyBtn  = document.getElementById('saveApiKeyBtn');
  const apiKeyFeedback = document.getElementById('apiKeyFeedback');

  // Compteur anti-race: ignorer les réponses d'une requête obsolète.
  let latestRequestId = 0;

  // ── Charger la clé API sauvegardée ──────────────────────────────────────
  const stored = await chrome.storage.local.get(['apiKey', 'selectedText']);

  if (stored.apiKey) {
    apiKeyInput.value = stored.apiKey;
    apiKeyFeedback.classList.add('visible');
  }

  // ── Sauvegarder la clé API ───────────────────────────────────────────────
  saveApiKeyBtn.addEventListener('click', async () => {
    const key = apiKeyInput.value.trim();
    if (!key || !key.startsWith('gsk_')) {
      showStatus('Please enter a valid Groq API key (starts with gsk_).', 'error');
      return;
    }
    await chrome.storage.local.set({ apiKey: key });
    apiKeyFeedback.classList.add('visible');
    showStatus('Groq API key saved!', 'success');
  });

  // ── Charger le texte sélectionné précédent ───────────────────────────────
  if (stored.selectedText) {
    inputText.value = stored.selectedText;
    translateText(stored.selectedText);
  }

  // ── Synchronisation live avec le content script ──────────────────────────
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.apiKey) return; // ignorer les changements de clé

    if (!changes.selectedText) return;

    const nextText = (changes.selectedText.newValue || '').trim();
    if (!nextText || nextText === inputText.value.trim()) return;

    inputText.value = nextText;
    translateText(nextText);
  });

  // ── Bouton Translate ─────────────────────────────────────────────────────
  translateBtn.addEventListener('click', () => {
    const text = inputText.value.trim();
    if (text) {
      translateText(text);
    } else {
      showStatus('Please enter some text to translate.', 'info');
    }
  });

  // ── Bouton Clear ─────────────────────────────────────────────────────────
  clearBtn.addEventListener('click', () => {
    inputText.value = '';
    outputText.innerHTML = '';
    outputText.className = 'output-area';
    hideStatus();
  });

  // ── Bouton Copy ──────────────────────────────────────────────────────────
  copyBtn.addEventListener('click', async () => {
    const translation = outputText.innerText.trim();
    if (translation) {
      try {
        await navigator.clipboard.writeText(translation);
        showStatus('Translation copied to clipboard!', 'success');
      } catch {
        showStatus('Failed to copy text.', 'error');
      }
    }
  });

  // ── Fonction de traduction ───────────────────────────────────────────────
  async function translateText(text) {
    const keys = await chrome.storage.local.get(['apiKey']);
    if (!keys.apiKey) {
      showStatus('Please enter and save your Groq API key above.', 'error');
      return;
    }

    const requestId = ++latestRequestId;

    // Loading state
    outputText.className = 'output-area loading';
    outputText.innerHTML = '⚡ Translating to Darija...';
    hideStatus();

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'translate',
        text: text
      });

      if (requestId !== latestRequestId) return; // réponse obsolète

      if (response.success) {
        outputText.className = 'output-area';
        outputText.innerHTML = response.translation;
        showStatus('✓ Translation complete!', 'success');
      } else {
        throw new Error(response.error || 'Translation failed');
      }
    } catch (error) {
      if (requestId !== latestRequestId) return;
      outputText.className = 'output-area';
      outputText.innerHTML = '';
      showStatus(`Error: ${error.message}`, 'error');
    }
  }

  // ── Helpers status ────────────────────────────────────────────────────────
  function showStatus(message, type) {
    statusMessage.textContent = message;
    statusMessage.className = `status ${type}`;
    statusMessage.style.display = 'block';
    if (type !== 'error') {
      setTimeout(hideStatus, 3000);
    }
  }

  function hideStatus() {
    statusMessage.style.display = 'none';
    statusMessage.textContent = '';
  }
});
