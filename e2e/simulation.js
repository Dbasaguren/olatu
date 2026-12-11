// Réponses simulées pour les tests dans le navigateur : prévisions Open-Meteo plausibles et base Supabase factice.
// Aucun test n'appelle les vrais services : les résultats sont stables et rien n'est écrit dans la vraie base.
import { test as base, expect } from "@playwright/test";

const HOUR = 3600e3, DAY = 24 * HOUR;
const valueFor = (k, i) => {
  const wave = Math.sin(i / 7);
  if (k.includes("direction")) return 290 + 10 * Math.sin(i / 11);
  if (k.includes("period")) return 12 + 2 * wave;
  if (k.includes("height")) return 1.6 + 0.4 * wave;
  if (k.includes("gust")) return 14 + 3 * wave;
  if (k.includes("speed")) return 9 + 3 * wave;
  if (k.includes("temperature")) return k.includes("sea") ? 14 : 16 + 3 * wave;
  if (k.includes("pressure")) return 1016;
  if (k.includes("code")) return 2;
  if (k.includes("precip")) return 0.2;
  if (k.includes("cover")) return 40;
  return 5;
};

// Fabrique une réponse au format Open-Meteo pour les variables demandées dans l'adresse
export function fakeOpenMeteo(url) {
  const q = new URL(url).searchParams;
  let start, days;
  if (q.get("start_date")) {
    start = Date.parse(q.get("start_date") + "T00:00:00Z");
    days = Math.round((Date.parse((q.get("end_date") || q.get("start_date")) + "T00:00:00Z") - start) / DAY) + 1;
  } else {
    const past = +(q.get("past_days") || 0), fut = +(q.get("forecast_days") || 7);
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    start = today.getTime() - past * DAY; days = past + fut;
  }
  const time = Array.from({ length: days * 24 }, (_, i) => new Date(start + i * HOUR).toISOString().slice(0, 16));
  const out = { hourly: { time } };
  for (const k of (q.get("hourly") || "").split(",").filter(Boolean)) out.hourly[k] = time.map((_, i) => valueFor(k, i));
  if (q.get("daily")) {
    const dates = Array.from({ length: days }, (_, i) => new Date(start + i * DAY).toISOString().slice(0, 10));
    out.daily = { time: dates };
    for (const k of q.get("daily").split(",")) out.daily[k] = dates.map(d => k.startsWith("sunrise") ? d + "T08:10" : k.startsWith("sunset") ? d + "T17:30" : valueFor(k, 0));
  }
  return JSON.stringify(out);
}

// Chaque test reçoit une page avec les services simulés, la liste des appels Supabase et des erreurs JavaScript.
// Un test échoue automatiquement si la page a produit une erreur JavaScript.
export const test = base.extend({
  rpc: async ({}, use) => { await use([]); },
  pageErrors: async ({}, use) => { await use([]); },
  // Simulation au niveau du navigateur entier : elle couvre aussi les requêtes du service worker
  context: async ({ context, rpc }, use) => {
    await context.route(/supabase\.co/, route => {
      const req = route.request(), u = req.url();
      if (u.includes("/rpc/")) {
        rpc.push({ fn: u.split("/rpc/")[1].split("?")[0], body: req.postDataJSON() });
        if (u.includes("/rpc/visit_start")) return route.fulfill({ status: 200, contentType: "application/json", body: '"00000000-0000-0000-0000-0000000000aa"' });
        return route.fulfill({ status: 204, body: "" });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
    });
    await context.route(/open-meteo\.com/, route => route.fulfill({ status: 200, contentType: "application/json", body: fakeOpenMeteo(route.request().url()) }));
    // Données de la carte : non simulées, la carte doit simplement l'indiquer sans planter
    await context.route(/raw\.githubusercontent\.com/, route => route.abort());
    await use(context);
  },
  page: async ({ page, pageErrors }, use) => {
    page.on("pageerror", e => pageErrors.push(e.message));
    await use(page);
    expect(pageErrors, "erreurs JavaScript dans la page").toEqual([]);
  },
});
export { expect };
