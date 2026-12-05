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
  let timer = 0, last = null;

  const el = (t, a, h) => { const e = document.createElement(t); if (a) Object.assign(e, a); if (h != null) e.innerHTML = h; return e; };
  const near = (la, lo) => PLACES.reduce((b, p) => { const d = (p[1] - la) ** 2 + ((p[2] - lo) * Math.cos(la * Math.PI / 180)) ** 2; return !b || d < b[1] ? [p[0], d] : b; }, null)[0];

  function mount() {
    const host = document.getElementById("interference"); if (!host || document.getElementById("ifAir")) return null;
    const s = el("div", { id: "ifAir", className: "if-air" });
    s.innerHTML = '<div class="if-subhead"><h4>✈️ מה המטוסים מדווחים</h4><small id="ifAirAt">טוען…</small></div>'
      + '<p class="if-air-sum" id="ifAirSum">בודקים את דיוק ה־GPS שמדווחים המטוסים באזור…</p>'
      + '<svg id="ifAirMap" viewBox="0 0 300 340" role="img" aria-label="מפת המטוסים: ירוק GPS תקין, אדום GPS פגוע"></svg>'
      + '<p class="if-muted if-air-note">כל מטוס נוסעים משדר (ADS-B) עד כמה הוא בטוח במיקום שלו מה־GPS (NIC). כשיש שיבוש או הטעיה באזור, המטוסים שעוברים בו מדווחים על דיוק נמוך. ירוק: תקין, אדום: NIC מתחת ל־7. מקור: נתוני ADS-B פתוחים (adsb.fi, adsb.lol). מטוסים צבאיים לא נכללים. זו מגמה, לא מדידה.</p>';
    host.appendChild(s);
    const st = el("style"); st.textContent = ".if-air{margin-top:18px;padding-top:14px;border-top:1px solid rgba(127,127,127,.25)}.if-air-sum{font-size:15px;line-height:1.55;margin:6px 0 10px}.if-air svg{width:100%;max-width:420px;display:block;margin:0 auto;background:rgba(127,127,127,.08);border-radius:14px}.if-air-note{font-size:12px;line-height:1.5;margin-top:8px}.if-air .bad{color:#d4473b;font-weight:700}.if-air .good{color:#1f9d6b;font-weight:700}";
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
      h += `<g><title>${a.cs || a.r || ""} · NIC ${a.nic} · ${Math.round(a.ft * 0.3048)} מ׳</title><line x1="${x}" y1="${y}" x2="${(+x + 7 * Math.cos(r)).toFixed(1)}" y2="${(+y + 7 * Math.sin(r)).toFixed(1)}" stroke="${bad ? "#d4473b" : "#1f9d6b"}" stroke-width="1.4"/><circle cx="${x}" cy="${y}" r="${bad ? 4 : 3}" fill="${bad ? "#d4473b" : "#1f9d6b"}"/></g>`;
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
    draw(ac);
    if (ac.length < 3) { sum.textContent = "מעט מדי מטוסים באוויר באזור כרגע כדי לדעת. ננסה שוב בעוד דקה."; return; }
    const bad = ac.filter((a) => a.nic < BAD_NIC), pct = Math.round((bad.length / ac.length) * 100);
    let where = "";
    if (bad.length) { const la = bad.reduce((s, a) => s + a.la, 0) / bad.length, lo = bad.reduce((s, a) => s + a.lo, 0) / bad.length; where = " רובם באזור " + near(la, lo) + "."; }
    sum.innerHTML = `מתוך <b>${ac.length}</b> מטוסים באוויר באזור, ` + (bad.length ? `<span class="bad">${bad.length} (${pct}%)</span> מדווחים על GPS פגוע.${where} ` : `<span class="good">כולם</span> מדווחים על GPS תקין. `)
      + (pct >= 40 ? "זה סימן לשיבוש נרחב באזור." : pct >= 10 ? "יש סימנים לשיבוש מקומי." : "אין סימן לשיבוש משמעותי לפי המטוסים.");
  }

  function load() {
    if (document.hidden) return;
    fetch(API, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.ac) { last = j; show(j); } else fail(); }).catch(fail);
  }
  function fail() { const s = document.getElementById("ifAirSum"), at = document.getElementById("ifAirAt"); if (at && !last) at.textContent = "לא זמין"; if (s && !last) s.textContent = "נתוני המטוסים לא זמינים כרגע. ננסה שוב בעוד דקה."; }

  function start() { if (!mount()) return; load(); clearInterval(timer); timer = setInterval(load, 60000); document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  if (typeof window !== "undefined") window.HaniaAdsbJam = { show, draw, BAD_NIC };
})();
