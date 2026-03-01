import PostalMime from "postal-mime";

const MAX_ATTACHMENT_SIZE = 2 * 1024 * 1024;
const EMAIL_TTL = 86400;

const CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Owner-Passphrase",
    "Access-Control-Max-Age": "86400"
};

function uint8ToBase64(uint8Array) {
    let binary = "";
    const len = uint8Array.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(uint8Array[i]);
    }
    return btoa(binary);
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json", ...CORS_HEADERS }
    });
}

async function handleGetEmails(request, env) {
    const url = new URL(request.url);
    const address = url.searchParams.get("address");

    if (!address) {
        return json({ error: "Missing address parameter" }, 400);
    }

    const normalized = address.toLowerCase().trim();

    const prefix = `email:${normalized}:`;

    try {
        const list = await env.EMAILS.list({ prefix });
        const emails = list.keys.map(key => ({
            id: key.metadata?.id || key.name.split(":").pop(),
            from: key.metadata?.from || "Unknown",
            subject: key.metadata?.subject || "(no subject)",
            date: key.metadata?.date || "",
            preview: key.metadata?.preview || ""
        }));

        emails.sort((a, b) => new Date(b.date) - new Date(a.date));

        return json({ emails, address: normalized });
    } catch (err) {
        return json({ error: "Failed to fetch emails" }, 500);
    }
}

async function handleGetEmail(request, env, id) {
    const url = new URL(request.url);
    const address = url.searchParams.get("address");

    if (!address || !id) {
        return json({ error: "Missing address or id parameter" }, 400);
    }

    const normalized = address.toLowerCase().trim();

    const key = `email:${normalized}:${id}`;

    try {
        const value = await env.EMAILS.get(key, "json");
        if (!value) {
            return json({ error: "Email not found" }, 404);
        }
        return json(value);
    } catch (err) {
        return json({ error: "Failed to fetch email" }, 500);
    }
}

async function handleDelete(request, env) {
    let body;
    try {
        body = await request.json();
    } catch {
        return json({ error: "Invalid JSON body" }, 400);
    }

    const address = body.address;
    if (!address) {
        return json({ error: "Missing address" }, 400);
    }

    const normalized = address.toLowerCase().trim();

    try {
        if (body.id) {
            const key = `email:${normalized}:${body.id}`;
            await env.EMAILS.delete(key);
            return json({ deleted: 1 });
        }

        const prefix = `email:${normalized}:`;
        const list = await env.EMAILS.list({ prefix });
        const deletePromises = list.keys.map(key => env.EMAILS.delete(key.name));
        await Promise.all(deletePromises);

        return json({ deleted: list.keys.length });
    } catch (err) {
        return json({ error: "Failed to delete emails" }, 500);
    }
}

export default {
    async fetch(request, env, ctx) {
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: CORS_HEADERS });
        }

        const url = new URL(request.url);
        const path = url.pathname;

        if (path === "/api/emails" && request.method === "GET") {
            return handleGetEmails(request, env);
        }

        const emailMatch = path.match(/^\/api\/email\/([a-f0-9-]+)$/);
        if (emailMatch && request.method === "GET") {
            return handleGetEmail(request, env, emailMatch[1]);
        }

        if (path === "/api/delete" && request.method === "POST") {
            return handleDelete(request, env);
        }

        return json({ error: "Not found" }, 404);
    },

    async email(message, env, ctx) {
        const rawEmail = await new Response(message.raw).arrayBuffer();
        const parser = new PostalMime();
        const parsed = await parser.parse(rawEmail);

        const to = message.to.toLowerCase().trim();
        const from = message.from || "unknown";
        const subject = parsed.subject || "(no subject)";
        const date = parsed.date || new Date().toISOString();
        const text = parsed.text || "";
        const html = parsed.html || "";
        const id = crypto.randomUUID();

        const preview = text
            ? text.substring(0, 120).replace(/[\r\n]+/g, " ").trim()
            : html
                ? html.replace(/<[^>]*>/g, "").substring(0, 120).replace(/[\r\n]+/g, " ").trim()
                : "";

        const attachments = (parsed.attachments || []).map(att => {
            const content = att.content;
            const size = content ? content.byteLength : 0;
            const result = {
                filename: att.filename || "unnamed",
                mimeType: att.mimeType || "application/octet-stream",
                size
            };

            if (size <= MAX_ATTACHMENT_SIZE && content) {
                result.content = uint8ToBase64(new Uint8Array(content));
            }

            return result;
        });

        const emailData = {
            id,
            from,
            to,
            subject,
            date,
            text,
            html,
            preview,
            attachments
        };

        const key = `email:${to}:${id}`;
        const metadata = { id, from, subject, date, preview };

        await env.EMAILS.put(key, JSON.stringify(emailData), {
            expirationTtl: EMAIL_TTL,
            metadata
        });
    }
};
