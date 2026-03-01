const ADJECTIVES = [
    "swift", "bold", "calm", "cool", "dark", "deep", "fast", "free",
    "gold", "keen", "neon", "pale", "rare", "slim", "true", "warm",
    "wild", "wise", "zinc", "iron", "blue", "jade", "mint", "ruby",
    "onyx", "dusk", "haze", "grim", "soft", "thin", "flat", "crisp"
];

const NOUNS = [
    "fox", "owl", "ray", "bay", "elm", "gem", "hex", "arc",
    "bit", "dot", "ink", "oak", "orb", "key", "bee", "ram",
    "fin", "ash", "dew", "fog", "ice", "sky", "sun", "web",
    "box", "cog", "dye", "eel", "fig", "gut", "hub", "ion"
];

const RESERVED_NAMES = [
    "admin", "postmaster", "abuse", "root", "webmaster",
    "hostmaster", "info", "support", "noreply", "no-reply",
    "mailer-daemon", "null", "spam", "help", "contact"
];

const API_BASE = "https://mail-api.e5g.dev";
const POLL_INTERVAL = 5000;
const PUBLIC_DOMAIN = "t.e5g.dev";

let currentAddress = "";
let emails = [];
let selectedEmailId = null;
let pollTimer = null;
let previousEmailCount = 0;

const currentAddressEl = document.getElementById("current-address");
const copyBtn = document.getElementById("copy-btn");
const customLocalInput = document.getElementById("custom-local");
const generateBtn = document.getElementById("generate-btn");
const claimBtn = document.getElementById("claim-btn");
const inputError = document.getElementById("input-error");
const emailCount = document.getElementById("email-count");
const inboxList = document.getElementById("inbox-list");
const refreshBtn = document.getElementById("refresh-btn");
const deleteAllBtn = document.getElementById("delete-all-btn");
const emailOverlay = document.getElementById("email-overlay");
const closeEmailBtn = document.getElementById("close-email-btn");
const deleteEmailBtn = document.getElementById("delete-email-btn");
const emailSubject = document.getElementById("email-subject");
const emailFrom = document.getElementById("email-from");
const emailTo = document.getElementById("email-to");
const emailDate = document.getElementById("email-date");
const emailHtmlFrame = document.getElementById("email-html-frame");
const emailTextBody = document.getElementById("email-text-body");
const viewHtmlBtn = document.getElementById("view-html-btn");
const viewTextBtn = document.getElementById("view-text-btn");
const emailAttachments = document.getElementById("email-attachments");
const attachmentList = document.getElementById("attachment-list");
const toastContainer = document.getElementById("toast-container");

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomPick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function generateRandomLocal() {
    const adj = randomPick(ADJECTIVES);
    const noun = randomPick(NOUNS);
    const num = randomInt(10, 99);
    return `${adj}-${noun}-${num}`;
}

function sanitizeLocalPart(input) {
    let clean = input.toLowerCase().replace(/[^a-z0-9.\-_]/g, "");
    clean = clean.replace(/\.{2,}/g, ".").replace(/-{2,}/g, "-").replace(/_{2,}/g, "_");
    clean = clean.replace(/^[^a-z0-9]+/, "").replace(/[^a-z0-9]+$/, "");
    return clean.substring(0, 64);
}

function validateLocalPart(local) {
    if (local.length < 2) {
        return "Address must be at least 2 characters";
    }
    if (local.length > 64) {
        return "Address must be 64 characters or fewer";
    }
    if (!/^[a-z0-9][a-z0-9.\-_]*[a-z0-9]$/.test(local) && local.length > 1) {
        return "Must start and end with a letter or number";
    }
    if (RESERVED_NAMES.includes(local)) {
        return "That address is reserved";
    }
    return null;
}

function setAddress(local) {
    currentAddress = `${local}@${PUBLIC_DOMAIN}`;
    currentAddressEl.textContent = currentAddress;
    customLocalInput.value = local;
    previousEmailCount = 0;
    emails = [];
    renderInbox();
    restartPolling();
}

function showError(message) {
    inputError.textContent = message;
    inputError.classList.remove("hidden");
}

function hideError() {
    inputError.classList.add("hidden");
}

function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            toast.classList.add("active");
        });
    });
    setTimeout(() => {
        toast.classList.remove("active");
        setTimeout(() => toast.remove(), 300);
    }, 3200);
}

function formatTime(dateStr) {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now - date;
    if (diff < 60000) return "just now";
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatFullDate(dateStr) {
    const date = new Date(dateStr);
    return date.toLocaleString("en-US", {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
}

function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
}

async function fetchEmails() {
    if (!currentAddress) return;
    try {
        const resp = await fetch(`${API_BASE}/api/emails?address=${encodeURIComponent(currentAddress)}`, {
            headers: { "Content-Type": "application/json" }
        });
        if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
        }
        const data = await resp.json();
        const newEmails = data.emails || [];

        if (newEmails.length > previousEmailCount && previousEmailCount > 0) {
            const diff = newEmails.length - previousEmailCount;
            showToast(`${diff} new email${diff > 1 ? "s" : ""} received`, "success");
        }
        previousEmailCount = newEmails.length;
        emails = newEmails;
        renderInbox();
    } catch (err) {
        console.error("Failed to fetch emails:", err);
    }
}

async function fetchSingleEmail(id) {
    try {
        const resp = await fetch(`${API_BASE}/api/email/${id}?address=${encodeURIComponent(currentAddress)}`, {
            headers: { "Content-Type": "application/json" }
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        return await resp.json();
    } catch (err) {
        console.error("Failed to fetch email:", err);
        showToast("Failed to load email", "error");
        return null;
    }
}

async function deleteAllEmails() {
    if (!currentAddress) return;
    try {
        const resp = await fetch(`${API_BASE}/api/delete`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ address: currentAddress })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        emails = [];
        previousEmailCount = 0;
        renderInbox();
        showToast("All emails deleted", "info");
    } catch (err) {
        console.error("Failed to delete emails:", err);
        showToast("Failed to delete emails", "error");
    }
}

async function deleteSingleEmail(id) {
    if (!currentAddress) return;
    try {
        const resp = await fetch(`${API_BASE}/api/delete`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ address: currentAddress, id })
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        emails = emails.filter(e => e.id !== id);
        previousEmailCount = emails.length;
        renderInbox();
        closeEmailOverlay();
        showToast("Email deleted", "info");
    } catch (err) {
        console.error("Failed to delete email:", err);
        showToast("Failed to delete email", "error");
    }
}

function renderInbox() {
    emailCount.textContent = emails.length;
    if (emails.length === 0) {
        inboxList.innerHTML = `
            <div class="inbox-empty">
                <p>No emails yet</p>
                <p class="text-faint">Waiting for incoming mail&hellip;</p>
            </div>`;
        return;
    }

    const sorted = [...emails].sort((a, b) => new Date(b.date) - new Date(a.date));
    inboxList.innerHTML = sorted.map(email => `
        <div class="email-item" data-id="${escapeHtml(email.id)}">
            <div class="email-item-content">
                <div class="email-item-top">
                    <span class="email-item-from">${escapeHtml(email.from || "Unknown")}</span>
                    <span class="email-item-time">${formatTime(email.date)}</span>
                </div>
                <div class="email-item-subject">${escapeHtml(email.subject || "(no subject)")}</div>
                <div class="email-item-preview">${escapeHtml(email.preview || "")}</div>
            </div>
        </div>`).join("");

    inboxList.querySelectorAll(".email-item").forEach(item => {
        item.addEventListener("click", () => openEmail(item.dataset.id));
    });
}

async function openEmail(id) {
    selectedEmailId = id;
    const email = await fetchSingleEmail(id);
    if (!email) return;

    emailSubject.textContent = email.subject || "(no subject)";
    emailFrom.textContent = `From: ${email.from || "Unknown"}`;
    emailTo.textContent = `To: ${email.to || currentAddress}`;
    emailDate.textContent = formatFullDate(email.date);

    if (email.html) {
        const darkWrapper = `
            <html><head><style>
                body { font-family: -apple-system, sans-serif; font-size: 14px; line-height: 1.6; color: #1c1917; background: #fafaf9; padding: 16px; margin: 0; word-break: break-word; }
                img { max-width: 100%; height: auto; }
                a { color: #3b82f6; }
                pre { overflow-x: auto; }
            </style></head><body>${email.html}</body></html>`;
        emailHtmlFrame.srcdoc = darkWrapper;
        emailHtmlFrame.classList.remove("hidden");
        emailTextBody.classList.add("hidden");
        viewHtmlBtn.classList.add("active");
        viewTextBtn.classList.remove("active");
    } else {
        emailHtmlFrame.classList.add("hidden");
        emailTextBody.classList.remove("hidden");
        emailTextBody.textContent = email.text || "(empty message)";
        viewTextBtn.classList.add("active");
        viewHtmlBtn.classList.remove("active");
    }

    if (email.attachments && email.attachments.length > 0) {
        emailAttachments.classList.remove("hidden");
        attachmentList.innerHTML = email.attachments.map(att => {
            const isImage = att.mimeType && att.mimeType.startsWith("image/");
            const preview = isImage && att.content
                ? `<img class="attachment-preview" src="data:${att.mimeType};base64,${att.content}" alt="${escapeHtml(att.filename)}">`
                : `<div class="attachment-preview" style="display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--text-faint);font-size:0.7rem;font-family:var(--font-mono);">${escapeHtml(att.mimeType?.split("/")[1]?.substring(0, 4)?.toUpperCase() || "FILE")}</div>`;
            return `
                <div class="attachment-item">
                    ${preview}
                    <div class="attachment-info">
                        <div class="attachment-name">${escapeHtml(att.filename || "unnamed")}</div>
                        <div class="attachment-meta">${escapeHtml(att.mimeType || "unknown")} &middot; ${formatSize(att.size || 0)}</div>
                    </div>
                </div>`;
        }).join("");
    } else {
        emailAttachments.classList.add("hidden");
    }

    emailOverlay.classList.add("active");
}

function closeEmailOverlay() {
    emailOverlay.classList.remove("active");
    selectedEmailId = null;
    emailHtmlFrame.srcdoc = "";
}

function restartPolling() {
    if (pollTimer) clearInterval(pollTimer);
    fetchEmails();
    pollTimer = setInterval(fetchEmails, POLL_INTERVAL);
}

function handleClaim() {
    hideError();
    const raw = customLocalInput.value.trim();
    const local = sanitizeLocalPart(raw);

    if (!local) {
        showError("Enter a valid address");
        return;
    }

    const validationError = validateLocalPart(local);
    if (validationError) {
        showError(validationError);
        return;
    }

    setAddress(local);
    showToast(`Now using ${local}@${PUBLIC_DOMAIN}`, "success");
}

copyBtn.addEventListener("click", async () => {
    if (!currentAddress) return;
    try {
        await navigator.clipboard.writeText(currentAddress);
        showToast("Address copied", "success");
    } catch {
        showToast("Failed to copy", "error");
    }
});

generateBtn.addEventListener("click", () => {
    hideError();
    const local = generateRandomLocal();
    setAddress(local);
    showToast(`Now using ${local}@${PUBLIC_DOMAIN}`, "success");
});

claimBtn.addEventListener("click", handleClaim);

customLocalInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleClaim();
});

customLocalInput.addEventListener("input", () => {
    hideError();
    const raw = customLocalInput.value;
    const sanitized = sanitizeLocalPart(raw);
    if (raw !== sanitized) {
        customLocalInput.value = sanitized;
    }
});

refreshBtn.addEventListener("click", () => {
    fetchEmails();
});

deleteAllBtn.addEventListener("click", () => {
    if (emails.length === 0) return;
    deleteAllEmails();
});

closeEmailBtn.addEventListener("click", closeEmailOverlay);

deleteEmailBtn.addEventListener("click", () => {
    if (selectedEmailId) deleteSingleEmail(selectedEmailId);
});

emailOverlay.addEventListener("click", (e) => {
    if (e.target === emailOverlay) closeEmailOverlay();
});

viewHtmlBtn.addEventListener("click", () => {
    viewHtmlBtn.classList.add("active");
    viewTextBtn.classList.remove("active");
    emailHtmlFrame.classList.remove("hidden");
    emailTextBody.classList.add("hidden");
});

viewTextBtn.addEventListener("click", () => {
    viewTextBtn.classList.add("active");
    viewHtmlBtn.classList.remove("active");
    emailTextBody.classList.remove("hidden");
    emailHtmlFrame.classList.add("hidden");
});

document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        if (emailOverlay.classList.contains("active")) closeEmailOverlay();
    }
});

document.addEventListener("DOMContentLoaded", () => {
    const local = generateRandomLocal();
    setAddress(local);
});
