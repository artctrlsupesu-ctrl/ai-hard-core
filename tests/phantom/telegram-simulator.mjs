// Interactive local Telegram-like console for Phantom Lab.
// Uses only synthetic identities and the fake Telegram API. Never contacts Telegram.
import readline from "node:readline";
import worker from "../../index.js";
import {
  PHANTOM,
  createPhantomEnvironment,
  installPhantomTelegramApi
} from "./fixtures.mjs";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const telegram = installPhantomTelegramApi();
const env = createPhantomEnvironment();
let updateId = 900000000;

console.log("\nPHANTOM TELEGRAM — локальний симулятор");
console.log("Синтетичний власник:", PHANTOM.ownerTelegramId);
console.log("Команди: /start, /help, звичайний текст для Імператора, /exit");
console.log("Жодного реального Telegram-запиту не надсилається.\n");

try {
  for await (const line of rl) {
    const text = line.trim();
    if (!text) continue;
    if (/^\/(exit|quit)$/i.test(text)) break;

    const before = telegram.calls.length;
    const update = {
      update_id: updateId++,
      message: {
        message_id: updateId,
        from: { id: Number(PHANTOM.ownerTelegramId), first_name: "Phantom Owner" },
        chat: { id: Number(PHANTOM.ownerTelegramId), type: "private" },
        text
      }
    };
    const response = await worker.fetch(new Request("https://phantom.local/telegram/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Telegram-Bot-Api-Secret-Token": PHANTOM.webhookSecret
      },
      body: JSON.stringify(update)
    }), env);

    const body = await response.json();
    const replies = telegram.calls.slice(before)
      .filter(call => call.method === "sendMessage")
      .map(call => call.body?.text)
      .filter(Boolean);
    console.log("\n[HTTP " + response.status + "]", body.command || body.reason || (body.processed ? "processed" : "ignored"));
    if (replies.length) {
      for (const reply of replies) console.log("\nІМПЕРАТОР:\n" + reply);
    } else {
      console.log("\nІМПЕРАТОР: відповіді немає.");
    }
    console.log("\nТи > ");
  }
} finally {
  telegram.restore();
  rl.close();
  console.log("\nPhantom Telegram завершив роботу.");
}
