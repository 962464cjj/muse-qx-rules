/**
 * AI 解锁查询（Quantumult X event-interaction 脚本）
 *
 * 长按节点触发，经该节点一次探测 6 家 AI：
 *   ChatGPT / Claude / Gemini / Grok / Copilot / Perplexity
 *
 * 判定方法（只请求各家官方域名，不收集账号信息、不外发数据）：
 *   ChatGPT    api.openai.com 地区接口（unsupported_country）+ iOS 端特征响应
 *              + chatgpt.com/cdn-cgi/trace 出口地区
 *   Claude     claude.ai/cdn-cgi/trace 出口地区，对照 Anthropic 不支持地区
 *   Gemini     gemini.google.com 页面区域码（alpha-3），对照不支持地区；
 *              该判定偶有抖动，非可用时自动复测一次，任一次可用即判可用
 *   Grok       grok.com 官网地区门特征 + 出口地区（xAI 无公开地区接口，弱判定）
 *   Copilot    copilot.microsoft.com 官网地区门特征 + 出口地区（弱判定）
 *   Perplexity perplexity.ai 官网地区门特征 + 出口地区（弱判定）
 *
 * 结果分四档，不把测不准的说成解锁：
 *   ✅ 解锁   🚫 地区不支持   ⚠️ 测不准（人机验证/需登录确认）   ⏱ 超时或连接失败
 *
 * 方法参考（只借鉴公开判定思路，代码为原创）：
 *   KOP-XIAO/QuantumultX 流媒体-解锁查询（无许可证，未复制代码）
 *   vaeann/sub-store-scripts、shenguanqing/unlock-checker（GPL-3.0，未复制代码）
 *   vladon/ipregion（MIT）
 *
 * [task_local]
 * event-interaction https://raw.githubusercontent.com/962464cjj/muse-qx-rules/main/ai-unlock-check.js, tag=AI解锁查询, img-url=sparkles.system, enabled=true
 */

var POLICY = (typeof $environment !== "undefined" && $environment.params) ? $environment.params : null;
var UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";
var TIMEOUT = 8000;

function req(url, extraOpts) {
  var opts = {};
  if (POLICY) opts.policy = POLICY;
  if (extraOpts) { for (var k in extraOpts) opts[k] = extraOpts[k]; }
  var started = Date.now();
  return $task.fetch({
    url: url,
    method: "GET",
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
    opts: opts,
    timeout: TIMEOUT
  }).then(function (r) {
    return {
      ok: true,
      status: r.statusCode || r.status || 0,
      body: r.body || "",
      headers: r.headers || {},
      ms: Date.now() - started
    };
  }, function (e) {
    return { ok: false, status: 0, body: "", headers: {}, ms: Date.now() - started, error: String(e && e.error ? e.error : e) };
  });
}

function flag(code2) {
  if (!code2 || code2.length !== 2) return "";
  return String.fromCodePoint(127397 + code2.charCodeAt(0), 127397 + code2.charCodeAt(1));
}
function regionLabel(code2) {
  return code2 ? " " + flag(code2) + code2 : "";
}
function traceLoc(body) {
  var m = /(?:^|\n)loc=([A-Z]{2})/.exec(body || "");
  return m ? m[1] : null;
}
function isChallenge(body) {
  return /just a moment|cf-chl|attention required|unusual traffic|\/sorry\//i.test(body || "");
}
function hasGate(body) {
  return /not available in your (country|region|area|market)|isn'?t available in your|unavailable in your (country|region)|service is not available in your|search region not supported/i.test(body || "");
}

/* ---------- ChatGPT ---------- */
function checkChatGPT() {
  return Promise.all([
    req("https://api.openai.com/compliance/cookie_requirements"),
    req("https://ios.chat.openai.com/"),
    req("https://chatgpt.com/cdn-cgi/trace")
  ]).then(function (rs) {
    var web = rs[0], ios = rs[1], loc = traceLoc(rs[2].body);
    var webState, iosState;
    if (!web.ok) webState = "fail";
    else if (/unsupported_country/i.test(web.body)) webState = "blocked";
    else if (web.status === 200 && /cookie_consent_required/.test(web.body)) webState = "ok";
    else if (isChallenge(web.body)) webState = "challenge";
    else webState = "unknown";

    if (!ios.ok) iosState = "fail";
    else if (/disallowed isp/i.test(ios.body)) iosState = "isp";
    else if (/have been blocked/i.test(ios.body)) iosState = "ipblocked";
    else if (/unsupported_country/i.test(ios.body)) iosState = "blocked";
    else if (/request is not allowed\. please try again later\./i.test(ios.body)) iosState = "ok";
    else if (isChallenge(ios.body)) iosState = "challenge";
    else iosState = "unknown";

    if (webState === "ok" && iosState === "ok") return "✅ 解锁（Web+iOS）" + regionLabel(loc);
    if (webState === "blocked" || iosState === "blocked") return "🚫 地区不支持" + regionLabel(loc);
    if (webState === "ok" && (iosState === "isp" || iosState === "ipblocked"))
      return "⚠️ Web 解锁 · iOS 端受限（ISP/IP 被拦）" + regionLabel(loc);
    if (webState === "ok") return "✅ 解锁（Web）· iOS 测不准" + regionLabel(loc);
    if (iosState === "ok") return "🟡 iOS 解锁 · Web 测不准" + regionLabel(loc);
    if (iosState === "isp" || iosState === "ipblocked")
      return "⚠️ iOS 端受限（ISP/IP 被拦）· Web 测不准" + regionLabel(loc);
    if (webState === "fail" && iosState === "fail" && !loc) return "⏱ 超时或连接失败";
    if (webState === "challenge" || iosState === "challenge") return "⚠️ 测不准（人机验证）" + regionLabel(loc);
    return "⚠️ 测不准（需登录确认）" + regionLabel(loc);
  });
}

/* ---------- Claude ---------- */
var CLAUDE_BLOCKED = ["AF", "BY", "CN", "CU", "HK", "IR", "KP", "MO", "RU", "SY"];
function checkClaude() {
  return req("https://claude.ai/cdn-cgi/trace").then(function (r) {
    var loc = traceLoc(r.body);
    if (!r.ok || !loc) return "⏱ 超时或连接失败";
    if (CLAUDE_BLOCKED.indexOf(loc) !== -1) return "🚫 地区不支持" + regionLabel(loc);
    return "✅ 解锁" + regionLabel(loc);
  });
}

/* ---------- Gemini ---------- */
var GEMINI_BLOCKED = ["CHN", "HKG", "MAC", "RUS", "BLR", "CUB", "IRN", "PRK", "SYR"];
var ALPHA3_TO_2 = {
  USA: "US", JPN: "JP", SGP: "SG", HKG: "HK", TWN: "TW", GBR: "GB", DEU: "DE",
  FRA: "FR", AUS: "AU", CAN: "CA", KOR: "KR", IND: "IN", BRA: "BR", NLD: "NL",
  CHE: "CH", SWE: "SE", ESP: "ES", ITA: "IT", POL: "PL", TUR: "TR", ARE: "AE",
  SAU: "SA", MEX: "MX", IDN: "ID", MYS: "MY", THA: "TH", VNM: "VN", PHL: "PH",
  NZL: "NZ", ZAF: "ZA", ARG: "AR", CHL: "CL", COL: "CO", PER: "PE", NOR: "NO",
  DNK: "DK", FIN: "FI", IRL: "IE", AUT: "AT", BEL: "BE", PRT: "PT", GRC: "GR",
  CZE: "CZ", ROU: "RO", HUN: "HU", UKR: "UA", ISR: "IL", EGY: "EG", NGA: "NG",
  KEN: "KE", PAK: "PK", BGD: "BD", LKA: "LK", CHN: "CN", RUS: "RU", BLR: "BY",
  CUB: "CU", IRN: "IR", PRK: "KP", SYR: "SY", MAC: "MO"
};
function geminiSample() {
  return req("https://gemini.google.com/").then(function (r) {
    if (!r.ok) return { state: "fail" };
    var marker = ',2,1,200,"';
    var idx = r.body.indexOf(marker);
    if (idx !== -1) {
      var code = r.body.substr(idx + marker.length, 3);
      if (/^[A-Z]{3}$/.test(code) && code !== "UNK") {
        return { state: GEMINI_BLOCKED.indexOf(code) !== -1 ? "blocked" : "ok", code: code };
      }
    }
    if (isChallenge(r.body)) return { state: "challenge" };
    if (hasGate(r.body)) return { state: "blocked" };
    return { state: "unknown" };
  });
}
function geminiLabel(code) {
  if (!code) return "";
  var a2 = ALPHA3_TO_2[code];
  return " " + (a2 ? flag(a2) : "") + code;
}
function checkGemini() {
  return geminiSample().then(function (first) {
    if (first.state === "ok") return "✅ 解锁" + geminiLabel(first.code);
    // 区域码判定偶有抖动（假阴性），非可用时复测一次
    return geminiSample().then(function (second) {
      if (second.state === "ok") return "✅ 解锁" + geminiLabel(second.code);
      if (first.state === "blocked" && second.state === "blocked")
        return "🚫 地区不支持" + geminiLabel(second.code || first.code);
      if (first.state === "fail" && second.state === "fail") return "⏱ 超时或连接失败";
      if (first.state === "challenge" || second.state === "challenge")
        return "⚠️ 测不准（人机验证）" + geminiLabel(second.code || first.code);
      if (first.state === "blocked" || second.state === "blocked")
        return "⚠️ 测不准（疑似地区不支持，复测不一致）" + geminiLabel(second.code || first.code);
      return "⚠️ 测不准（需登录确认）";
    });
  });
}

/* ---------- Grok / Copilot / Perplexity（无官方地区接口，弱判定） ---------- */
function checkSite(cfg) {
  return Promise.all([
    req(cfg.trace),
    req(cfg.home)
  ]).then(function (rs) {
    var loc = traceLoc(rs[0].body);
    var home = rs[1];
    var locBlocked = loc && cfg.blocked.indexOf(loc) !== -1;
    if (home.ok && hasGate(home.body)) return "🚫 地区不支持" + regionLabel(loc);
    if (locBlocked && !(home.ok && cfg.brand.test(home.body) && !isChallenge(home.body)))
      return "🚫 地区不支持" + regionLabel(loc);
    if (home.ok && isChallenge(home.body)) return "⚠️ 测不准（人机验证）" + regionLabel(loc);
    if (home.ok && home.status >= 200 && home.status < 400 && cfg.brand.test(home.body)) {
      if (locBlocked) return "⚠️ 测不准（官网可达，但出口地区不在支持名单）" + regionLabel(loc);
      return "✅ 解锁" + regionLabel(loc);
    }
    if (!home.ok && !loc) return "⏱ 超时或连接失败";
    if (!home.ok) return "⚠️ 测不准（官网连不上）" + regionLabel(loc);
    return "⚠️ 测不准（需登录确认）" + regionLabel(loc);
  });
}
function checkGrok() {
  return checkSite({
    trace: "https://grok.com/cdn-cgi/trace",
    home: "https://grok.com/",
    brand: /grok/i,
    blocked: ["CN", "RU", "CU", "IR", "KP", "SY"]
  });
}
function checkCopilot() {
  return checkSite({
    trace: "https://copilot.microsoft.com/cdn-cgi/trace",
    home: "https://copilot.microsoft.com/",
    brand: /copilot/i,
    blocked: ["CN", "RU", "CU", "IR", "KP", "SY"]
  });
}
function checkPerplexity() {
  return checkSite({
    trace: "https://www.perplexity.ai/cdn-cgi/trace",
    home: "https://www.perplexity.ai/",
    brand: /perplexity/i,
    blocked: ["CN", "RU", "CU", "IR", "KP", "SY"]
  });
}

/* ---------- 主流程 ---------- */
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
var finished = false;
var watchdog = null;
function finish(lines) {
  if (finished) return;
  finished = true;
  if (watchdog !== null && typeof clearTimeout === "function") clearTimeout(watchdog);
  var plain = lines.map(function (l) { return l.replace(/<[^>]+>/g, ""); }).join("\n");
  console.log("AI解锁查询结果（节点：" + (POLICY || "当前策略") + "）\n" + plain);
  if (!POLICY && typeof $notify === "function") {
    // 直接点运行（非长按节点）时没有结果弹窗，用通知把结果推出去
    $notify("🤖 AI 解锁查询", "当前策略出口", plain);
  }
  var content = "------------------------------</br>" + lines.join("</br></br>") +
    "</br>------------------------------</br>" +
    "<font color=#CD5C5C><b>节点</b> ➟ " + esc(POLICY || "当前策略") + "</font></br>" +
    "<font size=2 color=#888888>Grok/Copilot/Perplexity 无官方地区接口，按官网地区门+出口地区判定；登录后以账号实际为准</font>";
  content = '<p style="text-align: center; font-family: -apple-system; font-size: large; font-weight: thin">' + content + "</p>";
  $done({ title: "🤖 AI 解锁查询", htmlMessage: content });
}

console.log("AI解锁查询开始，节点：" + (POLICY || "当前策略（直接运行）") + "，约 5-15 秒出结果");
if (typeof setTimeout === "function") {
  watchdog = setTimeout(function () {
    finish(["⏱ 检测超时（25 秒未完成），换个节点或重试一次"]);
  }, 25000);
}
Promise.all([
  checkChatGPT(), checkClaude(), checkGemini(),
  checkGrok(), checkCopilot(), checkPerplexity()
]).then(function (r) {
  finish([
    "<b>ChatGPT:</b> " + r[0],
    "<b>Claude:</b> " + r[1],
    "<b>Gemini:</b> " + r[2],
    "<b>Grok:</b> " + r[3],
    "<b>Copilot:</b> " + r[4],
    "<b>Perplexity:</b> " + r[5]
  ]);
}, function (e) {
  finish(["🚥 检测异常：" + esc(e && e.message ? e.message : e)]);
});
