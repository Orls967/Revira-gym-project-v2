/* global __dirname:readonly */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

// Reserved fictional NANP number. The tests replace the OS handler and never resolve the URL.
const fictionalNumber = "12025550101";
const configuredNumber = "+1 (202) 555-0101";

function compile(relative) {
  return ts.transpileModule(
    fs.readFileSync(path.join(__dirname, "..", "src", relative), "utf8"),
    { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }
  ).outputText;
}

const whatsappModule = compile("lib/whatsapp.ts");
const buttonModule = compile("components/ChatAdminButton.tsx");

function load(source, env, imports = {}) {
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    process: { env },
    require(name) {
      assert.ok(Object.hasOwn(imports, name), "unexpected dependency " + name);
      return imports[name];
    },
  });
  return exports;
}

function fixture(number = configuredNumber, opts = {}) {
  const urls = [];
  const alerts = [];
  let queries = 0;
  const env = { EXPO_PUBLIC_ADMIN_WA_NUMBER: number };
  const lib = load(whatsappModule, env);
  const render = (type, props) => ({ type, props });
  const { ChatAdminButton } = load(buttonModule, env, {
    react: {},
    "react/jsx-runtime": { jsx: render, jsxs: render },
    "react-native": { Alert: { alert: (...args) => alerts.push(args) }, Text: "Text", TouchableOpacity: "button" },
    "@expo/vector-icons": { Ionicons: "icon" },
    "expo-linking": {
      async canOpenURL() {
        queries++;
        return false;
      },
      openURL(url) {
        urls.push(url);
        return opts.open?.(url) ?? Promise.resolve(true);
      },
    },
    "../lib/whatsapp": lib,
  });
  return { urls, alerts, lib, ChatAdminButton, queryCount: () => queries };
}

function parse(raw) {
  assert.ok(raw);
  const url = new URL(raw);
  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/" + fictionalNumber);
  assert.equal([...url.searchParams.keys()].join(","), "text");
  return url.searchParams.get("text");
}

test("valid international formatting produces one HTTPS wa.me destination", () => {
  const { lib } = fixture();
  assert.equal(parse(lib.buildWaLink("home")), "Halo Admin Revira Gym, saya ingin bertanya mengenai informasi gym.");
});

test("encoding preserves punctuation and non-ASCII data as message text only", () => {
  const { lib } = fixture();
  const url = lib.buildWaLink("schedule", { className: "Yoga & Café + #1?", date: "1 Desember", sessionTime: "15:00 WITA" });
  assert.match(url, /%26.*%2B.*%23.*%3F/);
  assert.equal(parse(url), "Halo Admin Revira Gym, saya ingin bertanya mengenai kelas Yoga & Café + #1? pada 1 Desember pukul 15:00 WITA.");
});

test("missing and invalid configuration hide the CTA", () => {
  const unconfigured = load(whatsappModule, {});
  assert.equal(unconfigured.buildWaLink("home"), null);
  for (const bad of ["", "   ", "628xxxxxxxxxx", "08123456789", "+1", "1234567890123456", "62/123456789", "https://wa.me/12025550101"]) {
    const { lib, ChatAdminButton } = fixture(bad);
    assert.equal(lib.buildWaLink("home"), null);
    assert.equal(ChatAdminButton({ context: "home" }), null);
  }
});

test("the actual CTA opens HTTPS even when canOpenURL would return false", async () => {
  const f = fixture();
  const button = f.ChatAdminButton({ context: "home" });
  assert.equal(button.props.accessibilityRole, "button");
  await button.props.onPress();
  assert.equal(f.queryCount(), 0);
  assert.equal(f.urls.length, 1);
  parse(f.urls[0]);
  assert.equal(f.alerts.length, 0);
});

test("openURL rejection and synchronous handler failure are handled without a crash", async () => {
  for (const open of [
    () => Promise.reject(new Error("no handler")),
    () => { throw new Error("native handler unavailable"); },
  ]) {
    const f = fixture(configuredNumber, { open });
    await assert.doesNotReject(f.ChatAdminButton({ context: "home" }).props.onPress());
    assert.equal(f.alerts.length, 1);
    assert.match(f.alerts[0][1], /WhatsApp atau browser/);
    assert.equal(f.urls.length, 1);
  }
});

test("all four CTA contexts open the public context message without private fields", async () => {
  const cases = [
    ["home", {}, "informasi gym"],
    ["schedule", { className: "Yoga", date: "30 Nov", sessionTime: "15:00 WITA" }, "kelas Yoga pada 30 Nov pukul 15:00 WITA"],
    ["session", { className: "Pilates", date: "1 Desember", sessionTime: "08:00 WITA" }, "kelas Pilates pada 1 Desember pukul 08:00 WITA"],
    ["membership", { packageName: "Bulanan" }, "Bulanan dan ingin melakukan pendaftaran atau perpanjangan membership"],
  ];
  for (const [context, data, expected] of cases) {
    const f = fixture();
    const button = f.ChatAdminButton({
      context,
      data: { ...data, token: "private-token", password: "private-password", receipt: "private-receipt", profile: "private-profile" },
    });
    await button.props.onPress();
    const text = parse(f.urls[0]);
    assert.ok(text.includes(expected));
    assert.doesNotMatch(text, /private-/);
  }
});

test("optional context and membership CTA disabled state stay usable", () => {
  const f = fixture();
  assert.match(parse(f.lib.buildWaLink("session", { className: " " })), /kelas ini\./);
  assert.match(parse(f.lib.buildWaLink("membership", { packageName: "" })), /paket membership/);
  const button = f.ChatAdminButton({ context: "membership", disabled: true, className: "mt-4" });
  assert.equal(button.props.disabled, true);
  assert.equal(button.props.accessibilityState.disabled, true);
  assert.match(button.props.className, /mt-4/);
});

test("a browser-only handler receives the same HTTPS deep link", async () => {
  const browserIntents = [];
  const f = fixture(configuredNumber, { open: async (url) => { browserIntents.push(url); return true; } });
  await f.ChatAdminButton({ context: "schedule", data: { className: "Yoga" } }).props.onPress();
  assert.equal(browserIntents.length, 1);
  assert.match(parse(browserIntents[0]), /kelas Yoga/);
  assert.equal(f.alerts.length, 0);
});
