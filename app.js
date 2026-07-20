/* ============================================================
   Watched — app.js
   Data: data.json  → records: [dateISO, title, season, episode, isMovie]
   ============================================================ */

(() => {
  "use strict";

  /* ---------- state ---------- */
  let RECORDS = [];          // raw plays, newest first
  let TITLES = [];           // aggregated per-title
  let titleIndex = new Map();

  const $ = (s) => document.querySelector(s);
  const fmt = new Intl.NumberFormat("en-US");
  const fmtDate = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };
  const fmtDateShort = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" });
  };

  /* ---------- theme ---------- */
  const themeInit = () => {
    const saved = localStorage.getItem("theme");
    const dark = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("#themeToggle").addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("theme", next);
      buildCharts(); // re-skin charts
    });
  };

  /* ---------- gradients for monogram posters ---------- */
  const GRADS = [
    ["#FF512F", "#DD2476"], ["#4776E6", "#8E54E9"], ["#00B09B", "#96C93D"],
    ["#F857A6", "#FF5858"], ["#5B86E5", "#36D1DC"], ["#F2994A", "#F2C94C"],
    ["#753A88", "#CC2B5E"], ["#134E5E", "#71B280"], ["#2193B0", "#6DD5ED"],
    ["#C33764", "#1D2671"], ["#FF416C", "#FF4B2B"], ["#1A2980", "#26D0CE"],
  ];
  const gradFor = (t) => {
    let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) >>> 0;
    const [a, b] = GRADS[h % GRADS.length];
    return `linear-gradient(135deg, ${a}, ${b})`;
  };
  const monogram = (t) => {
    const words = t.replace(/[^\w\s]/g, "").split(/\s+/).filter(Boolean);
    return ((words[0]?.[0] || "?") + (words[1]?.[0] || "")).toUpperCase();
  };

  /* ---------- poster art (iTunes Search, lazy + cached) ---------- */
  const posterCache = {};
  try { Object.assign(posterCache, JSON.parse(localStorage.getItem("posters") || "{}")); } catch {}
  let cacheDirty = false;
  setInterval(() => {
    if (cacheDirty) { try { localStorage.setItem("posters", JSON.stringify(posterCache)); } catch {} cacheDirty = false; }
  }, 2000);

  const posterQueue = [];
  let inFlight = 0;
  const MAX_FLIGHT = 3;

  function requestPoster(title, isMovie, cb) {
    const key = title.toLowerCase();
    if (posterCache[key] !== undefined) { cb(posterCache[key] || null); return; }
    posterQueue.push({ title, isMovie, cb, key });
    pumpQueue();
  }

  function pumpQueue() {
    while (inFlight < MAX_FLIGHT && posterQueue.length) {
      const job = posterQueue.shift();
      if (posterCache[job.key] !== undefined) { job.cb(posterCache[job.key] || null); continue; }
      inFlight++;
      const clean = job.title.replace(/\.\.\.$/, "").replace(/[“”"]/g, "").trim();
      const entity = job.isMovie ? "movie" : "tvShow";
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=${entity}&limit=1`;
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          let art = null;
          const hit = j?.results?.[0];
          if (hit?.artworkUrl100) art = hit.artworkUrl100.replace("100x100bb", "400x600bb");
          posterCache[job.key] = art || "";
          cacheDirty = true;
          job.cb(art);
        })
        .catch(() => { job.cb(null); })
        .finally(() => { inFlight--; setTimeout(pumpQueue, 220); });
    }
  }

  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      const el = en.target;
      io.unobserve(el);
      const t = el.dataset.title;
      const isMovie = el.dataset.movie === "1";
      requestPoster(t, isMovie, (art) => {
        if (!art) return;
        const img = document.createElement("img");
        img.alt = t;
        img.loading = "lazy";
        img.onload = () => img.classList.add("loaded");
        img.src = art;
        el.prepend(img);
      });
    }
  }, { rootMargin: "300px" });

  /* ---------- aggregate ---------- */
  function aggregate() {
    titleIndex.clear();
    for (const [date, title, season, ep, isMovie] of RECORDS) {
      let t = titleIndex.get(title);
      if (!t) {
        t = { title, isMovie: !!isMovie, count: 0, seasons: new Set(), first: date, last: date, plays: [] };
        titleIndex.set(title, t);
      }
      t.count++;
      if (season) t.seasons.add(season);
      if (date < t.first) t.first = date;
      if (date > t.last) t.last = date;
      t.plays.push({ date, season, ep });
    }
    TITLES = [...titleIndex.values()];
  }

  /* ---------- stats ---------- */
  function computeStats() {
    const total = RECORDS.length;
    const movies = RECORDS.filter((r) => r[4]).length;
    const episodes = total - movies;
    const shows = TITLES.filter((t) => !t.isMovie).length;
    const movieTitles = TITLES.filter((t) => t.isMovie).length;
    const firstDate = RECORDS[RECORDS.length - 1][0];
    const lastDate = RECORDS[0][0];

    // plays per day
    const byDay = new Map();
    for (const r of RECORDS) byDay.set(r[0], (byDay.get(r[0]) || 0) + 1);

    // busiest day
    let busyDay = null, busyN = 0;
    for (const [d, n] of byDay) if (n > busyN) { busyN = n; busyDay = d; }

    // longest daily streak
    const days = [...byDay.keys()].sort();
    let streak = 1, best = 1, bestEnd = days[0];
    for (let i = 1; i < days.length; i++) {
      const prev = new Date(days[i - 1]), cur = new Date(days[i]);
      if ((cur - prev) / 864e5 === 1) { streak++; if (streak > best) { best = streak; bestEnd = days[i]; } }
      else streak = 1;
    }

    // most binged show in one day
    const dayShow = new Map();
    for (const [d, title, , , isMovie] of RECORDS) {
      if (isMovie) continue;
      const k = d + "|" + title;
      dayShow.set(k, (dayShow.get(k) || 0) + 1);
    }
    let bingeK = null, bingeN = 0;
    for (const [k, n] of dayShow) if (n > bingeN) { bingeN = n; bingeK = k; }

    const spanDays = Math.round((new Date(lastDate) - new Date(firstDate)) / 864e5) + 1;
    const activeDays = byDay.size;

    return { total, movies, episodes, shows, movieTitles, firstDate, lastDate, busyDay, busyN, best, bestEnd, bingeK, bingeN, spanDays, activeDays };
  }

  function renderStats(S) {
    $("#heroRange").textContent = `${fmtDate(S.firstDate)} — ${fmtDate(S.lastDate)}`;
    $("#heroSub").textContent = `${fmt.format(S.total)} plays across ${fmt.format(S.shows + S.movieTitles)} titles, tracked over ${Math.round(S.spanDays / 365.25 * 10) / 10} years.`;
    const cards = [
      { num: fmt.format(S.total), lbl: "Total plays", sub: `${fmt.format(S.activeDays)} active days`, accent: true },
      { num: fmt.format(S.episodes), lbl: "TV episodes", sub: `${fmt.format(S.shows)} different shows` },
      { num: fmt.format(S.movies), lbl: "Movies & singles", sub: `${fmt.format(S.movieTitles)} unique titles` },
      { num: S.best + " days", lbl: "Longest streak", sub: `ended ${fmtDateShort(S.bestEnd)}` },
      { num: S.busyN, lbl: "Biggest day", sub: fmtDateShort(S.busyDay) },
      { num: S.bingeN + " eps", lbl: "Top single-day binge", sub: S.bingeK.split("|")[1] },
    ];
    $("#statGrid").innerHTML = cards.map((c, i) =>
      `<div class="card float stat-card${c.accent ? " accent" : ""}" style="animation-delay:${i * 60}ms">
        <div class="num">${c.num}</div><div class="lbl">${c.lbl}</div><div class="sub">${esc(c.sub)}</div>
      </div>`).join("");

    // binge records card
    const topShows = TITLES.filter((t) => !t.isMovie).sort((a, b) => b.count - a.count).slice(0, 5);
    $("#recordList").innerHTML = topShows.map((t, i) =>
      `<li><span class="r-lbl">#${i + 1} ${esc(t.title)}</span><span class="r-val">${fmt.format(t.count)} eps · ${t.seasons.size || 1} season${(t.seasons.size || 1) > 1 ? "s" : ""}</span></li>`
    ).join("");
  }

  /* ---------- charts ---------- */
  let charts = [];
  function chartColors() {
    const dark = document.documentElement.dataset.theme === "dark";
    return {
      grid: dark ? "rgba(255,255,255,.07)" : "rgba(0,0,0,.06)",
      tick: dark ? "#a1a1a6" : "#6e6e73",
      red: "#e50914",
      blue: "#0071e3",
      redSoft: dark ? "rgba(229,9,20,.25)" : "rgba(229,9,20,.12)",
    };
  }

  function buildCharts() {
    if (typeof Chart === "undefined") { setTimeout(buildCharts, 150); return; }
    charts.forEach((c) => c.destroy());
    charts = [];
    const C = chartColors();
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = C.tick;

    // monthly activity
    const byMonth = new Map();
    for (const r of RECORDS) {
      const k = r[0].slice(0, 7);
      byMonth.set(k, (byMonth.get(k) || 0) + 1);
    }
    const months = [...byMonth.keys()].sort();
    // fill gaps
    const filled = [];
    let cur = months[0];
    const last = months[months.length - 1];
    while (cur <= last) {
      filled.push(cur);
      let [y, m] = cur.split("-").map(Number);
      m++; if (m > 12) { m = 1; y++; }
      cur = `${y}-${String(m).padStart(2, "0")}`;
    }
    charts.push(new Chart($("#chartActivity"), {
      type: "line",
      data: {
        labels: filled.map((m) => {
          const [y, mo] = m.split("-");
          return new Date(y, mo - 1).toLocaleDateString("en-US", { month: "short", year: "2-digit" });
        }),
        datasets: [{
          data: filled.map((m) => byMonth.get(m) || 0),
          borderColor: C.red, borderWidth: 2.5,
          fill: true, backgroundColor: C.redSoft,
          pointRadius: 0, pointHitRadius: 12, tension: 0.35,
        }],
      },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 10, maxRotation: 0 } },
          y: { grid: { color: C.grid }, border: { display: false }, ticks: { maxTicksLimit: 5 } },
        },
      },
    }));

    // type donut
    const movies = RECORDS.filter((r) => r[4]).length;
    charts.push(new Chart($("#chartType"), {
      type: "doughnut",
      data: {
        labels: ["TV episodes", "Movies"],
        datasets: [{ data: [RECORDS.length - movies, movies], backgroundColor: [C.blue, C.red], borderWidth: 0, spacing: 3, borderRadius: 6 }],
      },
      options: {
        maintainAspectRatio: false, cutout: "72%",
        plugins: { legend: { position: "bottom", labels: { usePointStyle: true, pointStyleWidth: 8, boxHeight: 8 } } },
      },
    }));

    // by year
    const byYear = new Map();
    for (const r of RECORDS) { const y = r[0].slice(0, 4); byYear.set(y, (byYear.get(y) || 0) + 1); }
    const years = [...byYear.keys()].sort();
    charts.push(new Chart($("#chartYear"), {
      type: "bar",
      data: { labels: years, datasets: [{ data: years.map((y) => byYear.get(y)), backgroundColor: C.red, borderRadius: 8, maxBarThickness: 34 }] },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { grid: { display: false } }, y: { grid: { color: C.grid }, border: { display: false }, ticks: { maxTicksLimit: 5 } } },
      },
    }));

    // top shows
    const top = TITLES.filter((t) => !t.isMovie && t.title !== "(Title unavailable)").sort((a, b) => b.count - a.count).slice(0, 10);
    charts.push(new Chart($("#chartTop"), {
      type: "bar",
      data: {
        labels: top.map((t) => t.title.length > 26 ? t.title.slice(0, 25) + "…" : t.title),
        datasets: [{ data: top.map((t) => t.count), backgroundColor: C.blue, borderRadius: 7, maxBarThickness: 20 }],
      },
      options: {
        indexAxis: "y", maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { grid: { color: C.grid }, border: { display: false } }, y: { grid: { display: false } } },
      },
    }));

    // day of week
    const dows = [0, 0, 0, 0, 0, 0, 0];
    for (const r of RECORDS) {
      const [y, m, d] = r[0].split("-").map(Number);
      dows[new Date(y, m - 1, d).getDay()]++;
    }
    const dowLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    charts.push(new Chart($("#chartDow"), {
      type: "bar",
      data: { labels: dowLabels, datasets: [{ data: dows, backgroundColor: dowLabels.map((_, i) => (dows[i] === Math.max(...dows) ? C.red : C.blue)), borderRadius: 8, maxBarThickness: 30 }] },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: { x: { grid: { display: false } }, y: { grid: { color: C.grid }, border: { display: false }, ticks: { maxTicksLimit: 5 } } },
      },
    }));
  }

  /* ---------- library ---------- */
  const LIB_PAGE = 60;
  let libShown = LIB_PAGE;
  let libFilter = "all";
  let libSort = "count";
  let libQuery = "";

  function libResults() {
    let list = TITLES;
    if (libFilter === "show") list = list.filter((t) => !t.isMovie);
    if (libFilter === "movie") list = list.filter((t) => t.isMovie);
    if (libQuery) {
      const q = libQuery.toLowerCase();
      list = list.filter((t) => t.title.toLowerCase().includes(q));
    }
    if (libSort === "count") list = [...list].sort((a, b) => b.count - a.count || (a.title < b.title ? -1 : 1));
    else if (libSort === "recent") list = [...list].sort((a, b) => (a.last < b.last ? 1 : -1));
    else list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    return list;
  }

  function renderLibrary(reset) {
    if (reset) libShown = LIB_PAGE;
    const list = libResults();
    $("#libCount").textContent = `${fmt.format(list.length)} title${list.length === 1 ? "" : "s"}`;
    const slice = list.slice(0, libShown);
    $("#posterGrid").innerHTML = slice.map((t, i) => {
      const sub = t.isMovie
        ? `Watched ${fmtDateShort(t.last)}`
        : `${fmt.format(t.count)} episode${t.count > 1 ? "s" : ""}${t.seasons.size ? ` · ${t.seasons.size} season${t.seasons.size > 1 ? "s" : ""}` : ""}`;
      return `<div class="poster-card" data-t="${escAttr(t.title)}" style="animation-delay:${Math.min(i % LIB_PAGE, 20) * 25}ms">
        <div class="poster-img" data-title="${escAttr(t.title)}" data-movie="${t.isMovie ? 1 : 0}" style="background:${gradFor(t.title)}">
          <span class="poster-monogram">${monogram(t.title)}</span>
        </div>
        <div class="poster-info">
          <div class="poster-title">${esc(t.title)}</div>
          <div class="poster-sub">${sub}</div>
          <span class="badge${t.isMovie ? "" : " blue"}">${t.isMovie ? "Movie" : "Series"}</span>
        </div>
      </div>`;
    }).join("");
    $("#libMore").style.display = list.length > libShown ? "" : "none";
    document.querySelectorAll("#posterGrid .poster-img").forEach((el) => io.observe(el));
    document.querySelectorAll("#posterGrid .poster-card").forEach((el) => {
      el.addEventListener("click", () => openModal(el.dataset.t));
    });
  }

  /* ---------- history ---------- */
  const HIST_PAGE = 100;
  let histPage = 1;
  let histQuery = "";

  function histResults() {
    if (!histQuery) return RECORDS;
    const q = histQuery.toLowerCase();
    return RECORDS.filter((r) => r[1].toLowerCase().includes(q) || (r[3] && r[3].toLowerCase().includes(q)));
  }

  function renderHistory() {
    const list = histResults();
    const pages = Math.max(1, Math.ceil(list.length / HIST_PAGE));
    if (histPage > pages) histPage = pages;
    $("#histCount").textContent = `${fmt.format(list.length)} play${list.length === 1 ? "" : "s"}`;
    const slice = list.slice((histPage - 1) * HIST_PAGE, histPage * HIST_PAGE);
    $("#histBody").innerHTML = slice.map((r) =>
      `<tr data-t="${escAttr(r[1])}">
        <td class="td-date">${fmtDateShort(r[0])}</td>
        <td class="td-title">${esc(r[1])}</td>
        <td class="td-ep hide-sm">${esc(r[2] || "—")}</td>
        <td class="td-ep hide-sm">${esc(r[3] || "—")}</td>
        <td><span class="type-pill ${r[4] ? "mv" : "tv"}">${r[4] ? "Movie" : "TV"}</span></td>
      </tr>`).join("");
    document.querySelectorAll("#histBody tr").forEach((tr) => tr.addEventListener("click", () => openModal(tr.dataset.t)));

    // pager
    const btn = (p, label, cur, dis) => `<button ${dis ? "disabled" : ""} class="${cur ? "cur" : ""}" data-p="${p}">${label}</button>`;
    let html = btn(histPage - 1, "‹", false, histPage === 1);
    const around = [];
    for (let p = 1; p <= pages; p++) {
      if (p === 1 || p === pages || Math.abs(p - histPage) <= 2) around.push(p);
    }
    let prev = 0;
    for (const p of around) {
      if (p - prev > 1) html += `<button disabled>…</button>`;
      html += btn(p, p, p === histPage, false);
      prev = p;
    }
    html += btn(histPage + 1, "›", false, histPage === pages);
    $("#histPager").innerHTML = html;
    document.querySelectorAll("#histPager button[data-p]").forEach((b) => {
      b.addEventListener("click", () => {
        const p = Number(b.dataset.p);
        if (p >= 1) { histPage = p; renderHistory(); window.scrollTo({ top: 0, behavior: "smooth" }); }
      });
    });
  }

  /* ---------- modal ---------- */
  function openModal(title) {
    const t = titleIndex.get(title);
    if (!t) return;
    $("#modalTitle").textContent = t.title;
    const span = t.first === t.last ? fmtDate(t.first) : `${fmtDate(t.first)} → ${fmtDate(t.last)}`;
    $("#modalStats").textContent = t.isMovie
      ? `Movie / single · watched ${t.count > 1 ? t.count + " times" : "once"} · ${span}`
      : `${fmt.format(t.count)} episodes watched · ${span}`;
    const chips = [];
    if (!t.isMovie && t.seasons.size) {
      [...t.seasons].sort((a, b) => (parseInt(a.replace(/\D/g, "")) || 99) - (parseInt(b.replace(/\D/g, "")) || 99))
        .forEach((s) => chips.push(s));
    }
    $("#modalChips").innerHTML = chips.map((c) => `<span class="chip">${esc(c)}</span>`).join("");
    const posterEl = $("#modalPoster");
    posterEl.style.background = gradFor(t.title);
    posterEl.innerHTML = `<span>${monogram(t.title)}</span>`;
    requestPoster(t.title, t.isMovie, (art) => {
      if (art && $("#modalTitle").textContent === t.title) posterEl.innerHTML = `<img src="${art}" alt="">`;
    });
    $("#modalEpisodes").innerHTML = t.plays.map((p) =>
      `<li><div><div class="ep-name">${esc(p.ep || t.title)}</div>${p.season ? `<div class="ep-season">${esc(p.season)}</div>` : ""}</div>
      <span class="ep-date">${fmtDateShort(p.date)}</span></li>`).join("");
    $("#modalBackdrop").classList.add("open");
    document.body.style.overflow = "hidden";
  }
  function closeModal() {
    $("#modalBackdrop").classList.remove("open");
    document.body.style.overflow = "";
  }

  /* ---------- utils ---------- */
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const escAttr = (s) => esc(s).replace(/"/g, "&quot;");
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  /* ---------- nav ---------- */
  function navInit() {
    document.querySelectorAll("#segmented .seg-btn").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#segmented .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + b.dataset.view));
        window.scrollTo({ top: 0 });
      });
    });
  }

  /* ---------- boot ---------- */
  async function boot() {
    themeInit();
    navInit();

    let json = window.__NETFLIX_DATA;
    if (!json) {
      const res = await fetch("data.json");
      json = await res.json();
    }
    RECORDS = json.records;
    aggregate();

    renderStats(computeStats());
    buildCharts();
    renderLibrary(true);
    renderHistory();

    $("#libSearch").addEventListener("input", debounce((e) => { libQuery = e.target.value.trim(); renderLibrary(true); }, 200));
    $("#libSort").addEventListener("change", (e) => { libSort = e.target.value; renderLibrary(true); });
    document.querySelectorAll("#libFilter .seg-btn").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("#libFilter .seg-btn").forEach((x) => x.classList.toggle("active", x === b));
        libFilter = b.dataset.f;
        renderLibrary(true);
      });
    });
    $("#libMore").addEventListener("click", () => { libShown += LIB_PAGE; renderLibrary(false); });

    $("#histSearch").addEventListener("input", debounce((e) => { histQuery = e.target.value.trim(); histPage = 1; renderHistory(); }, 200));

    $("#modalClose").addEventListener("click", closeModal);
    $("#modalBackdrop").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeModal(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
