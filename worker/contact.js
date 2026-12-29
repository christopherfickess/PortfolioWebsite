// POST /api/contact: checks the contact form and emails it to the site owner
// through Cloudflare Email Service. The admin page keeps a copy to answer from, and
// someone who is signed in gets one in their account.
import { rememberMessage } from "./account/saved.js";
import { keepMessage } from "./admin/messages.js";

const MAX_BODY_BYTES = 30000;
const MAX_LENGTH = { "first-name": 100, "last-name": 100, email: 254, message: 5000 };
const THANKS = "Thanks, that's on its way. I'll get back to you soon.";
const EMAIL_PATTERN = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function reply(status, text) {
  return new Response(text, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "x-content-type-options": "nosniff", "cache-control": "no-store" },
  });
}

export async function handleContact(request, env) {
  if (request.method !== "POST") return reply(405, "Use POST.");
  // Browsers always send Origin on a POST, so this refuses forms on other sites.
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply(403, "Not allowed.");

  const visitorAddress = request.headers.get("cf-connecting-ip") || "unknown";
  const { success: withinLimit } = await env.CONTACT_RATE_LIMIT.limit({ key: visitorAddress });
  if (!withinLimit) return reply(429, "Too many messages. Try again in a minute.");

  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return reply(413, "That message is too long.");
  const form = new URLSearchParams(await request.text());
  const field = (name) => (form.get(name) || "").trim();

  // Hidden field that people never see. Bots fill it in, and get a
  // normal-looking answer so they don't try again.
  if (field("bot-field")) return reply(200, THANKS);

  for (const [name, maxLength] of Object.entries(MAX_LENGTH)) {
    if (field(name).length > maxLength) return reply(400, `The ${name} field is too long.`);
  }
  // Line breaks are removed because the name goes in the email's subject line.
  const fullName = `${field("first-name")} ${field("last-name")}`.replace(/\s+/g, " ").trim();
  const email = field("email");
  if (!field("first-name") || !field("last-name") || !EMAIL_PATTERN.test(email)) {
    return reply(400, "Enter your name and a valid email address.");
  }

  if (!env.CONTACT_TO) {
    console.error("Contact email not sent: the CONTACT_TO secret is not set.");
    return reply(503, "The contact form isn't set up yet.");
  }
  try {
    await env.CONTACT_EMAIL.send({
      from: { email: env.CONTACT_FROM, name: "Portfolio contact form" },
      to: env.CONTACT_TO,
      replyTo: { email, name: fullName },
      subject: `Portfolio message from ${fullName}`,
      text: `From: ${fullName} <${email}>\n\n${field("message") || "(no message)"}`,
    });
  } catch (error) {
    // Shown in the Worker's logs in the Cloudflare dashboard.
    console.error("Contact email failed:", error.code, error.message);
    return reply(502, "The message could not be sent.");
  }
  const receivedId = await keepMessage(request, env, { name: fullName, email, message: field("message") });
  const saved = await rememberMessage(request, env, field("message"), receivedId);
  return reply(200, saved ? `${THANKS} There's a copy in your account.` : THANKS);
}
