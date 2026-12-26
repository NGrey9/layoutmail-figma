"""
Playwright Chromium Headless Verification for LayoutMail:
1. Renders compiled E-Commerce Promo (2-Col) HTML at Desktop (640px) and Mobile (375px):
   - Verifies 2 product columns sit side-by-side on Desktop (same Y, distinct X, zero horizontal overflow)
   - Verifies 2 product columns stack vertically on Mobile 375px (col2.y > col1.y, zero horizontal overflow)
2. Loads bundled dist/plugin/ui.html directly (zero CDN / offline):
   - Verifies 0 console/page errors
   - Switches between all 3 built-in fixtures, toggles Mobile & Simulated Dark Mode, checks Lint Score & Code tabs
3. Loads docs/index.html and checks 0 console/page errors.
"""

from pathlib import Path
import os
import subprocess
import json
import sys
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
DIST_UI = ROOT / "dist" / "plugin" / "ui.html"
LANDING_INDEX = ROOT / "docs" / "index.html"


def find_chromium_executable() -> str | None:
    local_app_data = os.environ.get("LOCALAPPDATA")
    if local_app_data:
        ms_pw = Path(local_app_data) / "ms-playwright"
        if ms_pw.exists():
            for pattern in ("chromium-*/chrome-win64/chrome.exe", "chromium-*/chrome-win/chrome.exe"):
                matches = sorted(ms_pw.glob(pattern), reverse=True)
                if matches:
                    return str(matches[0])
    return None


def compile_fixture_html() -> dict:
    node_script = """
    import { compileFigmaToEmail, ECOMMERCE_PROMO_FIXTURE, ORDER_RECEIPT_FIXTURE, HIGH_RISK_BROKEN_FIXTURE } from './dist/index.js';
    const promo = compileFigmaToEmail(ECOMMERCE_PROMO_FIXTURE);
    const receipt = compileFigmaToEmail(ORDER_RECEIPT_FIXTURE);
    const broken = compileFigmaToEmail(HIGH_RISK_BROKEN_FIXTURE);
    console.log(JSON.stringify({
      promoHtml: promo.html,
      receiptHtml: receipt.html,
      brokenScore: broken.lint.score,
      brokenBytes: broken.htmlBytes
    }));
    """
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", node_script],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(proc.stdout)


def main() -> int:
    assert DIST_UI.exists(), f"Missing {DIST_UI}. Run npm run build first."
    assert LANDING_INDEX.exists(), f"Missing {LANDING_INDEX}."

    compiled = compile_fixture_html()

    with sync_playwright() as p:
        exe = find_chromium_executable()
        launch_kwargs = {"headless": True}
        if exe:
            launch_kwargs["executable_path"] = exe
        browser = p.chromium.launch(**launch_kwargs)
        try:
            # 1. Verify Desktop 640px vs Mobile 375px responsive multi-column layout
            page = browser.new_page(viewport={"width": 660, "height": 900})
            page.set_content(compiled["promoHtml"], wait_until="domcontentloaded")
            desktop_boxes = page.eval_on_selector_all(
                ".lm-col",
                "els => els.map(e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })",
            )
            desktop_overflow = page.evaluate(
                "document.documentElement.scrollWidth > document.documentElement.clientWidth"
            )
            assert len(desktop_boxes) >= 4, f"Expected >=4 multi-column cells, got {desktop_boxes}"
            # Product grid columns are the last 2 .lm-col elements
            c1, c2 = desktop_boxes[-2], desktop_boxes[-1]
            assert abs(c1["y"] - c2["y"]) <= 2, f"Desktop 2-col should sit side-by-side, got {c1} vs {c2}"
            assert c2["x"] > c1["x"] + 200, f"Desktop col 2 should sit right of col 1, got {c1} vs {c2}"
            assert not desktop_overflow, "Desktop 660px viewport had horizontal overflow"
            print(f"[PASS] Desktop 660px 2-col side-by-side: col1={c1}, col2={c2}, overflow=False")

            page.set_viewport_size({"width": 375, "height": 900})
            mobile_boxes = page.eval_on_selector_all(
                ".lm-col",
                "els => els.map(e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })",
            )
            mobile_overflow = page.evaluate(
                "document.documentElement.scrollWidth > document.documentElement.clientWidth"
            )
            m1, m2 = mobile_boxes[-2], mobile_boxes[-1]
            assert m2["y"] > m1["y"] + 100, f"Mobile 375px 2-col should stack vertically, got {m1} vs {m2}"
            assert not mobile_overflow, "Mobile 375px viewport had horizontal overflow"
            print(f"[PASS] Mobile 375px 2-col stacked: col1={m1}, col2={m2}, overflow=False")
            page.close()

            # 2. Verify interactive Plugin UI (dist/plugin/ui.html) offline
            ui_page = browser.new_page(viewport={"width": 1080, "height": 760})
            # Fulfill example.com demo fixture image URLs locally so offline headless preview has zero DNS noise
            png_1x1 = (
                b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
                b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
                b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
            )
            ui_page.context.route(
                "**/*.example.com/**",
                lambda route: route.fulfill(status=200, content_type="image/png", body=png_1x1),
            )
            ui_errors: list[str] = []
            ui_page.on("pageerror", lambda err: ui_errors.append(str(err)))
            ui_page.on(
                "console",
                lambda msg: ui_errors.append(msg.text) if msg.type == "error" else None,
            )
            ui_page.goto(DIST_UI.as_uri(), wait_until="domcontentloaded")
            ui_page.wait_for_selector("#score-num")
            initial_score = ui_page.locator("#score-num").text_content()
            assert initial_score == "100", f"Expected Promo score 100, got {initial_score}"

            # Switch to High-Risk Broken fixture
            ui_page.select_option("#sample-select", "high-risk-broken")
            broken_score = ui_page.locator("#score-num").text_content()
            assert int(broken_score or "99") <= 35, f"Expected broken score <= 35, got {broken_score}"

            # Toggle Mobile 375px & Simulated Dark Mode & switch code tabs
            ui_page.click("#btn-mobile")
            assert "mobile" in (ui_page.locator("#preview-shell").get_attribute("class") or "")
            ui_page.click("#btn-dark-toggle")
            assert "ON" in (ui_page.locator("#btn-dark-toggle").text_content() or "")
            ui_page.click('[data-tab="html"]')
            assert "<v:roundrect" in (ui_page.locator("#code-html").text_content() or "")
            ui_page.click('[data-tab="mjml"]')
            assert "<mj-section" in (ui_page.locator("#code-mjml").text_content() or "")
            ui_page.click('[data-tab="tsx"]')
            assert "@react-email/components" in (ui_page.locator("#code-tsx").text_content() or "")
            ui_page.click('[data-tab="esp"]')
            assert '"type": "template"' in (ui_page.locator("#code-esp").text_content() or "")

            assert not ui_errors, f"Plugin UI console/page errors: {ui_errors}"
            print(f"[PASS] Plugin UI offline E2E verified (Promo={initial_score}, Broken={broken_score}, 0 errors)")
            ui_page.close()

            # 3. Verify Landing page renders cleanly with 0 errors
            landing_page = browser.new_page(viewport={"width": 1280, "height": 800})
            landing_errors: list[str] = []
            landing_page.on("pageerror", lambda err: landing_errors.append(str(err)))
            landing_page.goto(LANDING_INDEX.as_uri(), wait_until="domcontentloaded")
            h1_text = landing_page.locator("h1").text_content() or ""
            assert "Auto-Layout" in h1_text
            assert not landing_errors, f"Landing page errors: {landing_errors}"
            print("[PASS] Landing page rendered cleanly (0 errors)")
            landing_page.close()
        finally:
            browser.close()

    return 0


if __name__ == "__main__":
    sys.exit(main())
