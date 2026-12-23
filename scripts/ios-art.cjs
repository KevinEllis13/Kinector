// Draws the iPhone app icon and launch image from public/icon.svg. Run again only if the logo changes:
//   node scripts/ios-art.cjs   (needs Playwright)
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const at = (...p) => path.join(__dirname, "..", ...p);
const assets = at("ios/App/App/Assets.xcassets");
const mark = fs.readFileSync(at("public/icon.svg"), "utf8").replace(/rx="116"/, 'rx="0"'); // Apple rounds the corners itself

(async () => {
  const browser = await chromium.launch();
  const draw = async (px, logo, files) => {
    const page = await browser.newPage({ viewport: { width: px, height: px } });
    await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:#2347c8"><div style="width:${logo}px;height:${logo}px">${mark}</div>`);
    const png = await page.screenshot({ omitBackground: false });
    files.forEach((f) => fs.writeFileSync(path.join(assets, f), png));
    await page.close();
  };
  await draw(1024, 1024, ["AppIcon.appiconset/AppIcon-512@2x.png"]);
  await draw(2732, 520, ["", "-1", "-2"].map((n) => `Splash.imageset/splash-2732x2732${n}.png`));
  await browser.close();
})();
