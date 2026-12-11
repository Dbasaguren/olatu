// Tests de bout en bout : l'appli construite (dist/) est ouverte dans un vrai navigateur.
// Lancer : npm run test:e2e
import { test, expect } from "./simulation.js";
import { SPOTS } from "../src/lib/spots.js";

test.describe("accueil", () => {
  test("s'ouvre directement sur les prévisions, sans écran de connexion", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#gate")).toHaveCount(0);
    await expect(page.locator("#spotName")).not.toHaveText("–");
    await expect(page.locator("#out table").first()).toBeVisible();
    await expect(page.locator("#out tr").nth(10)).toBeAttached();
    await expect(page.locator("#out")).not.toContainText("Impossible");
  });

  test("compte la visite, sans compte, avec un identifiant d'appareil", async ({ page, rpc }) => {
    await page.goto("/");
    await expect.poll(() => rpc.filter(r => r.fn === "visit_start").length).toBe(1);
    const start = rpc.find(r => r.fn === "visit_start");
    expect(start.body.p_visitor).toMatch(/^[0-9a-z-]{10,}$/);
    // le même navigateur garde le même identifiant
    await page.reload();
    await expect.poll(() => rpc.filter(r => r.fn === "visit_start").length).toBe(2);
    expect(rpc.filter(r => r.fn === "visit_start")[1].body.p_visitor).toBe(start.body.p_visitor);
  });

  test("onglets 10 derniers jours, Météo et Carte", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#out table").first()).toBeVisible();
    await page.click('[data-view="hist"]');
    await expect(page.locator("#out table").first()).toBeVisible();
    await page.click('[data-view="meteo"]');
    await expect(page.locator("#wxGrid > *")).toHaveCount(7);
    await page.click('[data-view="map"]');
    await expect(page.locator("#mapView")).toBeVisible();
    await page.click('[data-view="fc"]');
    await expect(page.locator("#out table").first()).toBeVisible();
  });

  test("Personnaliser : le formulaire de compte est proposé, pas imposé", async ({ page }) => {
    await page.goto("/");
    await page.click("#custom");
    await expect(page.locator("#prefs")).toHaveAttribute("open", "");
    await expect(page.locator("#accForm")).toBeVisible();
    await expect(page.locator("#accIn")).toBeHidden();
  });

  test("noter deux sessions sans compte, puis proposition de créer un compte", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#out table").first()).toBeVisible();
    const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    for (const n of [1, 2]) {
      await page.click("#logBtn");
      await expect(page.locator("#sessDlg")).toHaveAttribute("open", "");
      await page.fill("#sfDate", yesterday);
      await page.locator('#sfRate [data-r="7"]').click();
      await page.click("#sfSave");
      await expect(page.locator("#sfMsg")).toContainText("Session enregistrée");
      if (n === 1) { await expect(page.locator("#sfAccount")).toHaveCount(0); await page.keyboard.press("Escape"); }
    }
    await expect(page.locator("#sfAccount")).toBeVisible();
    await page.click("#sfAccount");
    await expect(page.locator("#prefs")).toHaveAttribute("open", "");
    await expect(page.locator("#accEmail")).toBeFocused();
  });
});

test.describe("pages de spot", () => {
  for (const spot of SPOTS) {
    test(`${spot.id} s'ouvre sur ${spot.name} (${spot.town})`, async ({ page }) => {
      await page.goto(`/spots/${spot.id}/`);
      await expect(page).toHaveTitle(new RegExp(spot.name.replace(/[()]/g, "\\$&")));
      await expect(page.locator("#spots [aria-pressed=\"true\"]")).toHaveAttribute("data-id", spot.id);
      await expect(page.locator("#spotName")).toContainText(spot.name);
      await expect(page.locator(".spot-about h2")).toContainText(spot.name);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://olatuak.eu/spots/${spot.id}/`);
    });
  }

  test("changer de spot met à jour l'adresse et le titre", async ({ page }) => {
    await page.goto("/spots/avalanche/");
    const other = page.locator('#spots button[data-id]:not([data-id="avalanche"])').first();
    const id = await other.getAttribute("data-id");
    await other.click();
    await expect(page).toHaveURL(new RegExp(`/spots/${id}/$`));
    await expect(page).toHaveTitle(new RegExp(SPOTS.find(s => s.id === id).name));
  });
});

test.describe("fichiers du site", () => {
  test("plan du site, robots.txt, vérification Google, manifeste", async ({ request }) => {
    const sitemap = await (await request.get("/sitemap.xml")).text();
    for (const s of SPOTS) expect(sitemap).toContain(`https://olatuak.eu/spots/${s.id}/`);
    expect(await (await request.get("/robots.txt")).text()).toContain("Sitemap: https://olatuak.eu/sitemap.xml");
    expect(await (await request.get("/google31e0cb5fd94242f7.html")).text()).toBe("google-site-verification: google31e0cb5fd94242f7.html");
    expect((await request.get("/manifest.webmanifest")).ok()).toBe(true);
    expect((await request.get("/confidentialite.html")).ok()).toBe(true);
  });
});

test("hors ligne : une page de spot jamais ouverte affiche quand même l'appli", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.goto("/spots/hendaye/");
  await expect(page.locator("#spotName")).not.toHaveText("–");
  await context.setOffline(false);
});
