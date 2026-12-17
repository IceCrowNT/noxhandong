import { expect, test } from "@playwright/test";

// Use BASE_URL to repeat the same read-only checks after switching the domain.
const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:3000").origin;
const reportedTag = /PJB7D937|googletagmanager\.com|gtm\.js\?id=/i;

test("filtered announcements keep a details button for every result in either order", async ({ page }) => {
  await page.goto(origin + "/thong-bao");
  const first = page.locator("main li strong").first();
  if (!(await first.count())) {
    await expect(page.getByText("Chưa có thông báo công khai.")).toBeVisible();
    return;
  }

  const keyword = (await first.innerText()).slice(0, 150);
  for (const sort of ["asc", "desc"]) {
    const params = new URLSearchParams({ q: keyword, sort });
    await page.goto(`${origin}/thong-bao?${params}`);
    const count = parseInt(await page.locator("form strong").innerText(), 10);
    expect(count).toBeGreaterThan(0);
    await expect(page.getByRole("button", { name: /Xem chi tiết/ })).toHaveCount(Math.min(count, 10));
  }
});

test("unauthenticated admin redirects stay on the public origin", async ({ request }) => {
  for (const path of ["/admin", "/admin/transactions/review"]) {
    const response = await request.get(origin + path, { maxRedirects: 0 });
    expect(response.status()).toBe(307);
    const login = new URL(response.headers().location, origin);
    expect(login.origin).toBe(origin);
    expect(login.pathname).toBe("/admin/login");
    expect(login.searchParams.get("next")).toBe(path);
  }
});

for (const path of ["/", "/tra-cuu-phi", "/thong-bao", "/admin/login"]) {
  test(`production scripts and headers on ${path}`, async ({ page, request }) => {
    const url = origin + path;
    const outsideRequests: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (message.type() === "error" && /content security policy/i.test(message.text())) errors.push(message.text());
    });
    await page.route(/^https?:/, route => {
      const host = new URL(route.request().url()).origin;
      if (host === origin) return route.continue();
      outsideRequests.push(host);
      return route.abort();
    });
    const html = await request.get(url, { maxRedirects: 0 });
    expect(html.status()).toBe(200);
    expect(await html.text()).not.toMatch(reportedTag);
    const firstPolicy = html.headers()["content-security-policy"];
    expect(firstPolicy).toMatch(/script-src 'nonce-[^']+' 'strict-dynamic'/);
    const response = await page.goto(url, { waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);
    expect(page.url()).toBe(url);
    const policy = response!.headers()["content-security-policy"];
    expect(policy).not.toBe(firstPolicy);
    const nonce = /script-src 'nonce-([^']+)'/.exec(policy)?.[1];
    expect(nonce).toBeTruthy();
    const scripts = await page.$$eval("script", nodes =>
      nodes.map(script => ({ src: script.src, nonce: script.nonce, type: script.type }))
    );
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      if (script.src) expect(new URL(script.src).origin).toBe(origin);
      else if (!script.type || script.type === "module" || script.type.includes("javascript")) expect(script.nonce).toBe(nonce);
    }
    expect(outsideRequests).toEqual([]);
    expect(errors).toEqual([]);
  });
}
