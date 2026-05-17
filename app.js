// --- Configuration ---
const STORAGE_KEY = 'glowup_api_key';
const MODEL = "llama-3.2-11b-vision-preview"; // Modèle de vision ultra-rapide sur Groq

// Supabase Config (Intégration Arcade sécurisée)
const SUPABASE_URL = "https://hedimvodzdzwnluekmtd.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhlZGltdm9kemR6d25sdWVrbXRkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzA3NjM3NTMsImV4cCI6MjA4NjMzOTc1M30.OJe37omxb53GnD0uohQ6tfxZPM48daH_sO1YR4SPHCw";
const supabaseClient = (typeof supabase !== 'undefined') ? supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;

// --- Elements ---
const modeCards = document.querySelectorAll('.hub-card');
const cameraInput = document.getElementById('camera-input');
const galleryInput = document.getElementById('gallery-input');
const preview = document.getElementById('preview');
const dropZone = document.getElementById('drop-zone');
const analyzeBtn = document.getElementById('analyze-btn');
const resultsArea = document.getElementById('results');
const standardResults = document.getElementById('standard-results');
const notesResults = document.getElementById('notes-results');
const cuisineResults = document.getElementById('cuisine-results');
const chatResults = document.getElementById('chat-results');
const categoryTitle = document.getElementById('category-title');
const categoryDesc = document.getElementById('category-desc');

// Modals Elements
const settingsModal = document.getElementById('settings-modal');
const openSettings = document.getElementById('open-settings');
const closeModal = document.getElementById('close-modal');
const closeModalX = document.getElementById('close-modal-x');
const apiKeyInput = document.getElementById('api-key-input');
const saveKeyBtn = document.getElementById('save-key');

// --- State ---
let currentCategory = 'glowup';
let selectedImageBase64 = null;
let sessionApiKey = null;
let currentPseudo = localStorage.getItem('glowup_user_pseudo') || null;
let lastRawResponse = null;
let isPremiumUser = localStorage.getItem('glowup_premium') === 'true';
const HISTORY_KEY = 'glowup_history';

// --- Auth Utils ---
async function hashPassword(password, pseudo) {
    if (!password) return "";
    const p = pseudo || "";
    const salt = "pingpong_smash_secure_v1_";
    const msgUint8 = new TextEncoder().encode(password + salt + p.toLowerCase());
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// --- Storage Helpers ---
function getApiKey() {
    try { return localStorage.getItem(STORAGE_KEY) || sessionApiKey; }
    catch (e) { return sessionApiKey; }
}
function setApiKey(key) {
    sessionApiKey = key;
    try { localStorage.setItem(STORAGE_KEY, key); } catch (e) {}
}

// --- Init ---
window.onload = () => {
    // 1. Enregistrement PWA (Installation mobile)
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // Lucide Icons init
    if (typeof lucide !== 'undefined') lucide.createIcons();

    const savedKey = getApiKey();
    if (savedKey) apiKeyInput.value = savedKey;

    // 2. Assistant de Configuration Initiale (Charte / Politique obligatoire)
    const privacyAccepted = localStorage.getItem('glowup_privacy_accepted') === 'true';
    const privacyModal = document.getElementById('privacy-modal');
    const step1 = document.getElementById('step-1');
    const step2 = document.getElementById('step-2');

    if (privacyModal && step1 && step2) {
        if (privacyAccepted && savedKey && savedKey.startsWith('gsk_')) {
            privacyModal.style.display = 'none';
        } else {
            // Toujours afficher l'étape 1 si l'application n'est pas entièrement configurée
            privacyModal.style.display = 'flex';
            step1.style.display = 'block';
            step2.style.display = 'none';
        }
    }

    // Bouton Étape 1 (Privacy)
    document.getElementById('accept-privacy').onclick = () => {
        localStorage.setItem('glowup_privacy_accepted', 'true');
        const key = getApiKey();
        if (key && key.startsWith('gsk_')) {
            if (privacyModal) privacyModal.style.display = 'none';
            showToast("Content de te revoir !", "success");
        } else {
            step1.style.display = 'none';
            step2.style.display = 'block';
        }
    };

    // Bouton Étape 2 (Clé API)
    document.getElementById('finish-setup').onclick = () => {
        const key = document.getElementById('setup-api-key').value.trim();
        if (key.startsWith('gsk_')) {
            setApiKey(key);
            apiKeyInput.value = key;
            if (privacyModal) privacyModal.style.display = 'none';
            showToast("GlowUp AI activé avec succès !", "success");
        } else {
            showToast("Clé invalide (doit commencer par gsk_)", "error");
        }
    };

    // 3. Initialiser les écouteurs d'onglets Paramètres
    initSettingsTabs();

    // 4. Initialiser la modale Politique de Confidentialité interne
    initPrivacyPolicyListeners();

    // 5. Initialiser les fonctionnalités Premium
    initPremiumLogic();

    // 6. Charger l'historique et le profil utilisateur
    initAuth();
    loadCustomBackground();
    renderHistory();
};

// --- Paramètres par Onglets (Compact, sans barre de défilement) ---
function initSettingsTabs() {
    const tabBtns = document.querySelectorAll('.settings-tab-btn');
    const tabContents = document.querySelectorAll('.settings-tab-content');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            tabBtns.forEach(b => {
                b.style.background = 'var(--glass)';
                b.style.color = 'var(--text-muted)';
            });
            btn.style.background = 'var(--primary)';
            btn.style.color = 'white';

            const targetTab = btn.dataset.tab;
            tabContents.forEach(content => {
                if (content.id === `tab-content-${targetTab}`) {
                    content.style.display = 'block';
                } else {
                    content.style.display = 'none';
                }
            });
        });
    });
}

// --- Modale de Politique de Confidentialité Interne ---
let openedFromSettings = false;
function initPrivacyPolicyListeners() {
    const privacyPolicyModal = document.getElementById('privacy-policy-modal');
    const openPrivacyPolicyLink = document.getElementById('open-privacy-policy-link');
    const closePrivacyPolicy = document.getElementById('close-privacy-policy');
    const closePrivacyPolicyBtn = document.getElementById('close-privacy-policy-btn');
    const settingsViewPrivacy = document.getElementById('settings-view-privacy');

    const openPrivacyModal = (e, fromSettings = false) => {
        if (e) e.preventDefault();
        openedFromSettings = fromSettings;
        if (privacyPolicyModal) {
            privacyPolicyModal.style.display = 'flex';
            if (typeof lucide !== 'undefined') lucide.createIcons();
        }
    };

    const closePrivacyModal = () => {
        if (privacyPolicyModal) {
            privacyPolicyModal.style.display = 'none';
            if (openedFromSettings) {
                const settingsModal = document.getElementById('settings-modal');
                if (settingsModal) settingsModal.style.display = 'flex';
                openedFromSettings = false;
            }
        }
    };

    if (openPrivacyPolicyLink) openPrivacyPolicyLink.addEventListener('click', (e) => openPrivacyModal(e, false));
    if (closePrivacyPolicy) closePrivacyPolicy.addEventListener('click', closePrivacyModal);
    if (closePrivacyPolicyBtn) closePrivacyPolicyBtn.addEventListener('click', closePrivacyModal);

    if (settingsViewPrivacy) {
        settingsViewPrivacy.addEventListener('click', (e) => {
            const settingsModal = document.getElementById('settings-modal');
            if (settingsModal) settingsModal.style.display = 'none';
            openPrivacyModal(e, true);
        });
    }
}

// --- Navigation Catégories / Hub ---
const categoryInfo = {
    glowup: { title: "💄 Glow Up & Beauté", desc: "Prends en photo ta peau ou ton visage pour des conseils maquillage discret et routine skincare ados." },
    healthy: { title: "🥑 Nourriture Saine & Bowls", desc: "Prends en photo des ingrédients ou un plat pour obtenir une recette ultra-tendance, saine et équilibrée." },
    ootd: { title: "👗 Style & Look OOTD", desc: "Prends en photo ta tenue pour recevoir une note de style stylée, des associations et des accessoires." },
    devoirs: { title: "📝 SOS Devoirs & Exos", desc: "Prends en photo ton exercice de maths, d'anglais ou d'histoire pour avoir une explication simple." },
    setup: { title: "🎮 Setup Gaming & Chambre", desc: "Prends en photo ton setup ou ta chambre pour des conseils déco, LED et organisation." },
    fit: { title: "🏋️ Fit Routine", desc: "Prends en photo ta silhouette, tes baskets ou ta chambre pour un entraînement sur-mesure de 10 min." },
    music: { title: "🎵 Mood Music", desc: "Prends en photo ce qui t'entoure ou ton humeur pour recevoir des recommandations musicales ados." },
    clean: { title: "🧹 Clean Hack", desc: "Prends en photo ton lit défait, ta table encombrée ou une tache pour une astuce magique de rangement." },
    chat: { title: "💬 Ton Ami Virtuel IA", desc: "Parle en direct, discute de tout ou appelle ton IA décontractée à voix haute." }
};

modeCards.forEach(card => {
    card.addEventListener('click', () => {
        const cat = card.dataset.cat;
        currentCategory = cat;

        // Configuration du titre et de la description de la catégorie
        categoryTitle.textContent = categoryInfo[cat].title;
        categoryDesc.textContent = categoryInfo[cat].desc;

        // Transition d'écran
        document.getElementById('hub-view').style.display = 'none';
        document.getElementById('categories-view').style.display = 'block';

        // Nettoyage de l'aperçu précédent
        resetAnalysisZone();

        // Affichage spécifique
        if (cat === 'chat') {
            document.getElementById('drop-zone').style.display = 'none';
            document.querySelector('#categories-view .btn-secondary').parentElement.style.display = 'none';
            document.getElementById('analyze-btn').style.display = 'none';
            document.getElementById('chat-results').style.display = 'block';
            document.getElementById('results').style.display = 'none';
            loadChatHistory();
        } else {
            document.getElementById('drop-zone').style.display = 'flex';
            document.querySelector('#categories-view .btn-secondary').parentElement.style.display = 'grid';
            document.getElementById('analyze-btn').style.display = 'block';
            document.getElementById('chat-results').style.display = 'none';
            document.getElementById('results').style.display = 'none';
        }
    });
});

document.getElementById('back-to-hub').addEventListener('click', () => {
    document.getElementById('hub-view').style.display = 'block';
    document.getElementById('categories-view').style.display = 'none';
});

// --- Gestion des photos (Caméra / Galerie) ---
function resetAnalysisZone() {
    preview.style.display = 'none';
    preview.src = '';
    document.getElementById('drop-text').style.display = 'block';
    selectedImageBase64 = null;
    analyzeBtn.disabled = true;
    analyzeBtn.querySelector('span').textContent = 'Analyser';
    document.getElementById('standard-results').innerHTML = '';
    document.getElementById('notes-results').style.display = 'none';
    document.getElementById('cuisine-results').style.display = 'none';
}

document.getElementById('trigger-camera').addEventListener('click', () => cameraInput.click());
document.getElementById('trigger-gallery').addEventListener('click', () => galleryInput.click());

cameraInput.addEventListener('change', handleFileSelect);
galleryInput.addEventListener('change', handleFileSelect);

// Drag & Drop
dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.style.borderColor = 'var(--primary)'; });
dropZone.addEventListener('dragleave', () => { dropZone.style.borderColor = 'var(--glass-border)'; });
dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = 'var(--glass-border)';
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) processImage(file);
});
dropZone.addEventListener('click', () => galleryInput.click());

function handleFileSelect(e) {
    const file = e.target.files[0];
    if (file) processImage(file);
}

function processImage(file) {
    const reader = new FileReader();
    reader.onload = (event) => {
        selectedImageBase64 = event.target.result;
        preview.src = selectedImageBase64;
        preview.style.display = 'block';
        document.getElementById('drop-text').style.display = 'none';
        analyzeBtn.disabled = false;
    };
    reader.readAsDataURL(file);
}

// --- Appel de l'IA (Requêtes Groq Vision) ---
analyzeBtn.addEventListener('click', async () => {
    const apiKey = getApiKey();
    if (!apiKey) {
        showToast("Configure ta clé API dans les paramètres d'abord !", "error");
        settingsModal.style.display = 'flex';
        return;
    }

    if (!selectedImageBase64) return;

    setLoading(true);

    try {
        const response = await callGroqVision(apiKey, selectedImageBase64);
        displayResults(response);
    } catch (err) {
        console.error(err);
        showToast(err.message || "Erreur de connexion avec l'IA.", "error");
    } finally {
        setLoading(false);
    }
});

function setLoading(isLoading) {
    analyzeBtn.disabled = isLoading;
    const btnText = document.getElementById('btn-text');
    if (btnText) {
        btnText.innerHTML = isLoading ? `<span class="spinner"></span> Analyse en cours...` : "Analyser";
    }
}

async function callGroqVision(apiKey, base64Image) {
    const base64Data = base64Image.split(',')[1];
    
    const prompts = {
        glowup: `CONSIGNE : Analyse le visage/la peau sur l'image de cette personne. Agis comme un coach skincare et beauté pour ados/jeunes. Donne des conseils esthétiques, discrets, tendance, ou une routine simple anti-imperfection. Réponds TOUJOURS au format JSON strict : {"title": "💄 Conseils Glow Up", "content": "### ✨ Routine Skincare :\\n...\\n### 💄 Maquillage Discret :\\n..."}`,
        healthy: `CONSIGNE : Identifie les aliments présents sur la photo. Donne la liste des ingrédients identifiés. Propose ensuite une recette super healthy, saine et tendance (smoothie bowl, avocado toast, bowl d'avoine) avec une estimation des calories. Réponds au format JSON strict : {"title": "🥑 Analyse Healthy", "content": "### 🥣 Recette tendance :\\n...\\n### ⚡ Bienfaits :\\n...", "ingredients": ["ingrédient1", "ingrédient2"]}`,
        ootd: `CONSIGNE : Analyse la tenue vestimentaire sur cette photo. Donne une note de style fun sur 10. Indique des conseils d'association de couleurs, des idées d'accessoires et des alternatives écologiques ou tendances. Réponds au format JSON strict : {"title": "👗 Diagnostic OOTD", "content": "### 🌟 Note de Style : **8/10**\\n### 🕶️ Conseils d'accessoires :\\n...\\n### 👟 Combinaisons idéales :\\n..."}`,
        devoirs: `CONSIGNE : Analyse l'exercice, le texte ou le problème scolaire sur cette photo. Agis comme un prof cool et bienveillant pour ados. Explique la méthode de résolution de manière super claire et simple étape par étape sans jargon. Réponds au format JSON strict : {"title": "📝 SOS Devoirs", "content": "### 🔍 Explication rapide :\\n...\\n### 🚀 Étapes de résolution :\\n...", "items": ["Étape 1...", "Étape 2...", "Étape 3..."]}`,
        setup: `CONSIGNE : Analyse la photo de cette chambre ou de ce bureau gaming/études. Donne des conseils d'optimisation (câbles, lumières LED, disposition d'écran, touches déco esthétiques) pour en faire un espace ultra stylé. Réponds au format JSON strict : {"title": "🎮 Setup Gaming & Room", "content": "### 💡 Éclairage & Ambiance :\\n...\\n### 📦 Rangement & Desk :\\n..."}`,
        fit: `CONSIGNE : Analyse la photo (silhouette, chambre ou matériel) et propose une courte routine sportive de 10 min, amusante et adaptée aux ados (HIIT, abdos, étirements) pour retrouver de l'énergie. Réponds au format JSON strict : {"title": "🏋️ Fit Routine", "content": "### ⚡ Échauffement :\\n...\\n### 🚀 Circuit 10 Min :\\n..."}`,
        music: `CONSIGNE : Analyse l'humeur, les couleurs ou l'ambiance globale de cette photo. Suggère 3 morceaux récents ou légendaires parfaitement assortis à cette ambiance (titre - artiste) avec une phrase d'explication moderne. Réponds au format JSON strict : {"title": "🎵 Mood Music Playlist", "content": "### 🎧 Sélection Spéciale :\\n...\\n### ✨ Ambiance décodée :\\n..."}`,
        clean: `CONSIGNE : Analyse le désordre, la chambre ou la tache sur cette photo. Donne 3 astuces rapides comme l'éclair (clean hacks) pour ranger, nettoyer ou organiser cet espace en un clin d'œil. Réponds au format JSON strict : {"title": "🧹 Clean Hack Rapide", "content": "### 🧼 Astuces Express :\\n...\\n### 🎯 Défi Rangement :\\n..."}`
    };

    const prompt = prompts[currentCategory] || prompts.glowup;

    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            model: MODEL,
            messages: [
                {
                    role: "system",
                    content: "Tu es GlowUp AI, un assistant visuel expert en lifestyle, skincare, devoirs et style pour ados. Réponds TOUJOURS au format JSON strict, en français."
                },
                {
                    role: "user",
                    content: [
                        { type: "text", text: prompt },
                        { type: "image_url", image_url: { url: `data:image/jpeg;base64,${base64Data}` } }
                    ]
                }
            ],
            response_format: { type: "json_object" }
        })
    });

    if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(`Erreur API: ${errData.error?.message || "Inconnue"}`);
    }
    const data = await res.json();
    return JSON.parse(data.choices[0].message.content);
}

// --- Affichage des résultats ---
function displayResults(data, skipSave = false) {
    try {
        lastRawResponse = data;
        
        // Nettoyage complet
        document.getElementById('notes-results').style.display = 'none';
        document.getElementById('cuisine-results').style.display = 'none';
        resultsArea.style.display = 'block';

        // Rendu Markdown simplifié en HTML
        const html = renderMarkdown(data.content || "");
        standardResults.innerHTML = html;
        document.getElementById('result-title').textContent = data.title || "Résultats";

        // Traitement spécifique Devoirs / Scolaire
        if (currentCategory === 'devoirs' && data.items) {
            document.getElementById('notes-results').style.display = 'block';
            const container = document.getElementById('checklist-container');
            container.innerHTML = '';
            data.items.forEach((item, index) => {
                const label = document.createElement('label');
                label.style.cssText = 'display: flex; align-items: flex-start; gap: 10px; font-size: 0.85rem; background: var(--glass); padding: 10px; border-radius: 10px; border: 1px solid var(--glass-border); cursor: pointer;';
                label.innerHTML = `
                    <input type="checkbox" id="check-${index}" style="margin-top: 3px; accent-color: var(--primary);">
                    <span>${item}</span>
                `;
                container.appendChild(label);
            });
        }

        // Traitement spécifique Healthy Food
        if (currentCategory === 'healthy' && data.ingredients) {
            document.getElementById('cuisine-results').style.display = 'block';
            document.getElementById('detected-ingredients').textContent = data.ingredients.join(', ');
        }

        if (!skipSave) {
            saveToHistory(currentCategory, data, selectedImageBase64);
        }
        
        resultsArea.scrollIntoView({ behavior: 'smooth' });

    } catch (e) {
        console.error(e);
        showToast("Erreur d'affichage des résultats.", "error");
    }
}

document.getElementById('close-results').addEventListener('click', () => {
    resultsArea.style.display = 'none';
});

// Génération de recettes Healthy Trendy
document.getElementById('generate-recipes-btn').addEventListener('click', async () => {
    const apiKey = getApiKey();
    if (!apiKey || !lastRawResponse || !lastRawResponse.ingredients) return;

    showToast("🍳 L'IA prépare ta recette...", "info");
    const generateBtn = document.getElementById('generate-recipes-btn');
    generateBtn.disabled = true;

    try {
        const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: "llama-3.1-8b-instant",
                messages: [
                    {
                        role: "system",
                        content: "Tu es un chef cuisinier branché, star de TikTok. Crée une recette rapide, esthétique et très saine pour ados à partir des ingrédients."
                    },
                    {
                        role: "user",
                        content: `Propose une recette simple et saine avec ces ingrédients : ${lastRawResponse.ingredients.join(', ')}. Format Markdown.`
                    }
                ]
            })
        });

        const rData = await res.json();
        const recipeHtml = renderMarkdown(rData.choices[0].message.content);
        
        // Injecter en haut
        const standardResults = document.getElementById('standard-results');
        standardResults.innerHTML = recipeHtml + "<hr style='margin:20px 0; border:0; border-top:1px solid var(--glass-border);'>" + standardResults.innerHTML;
        showToast("Recette prête !", "success");
    } catch (e) {
        showToast("Erreur de génération.", "error");
    } finally {
        generateBtn.disabled = false;
    }
});

// Markdown parser ultra léger
function renderMarkdown(md) {
    return md
        .replace(/### (.*)/g, '<h4 style="margin: 15px 0 8px 0; font-size: 0.95rem; color: var(--secondary);">$1</h4>')
        .replace(/## (.*)/g, '<h3 style="margin: 18px 0 10px 0; font-size: 1.1rem; color: var(--primary);">$1</h3>')
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/^- (.*)/gm, '<div style="margin-left:10px; font-size: 0.88rem; opacity: 0.9; margin-bottom:5px;">• $1</div>')
        .replace(/\n/g, '<br>');
}

// --- Système de Toast & notifications ---
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    let icon = 'info';
    if (type === 'success') icon = 'check-circle';
    if (type === 'error') icon = 'alert-circle';
    
    toast.innerHTML = `<i data-lucide="${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);
    
    if (typeof lucide !== 'undefined') lucide.createIcons();
    
    setTimeout(() => toast.remove(), 3000);
}

// --- Ami Virtuel & Chat Logic ---
let chatMessagesEl = document.getElementById('chat-messages');

document.getElementById('send-chat').addEventListener('click', () => handleChatSend());
document.getElementById('chat-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleChatSend();
});

function loadChatHistory() {
    chatMessagesEl.innerHTML = '';
    let chatHistory = JSON.parse(localStorage.getItem('glowup_chat_history') || '[]');
    if (chatHistory.length === 0) {
        addChatMessage('ai', "Salut ! Je suis ton compagnon IA. Parle-moi de ton style, de ton humeur, ou demande-moi de l'aide pour tes devoirs ! 💬", true);
    } else {
        chatHistory.forEach(msg => addChatMessage(msg.role, msg.text, true));
    }
}

function addChatMessage(role, text, skipSave = false) {
    const bubble = document.createElement('div');
    bubble.className = `chat-bubble ${role}`;
    bubble.textContent = text;
    chatMessagesEl.appendChild(bubble);
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;

    if (!skipSave) {
        let chatHistory = JSON.parse(localStorage.getItem('glowup_chat_history') || '[]');
        chatHistory.push({ role, text, date: new Date().toISOString() });
        localStorage.setItem('glowup_chat_history', JSON.stringify(chatHistory.slice(-50)));
    }
}

async function handleChatSend() {
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    
    input.value = "";
    addChatMessage('user', text);
    
    const apiKey = getApiKey();
    if (!apiKey) {
        addChatMessage('ai', "Configure d'abord ta clé Groq dans les paramètres pour qu'on puisse discuter ! ⚙️");
        return;
    }

    try {
        let chatHistory = JSON.parse(localStorage.getItem('glowup_chat_history') || '[]');
        let apiMessages = [
            { 
                role: "system", 
                content: `Tu es l'Ami Virtuel IA cool de ${currentPseudo || 'ton pote'}. 
                Style : très cool, jeune, amical. Tu tutoies systématiquement.
                Parle comme un pote sur WhatsApp ou TikTok. Utilise des abréviations sympa (cc, cv, mrc, slt, jpp, grave) et des emojis. Garde des réponses courtes (2-3 phrases max).` 
            }
        ];
        
        const recent = chatHistory.slice(-10);
        recent.forEach(msg => {
            apiMessages.push({
                role: msg.role === 'ai' ? 'assistant' : msg.role,
                content: msg.text
            });
        });

        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                model: "llama-3.1-8b-instant",
                messages: apiMessages
            })
        });
        const data = await response.json();
        const reply = data.choices[0].message.content;
        addChatMessage('ai', reply);
    } catch (e) {
        addChatMessage('ai', "Mince, j'ai un petit bug de réseau... Réessaye ? 🌐");
    }
}

// Téléchargement historique discussion
document.getElementById('download-chat').addEventListener('click', () => {
    const chatHistory = JSON.parse(localStorage.getItem('glowup_chat_history') || '[]');
    if (chatHistory.length <= 1) return showToast("Rien à télécharger !", "error");

    let text = "--- MA DISCUSSION GLOWUP AI ---\n\n";
    chatHistory.forEach(msg => {
        const name = msg.role === 'user' ? "MOI" : "AMI IA";
        text += `[${new Date(msg.date).toLocaleTimeString()}] ${name}: ${msg.text}\n\n`;
    });

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `discussion_glowup_${new Date().toLocaleDateString()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
});

// --- Synthèse et Reconnaissance Vocale (Premium) ---
let recognition = null;
let isCallMuted = false;

function speakResponse(text) {
    if (typeof speechSynthesis === 'undefined') return;
    window.speechSynthesis.cancel(); // Annuler voix en cours

    const utterance = new SpeechSynthesisUtterance(text);
    const selectedVoiceName = localStorage.getItem('glowup_voice_name');
    const voices = speechSynthesis.getVoices();
    
    if (selectedVoiceName) {
        const voice = voices.find(v => v.name === selectedVoiceName);
        if (voice) utterance.voice = voice;
    } else {
        const frVoice = voices.find(v => v.lang.startsWith('fr'));
        if (frVoice) utterance.voice = frVoice;
    }
    
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
}

function initSpeech() {
    const SpeechClass = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechClass) return;
    
    recognition = new SpeechClass();
    recognition.lang = 'fr-FR';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onresult = async (e) => {
        const text = e.results[0][0].transcript;
        addChatMessage('user', text);
        document.getElementById('call-status').textContent = "L'IA réfléchit...";

        const apiKey = getApiKey();
        try {
            let chatHistory = JSON.parse(localStorage.getItem('glowup_chat_history') || '[]');
            let apiMessages = [
                { 
                    role: "system", 
                    content: "Tu es au téléphone avec ton pote. Donne des réponses TRÈS COURTES (1 phrase) pour un dialogue fluide de vive voix. Utilise des emojis." 
                }
            ];
            chatHistory.slice(-5).forEach(msg => {
                apiMessages.push({ role: msg.role === 'ai' ? 'assistant' : msg.role, content: msg.text });
            });

            const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
                body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: apiMessages, max_tokens: 60 })
            });
            const data = await res.json();
            const reply = data.choices[0].message.content;
            addChatMessage('ai', reply);
            document.getElementById('call-status').textContent = "L'IA parle...";
            speakResponse(reply);
        } catch (e) {
            speakResponse("Pardon, j'ai eu une coupure.");
        }
    };

    recognition.onend = () => {
        const overlay = document.getElementById('call-overlay');
        if (overlay.style.display === 'flex' && !isCallMuted) {
            document.getElementById('call-status').textContent = "À toi de parler...";
            recognition.start();
        }
    };
}

async function startCall() {
    if (!isPremiumUser) {
        document.getElementById('premium-modal').style.display = 'flex';
        return;
    }
    const overlay = document.getElementById('call-overlay');
    overlay.style.display = 'flex';
    document.getElementById('call-status').textContent = "Connexion...";
    
    if (!recognition) initSpeech();
    
    const welcome = `Salut ! Content de t'avoir de vive voix, quoi de neuf ?`;
    speakResponse(welcome);
    
    setTimeout(() => {
        if (recognition && !isCallMuted) {
            document.getElementById('call-status').textContent = "À toi de parler...";
            recognition.start();
        }
    }, 2000);
}

document.getElementById('call-ai').addEventListener('click', startCall);

document.getElementById('end-call').addEventListener('click', () => {
    document.getElementById('call-overlay').style.display = 'none';
    window.speechSynthesis.cancel();
    if (recognition) recognition.stop();
});

document.getElementById('mute-call').addEventListener('click', () => {
    isCallMuted = !isCallMuted;
    const btn = document.getElementById('mute-call');
    btn.style.background = isCallMuted ? "#ef4444" : "rgba(255,255,255,0.1)";
    btn.innerHTML = isCallMuted ? '<i data-lucide="mic"></i>' : '<i data-lucide="mic-off"></i>';
    if (typeof lucide !== 'undefined') lucide.createIcons();
    
    if (isCallMuted) {
        if (recognition) recognition.stop();
    } else {
        if (recognition) recognition.start();
    }
});

// Voix Select population
function populateVoiceList() {
    if (typeof speechSynthesis === 'undefined') return;
    const voices = speechSynthesis.getVoices();
    const select = document.getElementById('voice-select');
    if (!select) return;

    select.innerHTML = '';
    const frVoices = voices.filter(v => v.lang.startsWith('fr'));
    
    if (frVoices.length === 0) {
        const opt = document.createElement('option');
        opt.textContent = "Aucune voix française trouvée";
        select.appendChild(opt);
        return;
    }

    const saved = localStorage.getItem('glowup_voice_name');
    frVoices.forEach(voice => {
        const opt = document.createElement('option');
        opt.textContent = voice.name.replace('Microsoft', 'MS').replace('Google', 'Google').replace('Desktop', '').trim();
        opt.value = voice.name;
        if (saved && voice.name === saved) opt.selected = true;
        select.appendChild(opt);
    });
}

if (typeof speechSynthesis !== 'undefined') {
    speechSynthesis.onvoiceschanged = populateVoiceList;
    setTimeout(populateVoiceList, 600);
}

document.getElementById('voice-select')?.addEventListener('change', (e) => {
    localStorage.setItem('glowup_voice_name', e.target.value);
    speakResponse("Salut mon pote ! Tu aimes ma voix ?");
});

// --- Historique ---
function saveToHistory(category, data, base64) {
    let hist = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    hist.push({
        category,
        title: data.title || "Analyse",
        content: data.content || "",
        ingredients: data.ingredients || null,
        items: data.items || null,
        base64,
        date: new Date().toISOString()
    });
    localStorage.setItem(HISTORY_KEY, JSON.stringify(hist.slice(-20)));
    renderHistory();
}

function renderHistory() {
    const list = document.getElementById('history-list');
    if (!list) return;

    const hist = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (hist.length === 0) {
        list.innerHTML = `<p style="font-size: 0.8rem; opacity: 0.6; text-align: center; padding: 15px;">Aucune analyse récente.</p>`;
        return;
    }

    list.innerHTML = '';
    hist.slice().reverse().forEach((item, index) => {
        const el = document.createElement('div');
        el.className = 'hub-card';
        el.style.cssText = 'flex-direction: row; justify-content: flex-start; gap: 15px; padding: 12px 15px; width: 100%; text-align: left;';
        el.innerHTML = `
            <img src="${item.base64 || 'https://api.dicebear.com/7.x/shapes/svg'}" style="width: 40px; height: 40px; border-radius: 10px; object-fit: cover;">
            <div style="flex: 1;">
                <h4 style="font-size: 0.85rem; font-weight: 800;">${item.title}</h4>
                <p style="font-size: 0.72rem; opacity: 0.6;">${new Date(item.date).toLocaleDateString()}</p>
            </div>
            <button class="btn-secondary" style="padding: 6px 10px; font-size: 0.7rem; margin: 0; border-radius: 8px;">Voir</button>
        `;
        
        el.querySelector('button').onclick = () => {
            currentCategory = item.category;
            categoryTitle.textContent = categoryInfo[item.category].title;
            categoryDesc.textContent = categoryInfo[item.category].desc;
            
            document.getElementById('hub-view').style.display = 'none';
            document.getElementById('categories-view').style.display = 'block';
            document.getElementById('drop-zone').style.display = 'flex';
            document.getElementById('analyze-btn').style.display = 'block';
            document.getElementById('chat-results').style.display = 'none';
            
            preview.src = item.base64;
            preview.style.display = 'block';
            document.getElementById('drop-text').style.display = 'none';
            selectedImageBase64 = item.base64;
            analyzeBtn.disabled = false;
            
            displayResults(item, true);
        };
        
        list.appendChild(el);
    });
}

document.getElementById('show-history').addEventListener('click', () => {
    const panel = document.getElementById('history-panel');
    const isHidden = panel.style.display === 'none';
    panel.style.display = isHidden ? 'block' : 'none';
    document.getElementById('show-history').innerHTML = isHidden ? 
        `<i data-lucide="eye-off" style="width: 16px; height: 16px;"></i> Masquer l'historique` : 
        `<i data-lucide="history" style="width: 16px; height: 16px;"></i> Historique récent`;
    if (typeof lucide !== 'undefined') lucide.createIcons();
});

// --- Premium logic ---
function initPremiumLogic() {
    const buyBtn = document.getElementById('buy-premium-btn');
    const upgradeSettings = document.getElementById('upgrade-btn-settings');
    const premiumModal = document.getElementById('premium-modal');
    
    const updatePremiumUI = () => {
        isPremiumUser = localStorage.getItem('glowup_premium') === 'true';
        const label = document.getElementById('account-status-label');
        if (label) {
            label.innerHTML = isPremiumUser ? 
                `<span style="color:var(--primary)">👑 Premium Actif</span>` : 
                `<span style="color:var(--text-muted)">Membre :</span> Gratuit`;
        }
        if (upgradeSettings) upgradeSettings.style.display = isPremiumUser ? 'none' : 'block';
        
        // Retirer premium-locked du bouton call si Premium
        const callBtn = document.getElementById('call-ai');
        if (callBtn) {
            if (isPremiumUser) callBtn.classList.remove('premium-locked');
            else callBtn.classList.add('premium-locked');
        }
    };

    if (upgradeSettings) upgradeSettings.onclick = () => {
        settingsModal.style.display = 'none';
        premiumModal.style.display = 'flex';
    };

    if (buyBtn) buyBtn.onclick = () => {
        localStorage.setItem('glowup_premium', 'true');
        showToast("👑 Félicitations, tu es Premium à vie !", "success");
        premiumModal.style.display = 'none';
        updatePremiumUI();
        speakResponse("Merci pour ton soutien ! Tu es maintenant Premium à vie !");
    };

    document.getElementById('close-premium').onclick = () => premiumModal.style.display = 'none';
    updatePremiumUI();
}

// Custom background logic
document.getElementById('bg-upload')?.addEventListener('change', async (e) => {
    if (!isPremiumUser) {
        e.preventDefault();
        settingsModal.style.display = 'none';
        document.getElementById('premium-modal').style.display = 'flex';
        return;
    }
    const file = e.target.files[0];
    if (file) {
        const base64 = await compressImage(file);
        localStorage.setItem('glowup_custom_bg', base64);
        applyBackground(base64);
    }
});

function applyBackground(base64) {
    document.body.style.backgroundImage = `linear-gradient(var(--bg-overlay), var(--bg-overlay)), url(${base64})`;
}

function loadCustomBackground() {
    const saved = localStorage.getItem('glowup_custom_bg');
    if (saved) applyBackground(saved);
}

async function compressImage(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const MAX_WIDTH = 800;
                const scale = MAX_WIDTH / img.width;
                canvas.width = MAX_WIDTH;
                canvas.height = img.height * scale;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.7));
            };
        };
    });
}

// --- Autre logique (Paramètres Gear, Auth, Diagnostics, Reset) ---

// Toggle visibilité mot de passe
document.getElementById('toggle-password').addEventListener('click', () => {
    const passInput = document.getElementById('password-input');
    const toggleBtn = document.getElementById('toggle-password');
    const icon = toggleBtn.querySelector('i, svg');
    
    if (passInput.type === 'password') {
        passInput.type = 'text';
        if (icon) icon.setAttribute('data-lucide', 'eye-off');
    } else {
        passInput.type = 'password';
        if (icon) icon.setAttribute('data-lucide', 'eye');
    }
    if (typeof lucide !== 'undefined') lucide.createIcons();
});

// Ouvrir/Fermer Paramètres
openSettings.addEventListener('click', () => {
    settingsModal.style.display = 'flex';
    // Activer l'onglet par défaut "ia"
    const firstTabBtn = document.querySelector('.settings-tab-btn[data-tab="ia"]');
    if (firstTabBtn) firstTabBtn.click();
});
const closeSettingsModal = () => settingsModal.style.display = 'none';
closeModal.addEventListener('click', closeSettingsModal);
closeModalX.addEventListener('click', closeSettingsModal);
saveKeyBtn.addEventListener('click', () => {
    const key = apiKeyInput.value.trim();
    if (key.startsWith('gsk_') || key === "") {
        setApiKey(key);
        showToast("Configuration enregistrée !", "success");
        closeSettingsModal();
    } else {
        showToast("Clé API invalide (gsk_...)", "error");
    }
});

// Autocomplete Auth UI
function initAuth() {
    if (currentPseudo) updateAuthUI(true, currentPseudo);
}

document.getElementById('login-btn').addEventListener('click', async () => {
    const pseudo = document.getElementById('pseudo-input').value.trim();
    const password = document.getElementById('password-input').value.trim();
    const errorEl = document.getElementById('auth-error');
    const loginBtn = document.getElementById('login-btn');

    if (!pseudo || !password) {
        errorEl.textContent = "Pseudo et mot de passe requis";
        errorEl.style.display = 'block';
        return;
    }

    errorEl.style.display = 'none';
    loginBtn.disabled = true;
    loginBtn.textContent = "Vérification...";

    try {
        const hash = await hashPassword(password, pseudo);
        
        if (!supabaseClient) {
            // Mode local hors-ligne / fallback si Supabase n'est pas accessible
            loginSuccess(pseudo, `https://api.dicebear.com/7.x/bottts/svg?seed=${pseudo}`);
            return;
        }

        let { data: profile, error } = await supabaseClient
            .from('profils_arcade')
            .select('*')
            .eq('pseudo', pseudo)
            .maybeSingle();

        if (profile) {
            if (profile.password_hash === hash) {
                loginSuccess(pseudo, profile.avatar_url);
            } else {
                throw new Error("Mot de passe incorrect");
            }
        } else {
            const avatarUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=${pseudo}`;
            const { error: insError } = await supabaseClient
                .from('profils_arcade')
                .insert([{ pseudo, password_hash: hash, avatar_url: avatarUrl }]);
            
            if (insError) throw insError;
            loginSuccess(pseudo, avatarUrl);
        }
    } catch (e) {
        errorEl.textContent = e.message;
        errorEl.style.display = 'block';
    } finally {
        loginBtn.disabled = false;
        loginBtn.textContent = "Se connecter / S'inscrire";
    }
});

function loginSuccess(pseudo, avatar) {
    currentPseudo = pseudo;
    localStorage.setItem('glowup_user_pseudo', pseudo);
    if (avatar) localStorage.setItem('glowup_user_avatar', avatar);
    updateAuthUI(true, pseudo, avatar);
    showToast(`Salut ${pseudo} ! Connecté !`, "success");
}

document.getElementById('logout-btn').addEventListener('click', () => {
    currentPseudo = null;
    localStorage.removeItem('glowup_user_pseudo');
    localStorage.removeItem('glowup_user_avatar');
    updateAuthUI(false);
    showToast("Déconnexion réussie.", "info");
});

function updateAuthUI(isLoggedIn, pseudo = "", avatar = "") {
    const loginView = document.getElementById('login-view');
    const loggedView = document.getElementById('logged-view');
    const userBadge = document.getElementById('user-badge');
    const userName = document.getElementById('user-name');
    const userAvatar = document.getElementById('user-avatar');
    const loggedPseudo = document.getElementById('logged-pseudo');
    
    if (isLoggedIn) {
        loginView.style.display = 'none';
        loggedView.style.display = 'block';
        userBadge.style.display = 'flex';
        userName.textContent = pseudo;
        loggedPseudo.textContent = pseudo;
        const savedAvatar = avatar || localStorage.getItem('glowup_user_avatar');
        if (savedAvatar) userAvatar.src = savedAvatar;
    } else {
        loginView.style.display = 'block';
        loggedView.style.display = 'none';
        userBadge.style.display = 'none';
    }
}

// Diagnostique
document.getElementById('run-diagnostic').onclick = async () => {
    showToast("🔍 Diagnostic en cours...", "info");
    const r = [];
    let err = 0;
    
    const check = (name, cond) => {
        if (cond) r.push(`✅ ${name}`);
        else { r.push(`❌ ${name}`); err++; }
    };

    check("Grille du Hub présente", !!document.getElementById('hub-view'));
    check("Zone de chat présente", !!document.getElementById('chat-messages'));
    check("API Key configurée", !!getApiKey());
    check("Fonction callGroqVision définie", typeof callGroqVision === 'function');
    
    if (getApiKey()) {
        try {
            const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: { "Authorization": `Bearer ${getApiKey()}`, "Content-Type": "application/json" },
                body: JSON.stringify({ model: "llama-3.1-8b-instant", messages: [{role:"user", content:"ping"}], max_tokens:1 })
            });
            check("Connexion API Groq OK", res.ok);
        } catch (e) {
            check("Connexion API Groq OK", false);
        }
    }
    
    if (err === 0) {
        alert("🎉 DIAGNOSTIC RÉUSSI !\nTous les systèmes sont opérationnels.\n\n" + r.join('\n'));
    } else {
        alert("⚠️ DIAGNOSTIC ÉCHOUÉ (" + err + " erreurs)\n\n" + r.join('\n'));
    }
};

// Reset Application (Retour Étape 1 avec charte)
document.getElementById('reset-app').onclick = () => {
    if (confirm("⚠️ ATTENTION : Cela va réinitialiser l'application, supprimer tes clés, ton historique et tes préférences. Continuer ?")) {
        localStorage.clear();
        sessionStorage.clear();
        location.reload(); // Rechargement forcé de la page
    }
};
