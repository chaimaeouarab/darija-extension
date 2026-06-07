// Content script injecté dans les pages web.
// Rôle:
// - détecter le texte sélectionné par l'utilisateur
// - afficher un bouton flottant "Translate to Darija"
// - transmettre la sélection vers le side panel
let floatingButton = null;
let isExtensionValid = true;

// Vérifier si l'extension est toujours valide
function checkExtensionValidity() {
  try {
    // Si l'extension est rechargée, certains contextes deviennent invalides.
    return !!chrome.runtime?.id;
  } catch (e) {
    return false;
  }
}

// Fonction sécurisée pour les messages chrome
async function safeChromeStorageSet(data) {
  try {
    if (!checkExtensionValidity()) {
      console.log('Extension context invalidated');
      return false;
    }
    // Stockage local utilisé comme pont entre content script et side panel.
    await chrome.storage.local.set(data);
    return true;
  } catch (error) {
    console.log('Extension storage error:', error);
    return false;
  }
}

function safeChromeSendMessage(message) {
  try {
    if (!checkExtensionValidity()) {
      console.log('Extension context invalidated');
      return false;
    }
    // Message asynchrone vers le service worker (background.js).
    chrome.runtime.sendMessage(message);
    return true;
  } catch (error) {
    console.log('Extension message error:', error);
    return false;
  }
}

// Nettoyer le bouton flottant
function removeFloatingButton() {
  if (floatingButton && floatingButton.parentNode) {
    floatingButton.remove();
  }
  floatingButton = null;
}

function getCurrentSelectedText() {
  const active = document.activeElement;
  if (
    active &&
    (active.tagName === 'TEXTAREA' ||
      (active.tagName === 'INPUT' && /^(text|search|url|tel|password)$/i.test(active.type)))
  ) {
    const start = active.selectionStart;
    const end = active.selectionEnd;
    if (typeof start === 'number' && typeof end === 'number' && end > start) {
      return active.value.slice(start, end).trim();
    }
  }

  return window.getSelection().toString().trim();
}

function handleSelectionTrigger(e) {
  // Éviter de déclencher sur les clics dans le bouton lui-même
  if (e?.target === floatingButton || floatingButton?.contains(e?.target)) {
    return;
  }
  
  // Vérifier si l'extension est toujours valide
  if (!checkExtensionValidity()) {
    removeFloatingButton();
    return;
  }

  // Laisser le navigateur terminer la mise à jour de sélection.
  setTimeout(() => {
    const selectedText = getCurrentSelectedText();

    if (selectedText && selectedText.length > 0) {
      // Push immédiat de la sélection: si le side panel est déjà ouvert,
      // il se met à jour automatiquement via chrome.storage.onChanged.
      safeChromeStorageSet({
        selectedText: selectedText,
        selectedTextUpdatedAt: Date.now()
      });
    }
    
    // Nettoyer l'ancien bouton
    removeFloatingButton();
    
    // Créer un nouveau bouton si du texte est sélectionné
    if (selectedText && selectedText.length > 0) {
      // Petit délai pour éviter les conflits avec la fin de sélection native.
      setTimeout(() => {
        try {
          floatingButton = document.createElement('div');
          floatingButton.id = 'darija-translator-button';
          floatingButton.innerHTML = `
            <span style="
              all: initial;
              width: 20px;
              height: 20px;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              border-radius: 50%;
              background: rgba(255,255,255,0.22);
              color: #ffffff;
              border: 1px solid rgba(255,255,255,0.35);
              font: 700 10px/1 'Segoe UI', Arial, sans-serif;
            ">MA</span>
            <span style="all: initial; color: #ffffff; font: 700 13px/1.2 'Segoe UI Variable', 'Aptos', 'Segoe UI', Arial, sans-serif; letter-spacing: 0.2px;">Translate to Darija</span>
          `;
          floatingButton.style.cssText = `
            all: initial;
            position: fixed;
            display: inline-flex;
            align-items: center;
            gap: 9px;
            background: linear-gradient(135deg, #c1272d 0%, #9e1f24 100%);
            color: white;
            padding: 10px 15px;
            border-radius: 999px;
            font-size: 13px;
            font-weight: 700;
            letter-spacing: 0.2px;
            cursor: pointer;
            z-index: 2147483647;
            box-shadow: 0 12px 26px rgba(155, 22, 31, 0.34);
            font-family: "Segoe UI Variable", "Aptos", "Segoe UI", Arial, sans-serif;
            border: 1px solid rgba(255,255,255,0.32);
            transition: transform 0.18s ease, box-shadow 0.2s ease, filter 0.2s ease, opacity 0.2s ease;
            pointer-events: auto;
            user-select: none;
            -webkit-user-select: none;
            white-space: nowrap;
            backdrop-filter: blur(2px);
            opacity: 0;
          `;

          // Fade-in léger pour un rendu plus fluide.
          requestAnimationFrame(() => {
            floatingButton.style.opacity = '1';
          });
          
          // Positionnement du bouton près de la sélection, contraint dans le viewport.
          const selection = window.getSelection();
          if (selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            const rect = range.getBoundingClientRect();

            const btnTop = Math.min(window.innerHeight - 48, Math.max(8, rect.bottom + 8));
            const btnLeft = Math.min(window.innerWidth - 220, Math.max(8, rect.left));

            floatingButton.style.top = `${btnTop}px`;
            floatingButton.style.left = `${btnLeft}px`;
          } else {
            // Fallback à la position de la souris / viewport
            const pointerX = typeof e?.clientX === 'number' ? e.clientX : 20;
            const pointerY = typeof e?.clientY === 'number' ? e.clientY : 20;
            const fallbackTop = Math.min(window.innerHeight - 48, Math.max(8, pointerY + 10));
            const fallbackLeft = Math.min(window.innerWidth - 220, Math.max(8, pointerX));

            floatingButton.style.top = `${fallbackTop}px`;
            floatingButton.style.left = `${fallbackLeft}px`;
          }
          
          // Hover effect
          floatingButton.addEventListener('mouseenter', () => {
            floatingButton.style.transform = 'translateY(-2px) scale(1.01)';
            floatingButton.style.boxShadow = '0 16px 30px rgba(155, 22, 31, 0.42)';
            floatingButton.style.filter = 'brightness(1.08) saturate(1.05)';
          });
          
          floatingButton.addEventListener('mouseleave', () => {
            floatingButton.style.transform = 'translateY(0) scale(1)';
            floatingButton.style.boxShadow = '0 12px 26px rgba(155, 22, 31, 0.34)';
            floatingButton.style.filter = 'brightness(1)';
          });
          
          // Au clic:
          // 1) on sauvegarde la sélection
          // 2) on demande l'ouverture du side panel
          // 3) le side panel lit la donnée et lance la traduction
          floatingButton.addEventListener('click', async (event) => {
            event.preventDefault();
            event.stopPropagation();
            
            try {
              if (!checkExtensionValidity()) {
                alert('Extension has been updated. Please refresh the page.');
                removeFloatingButton();
                return;
              }
              
              // Sauvegarder le texte sélectionné
              const saved = await safeChromeStorageSet({ 
                selectedText: selectedText,
                selectedTextUpdatedAt: Date.now()
              });
              
              if (saved) {
                // Ouvrir le side panel
                safeChromeSendMessage({ action: 'openSidePanel' });
              } else {
                alert('Extension not available. Please refresh the page.');
              }
            } catch (error) {
              console.log('Click handler error:', error);
            } finally {
              removeFloatingButton();
            }
          });
          
          (document.body || document.documentElement).appendChild(floatingButton);
        } catch (error) {
          console.log('Error creating button:', error);
        }
      }, 100);
    }
  }, 0);
}

// Écouter les événements de sélection
document.addEventListener('mouseup', handleSelectionTrigger);

// Support sélection clavier (Shift + arrows, Ctrl/Cmd + A, etc.)
document.addEventListener('keyup', (e) => {
  const keys = ['Shift', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'a', 'A'];
  if (keys.includes(e.key) || e.key.startsWith('Arrow')) {
    handleSelectionTrigger(e);
  }
});

// Cacher le bouton quand on clique ailleurs
document.addEventListener('mousedown', (e) => {
  if (floatingButton && !floatingButton.contains(e.target)) {
    removeFloatingButton();
  }
});

// Cacher le bouton quand on scroll
window.addEventListener('scroll', () => {
  removeFloatingButton();
});

// Cacher le bouton quand la fenêtre perd le focus
window.addEventListener('blur', () => {
  removeFloatingButton();
});

// Nettoyer quand la page est déchargée
window.addEventListener('beforeunload', () => {
  removeFloatingButton();
});

// Réessayer périodiquement de vérifier l'extension
setInterval(() => {
  // Nettoyage défensif si le contexte extension devient invalide.
  if (!checkExtensionValidity()) {
    removeFloatingButton();
  }
}, 1000);