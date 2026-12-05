// v1 — GPS interference as the aircraft report it.
// Every airliner broadcasts (ADS-B) how sure it is of its own GPS position (NIC). When GPS is jammed or spoofed
// in an area, the planes flying through it report low NIC: the same method public jamming maps use.
// Data: open ADS-B (adsb.fi, adsb.lol) through this server (/api/air/planes); military aircraft are not included. A trend, not a measurement.
(function () {
  "use strict";
  const API = "/api/air/planes?lat=31.75&lon=35.0&nm=150"; // this server: same origin, in the browser and in the app
  const BAD_NIC = 7; // below this the position is not trusted to 0.2 NM: the usual line for "GPS degraded"
  const PLACES = [["תל אביב", 32.0853, 34.7818], ["ירושלים", 31.7683, 35.2137], ["חיפה", 32.794, 34.9896], ["באר שבע", 31.252, 34.7915], ["אילת", 29.5577, 34.9519], ["טבריה", 32.7959, 35.53], ["קריית שמונה", 33.2073, 35.57], ["נהריה", 33.0058, 35.0941], ["אשקלון", 31.6688, 34.5743], ["דימונה", 31.07, 35.033], ["ביירות", 33.89, 35.5], ["עמאן", 31.95, 35.93], ["דמשק", 33.51, 36.29], ["קפריסין", 34.92, 33.6], ["סיני", 30.0, 33.8]];
  const box = { la0: 29.2, la1: 34.4, lo0: 32.6, lo1: 37.0 };
  let timer = 0, last = null, list = [], pick = "";
  const routes = {};
  const HE_CITY = { TLV: "תל אביב", ETM: "אילת", HFA: "חיפה", ATH: "אתונה", LCA: "לרנקה", PFO: "פאפוס", IST: "איסטנבול", SAW: "איסטנבול", AYT: "אנטליה", FCO: "רומא", MXP: "מילאנו", CDG: "פריז", LHR: "לונדון", LTN: "לונדון", FRA: "פרנקפורט", MUC: "מינכן", BER: "ברלין", VIE: "וינה", ZRH: "ציריך", AMS: "אמסטרדם", PRG: "פראג", BUD: "בודפשט", WAW: "ורשה", KRK: "קרקוב", OTP: "בוקרשט", SOF: "סופיה", BEG: "בלגרד", TBS: "טביליסי", BUS: "בטומי", GYD: "באקו", TAS: "טשקנט", DXB: "דובאי", AUH: "אבו דאבי", AMM: "עמאן", CAI: "קהיר", SSH: "שארם א־שייח׳", ADD: "אדיס אבבה", BKK: "בנגקוק", DEL: "דלהי", JFK: "ניו יורק", EWR: "ניו יורק", BCN: "ברצלונה", MAD: "מדריד", LIS: "ליסבון", RHO: "רודוס", HER: "כרתים", SKG: "סלוניקי", LJU: "ליובליאנה", ZAG: "זאגרב", RIX: "ריגה", MLA: "מלטה", BAH: "בחריין", DOH: "דוחה" };
  const HE_AL = { ELY: "אל על", ISR: "ישראייר", AIZ: "ארקיע", RJA: "רויאל ג׳ורדניאן", THY: "טורקיש", PGT: "פגסוס", AEE: "אגיאן", DLH: "לופטהנזה", AUA: "אוסטריאן", SWR: "סוויס", AFR: "אייר פראנס", BAW: "בריטיש", EZY: "איזיג׳ט", WZZ: "ויז", WMT: "ויז", WUK: "ויז", RYR: "ריינאייר", UAE: "אמירייטס", FDB: "פליידובאי", ETD: "איתיחאד", UAL: "יונייטד", DAL: "דלתא", AHY: "אזרבייג׳ן", MSR: "אג׳יפטאייר", ETH: "אתיופיאן", AIC: "אייר אינדיה", TVS: "סמארטווינגס", BBG: "בלוברד", LOT: "LOT", ITY: "ITA", CYP: "סייפרוס איירווייז" };
  const cityOf = (p) => (p && (HE_CITY[p.iata] || p.city)) || "";

  const el = (t, a, h) => { const e = document.createElement(t); if (a) Object.assign(e, a); if (h != null) e.innerHTML = h; return e; };
  const near = (la, lo) => PLACES.reduce((b, p) => { const d = (p[1] - la) ** 2 + ((p[2] - lo) * Math.cos(la * Math.PI / 180)) ** 2; return !b || d < b[1] ? [p[0], d] : b; }, null)[0];

  function mount() {
    const host = document.getElementById("interference"); if (!host || document.getElementById("ifAir")) return null;
    const s = el("div", { id: "ifAir", className: "if-air" });
    s.innerHTML = '<div class="if-subhead"><h4>✈️ מה המטוסים מדווחים</h4><small id="ifAirAt">טוען…</small></div>'
      + '<p class="if-air-sum" id="ifAirSum">בודקים את דיוק ה־GPS שמדווחים המטוסים באזור…</p>'
      + '<svg id="ifAirMap" viewBox="0 0 300 340" role="img" aria-label="מפת המטוסים: ירוק GPS תקין, אדום GPS פגוע. לחצו על מטוס לפרטים"></svg>'
      + '<div class="if-air-pick" id="ifAirPick" hidden></div><details class="if-more"><summary>כל המטוסים ברשימה</summary><div class="if-air-list" id="ifAirList"></div></details>'
      + '<p class="if-muted if-air-note">כל מטוס נוסעים משדר (ADS-B) עד כמה הוא בטוח במיקום שלו מה־GPS (NIC). כשיש שיבוש או הטעיה באזור, המטוסים שעוברים בו מדווחים על דיוק נמוך. ירוק: תקין, אדום: NIC מתחת ל־7. מקור: נתוני ADS-B פתוחים (adsb.fi, adsb.lol). מטוסים צבאיים לא נכללים. זו מגמה, לא מדידה.</p>';
    host.appendChild(s);
    s.addEventListener("click", (e) => { const t = e.target.closest("[data-k]"); if (t) choose(t.dataset.k); });
    s.addEventListener("keydown", (e) => { const t = e.target.closest("g[data-k]"); if (t && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); choose(t.dataset.k); } });
    const st = el("style"); st.textContent = ".if-air{margin-top:18px;padding-top:14px;border-top:1px solid rgba(127,127,127,.25)}.if-air-sum{font-size:15px;line-height:1.55;margin:6px 0 10px}.if-air svg{width:100%;max-width:420px;display:block;margin:0 auto;background:rgba(127,127,127,.08);border-radius:14px}.if-air-note{font-size:12px;line-height:1.5;margin-top:8px}.if-air .bad{color:#d4473b;font-weight:700}.if-air .good{color:#1f9d6b;font-weight:700}.if-air-p{cursor:pointer}.if-air-pick{margin:10px 0 0;padding:10px 12px;border-radius:12px;background:rgba(127,127,127,.12);display:flex;flex-direction:column;gap:4px;font-size:14px;line-height:1.5}.if-air-pick b{font-size:16px}.if-air-list{display:flex;flex-direction:column;gap:4px;margin-top:6px}.if-air-row{display:flex;gap:8px;align-items:center;text-align:right;background:rgba(127,127,127,.08);border:1px solid transparent;border-radius:10px;padding:7px 10px;color:inherit;font:inherit;font-size:14px;cursor:pointer}.if-air-row.on{border-color:#f0b429}.if-air-row .if-muted{margin-inline-start:auto;font-size:12px}";
    document.head.appendChild(st);
    return s;
  }
  const X = (lo) => ((lo - box.lo0) / (box.lo1 - box.lo0)) * 300, Y = (la) => ((box.la1 - la) / (box.la1 - box.la0)) * 340;

  function draw(ac) {
    const svg = document.getElementById("ifAirMap"); if (!svg) return;
    let h = "";
    for (let la = 30; la <= 34; la++) h += `<line x1="0" x2="300" y1="${Y(la).toFixed(1)}" y2="${Y(la).toFixed(1)}" stroke="currentColor" stroke-opacity=".08"/>`;
    for (let lo = 33; lo <= 36; lo++) h += `<line y1="0" y2="340" x1="${X(lo).toFixed(1)}" x2="${X(lo).toFixed(1)}" stroke="currentColor" stroke-opacity=".08"/>`;
    PLACES.forEach((p) => { h += `<circle cx="${X(p[2]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="1.8" fill="currentColor" fill-opacity=".45"/><text x="${X(p[2]).toFixed(1)}" y="${(Y(p[1]) - 4).toFixed(1)}" font-size="9" text-anchor="middle" fill="currentColor" fill-opacity=".6">${p[0]}</text>`; });
    ac.forEach((a) => {
      if (a.la < box.la0 || a.la > box.la1 || a.lo < box.lo0 || a.lo > box.lo1) return;
      const bad = a.nic < BAD_NIC, x = X(a.lo).toFixed(1), y = Y(a.la).toFixed(1), r = ((a.trk || 0) - 90) * Math.PI / 180;
      const on = pick && pick === (a.cs || a.r);
      h += `<g class="if-air-p" data-k="${a.cs || a.r || ""}" role="button" tabindex="0" aria-label="${a.cs || a.r || "מטוס"}"><circle cx="${x}" cy="${y}" r="13" fill="transparent"/>${on ? `<circle cx="${x}" cy="${y}" r="9" fill="none" stroke="#f0b429" stroke-width="2"/>` : ""}<title>${a.cs || a.r || ""} · NIC ${a.nic} · ${Math.round(a.ft * 0.3048)} מ׳</title><line x1="${x}" y1="${y}" x2="${(+x + 7 * Math.cos(r)).toFixed(1)}" y2="${(+y + 7 * Math.sin(r)).toFixed(1)}" stroke="${bad ? "#d4473b" : "#1f9d6b"}" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="${bad ? 4 : 3}" fill="${bad ? "#d4473b" : "#1f9d6b"}"/></g>`;
    });
    svg.innerHTML = h;
  }

  function slim(a) {
    const ground = a.alt_baro === "ground", ft = typeof a.alt_geom === "number" ? a.alt_geom : typeof a.alt_baro === "number" ? a.alt_baro : 0;
    return { cs: String(a.flight || "").trim(), r: a.r || "", la: a.lat, lo: a.lon, ft, g: ground ? 1 : 0, nic: typeof a.nic === "number" ? a.nic : null, trk: a.track };
  }
  function show(j) {
    const sum = document.getElementById("ifAirSum"), at = document.getElementById("ifAirAt"); if (!sum) return;
    const ac = (j.ac || []).map((a) => ("lat" in a ? slim(a) : a)).filter((a) => typeof a.la === "number" && !a.g && typeof a.nic === "number" && a.ft > 1000);
    at.textContent = "עודכן " + new Date(j.t || Date.now()).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });
    list = ac; draw(ac); listHtml(); if (pick) detail(pick);
    if (ac.length < 3) { sum.textContent = "מעט מדי מטוסים באוויר באזור כרגע כדי לדעת. ננסה שוב בעוד דקה."; return; }
    const bad = ac.filter((a) => a.nic < BAD_NIC), pct = Math.round((bad.length / ac.length) * 100);
    let where = "";
    if (bad.length) { const la = bad.reduce((s, a) => s + a.la, 0) / bad.length, lo = bad.reduce((s, a) => s + a.lo, 0) / bad.length; where = " רובם באזור " + near(la, lo) + "."; }
    sum.innerHTML = `מתוך <b>${ac.length}</b> מטוסים באוויר באזור, ` + (bad.length ? `<span class="bad">${bad.length} (${pct}%)</span> מדווחים על GPS פגוע.${where} ` : `<span class="good">כולם</span> מדווחים על GPS תקין. `)
      + (pct >= 40 ? "זה סימן לשיבוש נרחב באזור." : pct >= 10 ? "יש סימנים לשיבוש מקומי." : "אין סימן לשיבוש משמעותי לפי המטוסים.");
  }

  // the list under the map: degraded GPS first
  function listHtml() {
    const box = document.getElementById("ifAirList"); if (!box) return;
    const rows = list.slice().sort((x, y) => (y.nic < BAD_NIC) - (x.nic < BAD_NIC) || x.nic - y.nic || y.ft - x.ft);
    box.innerHTML = rows.map((a) => { const k = a.cs || a.r || "", bad = a.nic < BAD_NIC; return `<button type="button" class="if-air-row${pick === k ? " on" : ""}" data-k="${k}"><span class="${bad ? "bad" : "good"}">●</span><b dir="ltr">${k || "?"}</b><span>${HE_AL[k.slice(0, 3)] || ""}</span><span class="if-muted">${near(a.la, a.lo)} · ${Math.round(a.ft * 0.3048).toLocaleString("he-IL")} מ׳</span></button>`; }).join("");
  }
  function detail(k) {
    const box = document.getElementById("ifAirPick"), a = list.find((x) => (x.cs || x.r) === k); if (!box) return;
    if (!a) { box.hidden = true; return; }
    const rt = routes[a.cs], bad = a.nic < BAD_NIC, al = HE_AL[(a.cs || "").slice(0, 3)] || (rt && rt.airline) || "";
    const way = rt && !rt.none && rt.from && rt.to ? `מ${cityOf(rt.from)} ל${cityOf(rt.to)}` : rt && rt.none ? "המסלול לא ידוע" : a.cs ? "מחפשים מאיפה ולאן…" : "";
    box.hidden = false;
    box.innerHTML = `<b>✈️ ${al ? al + " " : ""}<span dir="ltr">${a.cs || a.r || ""}</span></b>${way ? `<span>${way}</span>` : ""}<span>מעל ${near(a.la, a.lo)} · ${Math.round(a.ft * 0.3048).toLocaleString("he-IL")} מ׳ (${a.ft.toLocaleString("he-IL")} רגל)${a.r ? ` · <span dir="ltr">${a.r}</span>` : ""}</span><span class="${bad ? "bad" : "good"}">NIC ${a.nic}: ${bad ? "ה־GPS של המטוס פגוע כאן" : "ה־GPS של המטוס תקין"}</span>`;
    if (a.cs && !rt) fetch("/api/air/route?cs=" + encodeURIComponent(a.cs)).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { routes[a.cs] = j; if (pick === k) detail(k); } }).catch(() => {});
  }
  function choose(k) { pick = pick === k ? "" : k; draw(list); listHtml(); const box = document.getElementById("ifAirPick"); if (pick) { detail(pick); box.scrollIntoView({ block: "nearest", behavior: "smooth" }); } else if (box) box.hidden = true; }
  function load() {
    if (document.hidden) return;
    fetch(API, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.ac) { last = j; show(j); } else fail(); }).catch(fail);
  }
  function fail() { const s = document.getElementById("ifAirSum"), at = document.getElementById("ifAirAt"); if (at && !last) at.textContent = "לא זמין"; if (s && !last) s.textContent = "נתוני המטוסים לא זמינים כרגע. ננסה שוב בעוד דקה."; }

  function start() { if (!mount()) return; load(); clearInterval(timer); timer = setInterval(load, 60000); document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  if (typeof window !== "undefined") window.HaniaAdsbJam = { show, draw, BAD_NIC };
})();
