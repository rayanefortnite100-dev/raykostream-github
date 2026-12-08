/* =========================================================
   RAYKO STREAM — SCRIPT PRINCIPAL
   ========================================================= */

"use strict";

// F11 plein ecran (navigateur; l'app RaykoStream gere deja F11 nativement)
document.addEventListener("keydown", function (e) {
    if (e.key === "F11" && !window.pywebview) {
        e.preventDefault();
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
        else document.exitFullscreen?.();
    }
}, true);

const CONFIG = {
    API_BASE: "https://api.purstream.eat/api/v1",
    IMAGE_BASE: "https://image.tmdb.org/t/p/w500",
    STILL_BASE: "https://image.tmdb.org/t/p/w300",
    TMDB_API_KEY: "5defc39c0b804a0e85b4a71ad9176699",
    NORTHLIVE_API_BASE: "https://northlive.lol/api/v1/index.php",
    NORTHLIVE_API_KEY: "ff_31cbac3fabe624f150f9f1edaa85dc2802f48b102b200b6082e98fd3203761dd",
    AUTHORIZED_MEDIA_HOSTS: ["free.finepulfe.xyz", "northlive.lol"],
    SEEK_SECONDS: 10,
    ENDPOINTS: {
        SEARCH: q => `/search-bar/search/${encodeURIComponent(q)}`,
        SHEET: id => `/media/${id}/sheet`,
        SEASON: (id, s) => `/media/${id}/season/${s}`,
        EPISODE: (id, s, e) => `/stream/${id}/episode?season=${s}&episode=${e}`,
        LIVE: () => `/tv/`
    }
};

const DOM = {
    searchForm: document.getElementById("searchForm"),
    searchInput: document.getElementById("searchInput"),
    searchButton: document.getElementById("searchButton"),
    apiStatus: document.getElementById("apiStatus"),
    apiIndicator: document.getElementById("apiIndicator"),
    catalogMessage: document.getElementById("catalogMessage"),
    mediaGrid: document.getElementById("mediaGrid"),
    resultCount: document.getElementById("resultCount"),
    detailSection: document.getElementById("detailSection"),
    detailContent: document.getElementById("detailContent"),
    playerSection: document.getElementById("playerSection"),
    playerTitle: document.getElementById("playerTitle"),
    playerMessage: document.getElementById("playerMessage"),
    closePlayerButton: document.getElementById("closePlayerButton"),
    video: document.getElementById("raykoPlayer"),
    playerWrapper: document.querySelector(".player-wrapper")
};

const STATE = {
    player: null,
    hls: null,
    currentMedia: null,
    currentSheet: null,
    currentSeason: 1,
    currentEpisode: 1,
    currentEpisodes: [],
    currentSearch: [],
    seasonNumbers: [],
    seasonCache: new Map(),
    searchRequestId: 0,
    sheetRequestId: 0,
    seasonLoadId: 0,
    episodeRequestId: 0,
    isLoadingEpisode: false,
    liveChannels: [],
    currentLiveCategory: "all",
    liveSearchQuery: "",
    livePage: 1,
    activeResumeKey: null,
    liveTotalPages: 1,
    downloadJob: null,
    downloadCancelled: false,
    explorerPage: 1,
    explorerTotalPages: 1,
    explorerFilter: "trending"
};

/* =========================================================
   OUTILS DE BASE
========================================================= */

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[c]);
}

function slugify(value) {
    return String(value || "")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80) || "media";
}

function formatTime(seconds) {
    const s = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = n => String(n).padStart(2, "0");
    return h ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

function getData(r) {
    return r?.data ?? r;
}

function normalizeImageUrl(url) {
    if (!url || typeof url !== "string") return "";
    const v = url.trim();
    if (/^https?:\/\//i.test(v)) return v;
    if (v.startsWith("//")) return `https:${v}`;
    if (v.startsWith("/")) return `${CONFIG.IMAGE_BASE}${v}`;
    return "";
}

function getMediaId(m) {
    return m?.id ?? m?.mediaId ?? m?.media_id ?? m?.tmdbId ?? null;
}

function getCurrentMediaId() {
    return getMediaId(STATE.currentSheet) ?? getMediaId(STATE.currentMedia);
}

function getMediaTitle(m) {
    return m?.title || m?.name || m?.original_title || m?.original_name || "Titre inconnu";
}

function getMediaPoster(m) {
    const c = [
        m?.poster_path, m?.poster, m?.posterPath,
        m?.posterUrl, m?.posterUrl?.original, m?.posterUrl?.large, m?.posterUrl?.medium,
        m?.large_poster_path, m?.small_poster_path,
        m?.posters?.large, m?.posters?.medium, m?.posters?.original,
        m?.image, m?.thumbnail, m?.cover, m?.coverUrl,
        m?.backdrop_path, m?.wallpaper_poster_path
    ];
    const p = c.find(v => typeof v === "string" && v.trim());
    return normalizeImageUrl(p);
}

function getMediaBackdrop(m) {
    const c = [
        m?.backdrop_path, m?.wallpaper_poster_path,
        m?.backdrop, m?.backdropUrl,
        m?.poster_path, m?.poster, m?.posterPath,
        m?.image, m?.thumbnail, m?.cover,
        m?.small_poster_path, m?.large_poster_path
    ];
    const b = c.find(v => typeof v === "string" && v.trim());
    return normalizeImageUrl(b);
}

function getMediaYear(m) {
    const d = m?.release_date || m?.releaseDate || m?.first_air_date || m?.firstAirDate;
    return d ? (String(d).match(/\d{4}/)?.[0] || "") : "";
}

function getMediaType(m) {
    return m?.type === "tv" ? "tv" : "movie";
}

function formatDuration(minutes) {
    if (!minutes || isNaN(Number(minutes))) return "";
    const v = Number(minutes);
    const h = Math.floor(v / 60);
    const r = v % 60;
    return h ? `${h} h ${r} min` : `${r} min`;
}

function setMessage(msg) {
    if (DOM.catalogMessage) DOM.catalogMessage.textContent = msg || "";
}

function showElement(el) {
    if (!el) return;
    el.hidden = false;
    el.removeAttribute("hidden");
    el.classList.remove("hidden");
}

function hideElement(el) {
    if (!el) return;
    el.hidden = true;
    el.setAttribute("hidden", "");
    el.classList.add("hidden");
}

/* =========================================================
   TMDB — MINIATURES ÉPISODES
========================================================= */

const STILL_CACHE = new Map();

async function resolveTmdbId(sheet) {
    if (!sheet) return null;

    const direct = sheet.tmdb_id ?? sheet.tmdbId ?? sheet.tmdbID;
    if (direct) return Number(direct);
    if (!CONFIG.TMDB_API_KEY) return null;

    const type = getMediaType(sheet) === "tv" ? "tv" : "movie";
    const year = getMediaYear(sheet);

    const params = new URLSearchParams({
        api_key: CONFIG.TMDB_API_KEY,
        language: "fr-FR",
        query: getMediaTitle(sheet)
    });

    if (year) params.set("year", year);

    try {
        const res = await fetch(`https://api.themoviedb.org/3/search/${type}?${params}`);
        const json = await res.json();
        const id = json?.results?.[0]?.id ?? null;

        if (id) {
            sheet.tmdb_id = id;
            if (STATE.currentSheet) STATE.currentSheet.tmdb_id = id;
        }

        return id;
    } catch {
        return null;
    }
}

async function fetchTmdbSeasonStills(tmdbId, seasonNumber) {
    if (!tmdbId || !CONFIG.TMDB_API_KEY) return new Map();

    const cacheKey = `${tmdbId}-${seasonNumber}`;
    if (STILL_CACHE.has(cacheKey)) return STILL_CACHE.get(cacheKey);

    const map = new Map();

    try {
        const url = `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}?api_key=${CONFIG.TMDB_API_KEY}&language=fr-FR`;
        const res = await fetch(url);
        const json = await res.json();

        (json.episodes || []).forEach(ep => {
            if (ep.still_path) {
                map.set(Number(ep.episode_number), `${CONFIG.STILL_BASE}${ep.still_path}`);
            }
        });
    } catch {}

    STILL_CACHE.set(cacheKey, map);
    return map;
}

/* =========================================================
   TOGGLE FLOU MINIATURES
========================================================= */

const BLUR_KEY = "rayko-stream:blur-episode-thumbs";

function isBlurEnabled() {
    try { return localStorage.getItem(BLUR_KEY) === "1"; } catch { return false; }
}

function setBlurEnabled(value) {
    try { localStorage.setItem(BLUR_KEY, value ? "1" : "0"); } catch {}
    applyBlurState();
}

function applyBlurState() {
    const on = isBlurEnabled();
    document.body.classList.toggle("episode-thumbs-blurred", on);
    const btn = document.getElementById("blurToggle");
    if (btn) {
        btn.setAttribute("aria-pressed", on ? "true" : "false");
        const label = btn.querySelector(".blur-toggle-label");
        if (label) label.textContent = on ? "Miniatures nettes" : "Miniatures floues";
        const icon = btn.querySelector(".blur-toggle-icon");
        if (icon) icon.textContent = on ? "◉" : "○";
    }
}

function initializeBlurToggle() {
    applyBlurState();
    const btn = document.getElementById("blurToggle");
    if (btn) {
        btn.addEventListener("click", () => setBlurEnabled(!isBlurEnabled()));
    }
}

/* =========================================================
   REPRENDRE LA LECTURE (une entrée par média)
========================================================= */

const RESUME_KEY = "rayko-stream:resume";
const RESUME_MAX = 20;
let resumeTickInterval = null;
let resumePauseTimer = null;

function getResumeEntries() {
    try {
        const r = localStorage.getItem(RESUME_KEY);
        return r ? JSON.parse(r) : [];
    } catch {
        return [];
    }
}

let resumePushTimer = null;
let lastResumePush = 0;

function saveResumeEntries(e, immediate = false) {
    try {
        localStorage.setItem(RESUME_KEY, JSON.stringify(e.slice(0, RESUME_MAX)));
    } catch {}
    if (immediate) {
        pushResumeToServer(true);
    } else {
        scheduleResumePush();
    }
}

function scheduleResumePush() {
    if (!STATE.auth || !STATE.auth.authenticated) return;
    const now = Date.now();
    if (now - lastResumePush >= 3000) {
        lastResumePush = now;
        pushResumeToServer();
        return;
    }
    if (resumePushTimer) clearTimeout(resumePushTimer);
    resumePushTimer = setTimeout(() => {
        lastResumePush = Date.now();
        pushResumeToServer();
    }, 3000 - (now - lastResumePush));
}

async function pushResumeToServer(immediate = false) {
    if (!STATE.auth || !STATE.auth.authenticated) return;
    try {
        await fetch("/api/resume", {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders() },
            body: JSON.stringify({ entries: getResumeEntries(), immediate })
        });
    } catch (_) {}
}

async function loadResumeFromServer() {
    if (!STATE.auth || !STATE.auth.authenticated) return;
    try {
        const r = await fetch("/api/resume", { headers: authHeaders() });
        if (!r.ok) return;
        const d = await r.json();
        const remote = Array.isArray(d.entries) ? d.entries : [];
        const local = getResumeEntries();

        if (!remote.length) {
            if (local.length) scheduleResumePush();
            return;
        }

        const map = new Map();
        remote.forEach(e => { if (e && e.key) map.set(e.key, e); });
        local.forEach(e => {
            if (!e || !e.key) return;
            const ex = map.get(e.key);
            if (!ex || (e.updatedAt || 0) > (ex.updatedAt || 0)) map.set(e.key, e);
        });

        const merged = [...map.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        try { localStorage.setItem(RESUME_KEY, JSON.stringify(merged.slice(0, RESUME_MAX))); } catch {}
        renderResumeGrid();
        scheduleResumePush();
    } catch (_) {}
}

function makeResumeKey(id, type) {
    return `${type || "movie"}:${id}`;
}

function migrateResumeEntries() {
    const entries = getResumeEntries();
    if (!entries.length) return;

    let changed = false;
    const merged = new Map();

    entries.forEach(entry => {
        const type = entry.episode ? "tv" : "movie";
        const key = makeResumeKey(entry.mediaId, type);
        if (entry.key !== key) changed = true;

        const existing = merged.get(key);
        if (!existing || (entry.updatedAt || 0) > (existing.updatedAt || 0)) {
            merged.set(key, { ...entry, key });
        } else {
            changed = true;
        }
    });

    const result = [...merged.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    if (changed || result.length !== entries.length) {
        saveResumeEntries(result);
    }
}

function upsertResumeEntry(entry, setActive = false) {
    const type = entry.episode ? "tv" : "movie";
    const key = makeResumeKey(entry.mediaId, type);
    const entries = getResumeEntries().filter(e => e.key !== key);

    entries.unshift({
        ...entry,
        key,
        status: (setActive ? "active" : entry.status || null),
        updatedAt: Date.now()
    });

    saveResumeEntries(entries);
    renderResumeGrid();
}

function removeResumeEntry(key) {
    const entries = getResumeEntries().filter(e => e.key !== key);
    saveResumeEntries(entries, true);
    renderResumeGrid();
}

function clearAllResume() {
    saveResumeEntries([], true);
    renderResumeGrid();
}

function renderResumeGrid() {
    const grid = document.getElementById("resumeGrid");
    const empty = document.getElementById("resumeEmpty");

    if (!grid) return;

    const entries = getResumeEntries();

    if (!entries.length) {
        grid.innerHTML = "";
        if (empty) empty.style.display = "block";
        return;
    }

    if (empty) empty.style.display = "none";

    grid.innerHTML = entries.map(entry => {
        const pct = Math.min(100, Math.max(0, Math.round(entry.percent || 0)));
        const poster = entry.poster || "";
        const epLabel = entry.episode ? `Ép. ${entry.episode}` : "Film";
        const seasonLabel = entry.season && entry.episode ? `S${entry.season} · ` : "";

        const key = escapeHTML(entry.key);
        const isActive = entry.key === STATE.activeResumeKey;
        const statusBadge = isActive && entry.percent < 100
            ? `<span class="resume-status status-active">En cours</span>`
            : entry.status === "done" || entry.percent >= 100
            ? `<span class="resume-status status-done">Terminé</span>`
            : "";
        return `
            <div class="anime-card resume-card" data-key="${key}" role="button" tabindex="0">
                <div class="img-container">
                    ${poster ? `<img src="${escapeHTML(poster)}" alt="" loading="lazy">` : `<div class="poster-placeholder">▶</div>`}
                    <div class="progress-bar-wrap">
                        <div class="progress-bar-fill" style="width:${pct}%"></div>
                    </div>
                    <div class="resume-badge">${pct}%</div>
                    ${statusBadge}
                    <button type="button" class="resume-menu-btn" data-key="${key}" title="Options">⋮</button>
                    <div class="resume-menu" data-key="${key}">
                        <button type="button" class="resume-menu-delete" data-key="${key}">Supprimer</button>
                    </div>
                </div>
                <div class="anime-info">
                    <h3>${escapeHTML(entry.title || "Sans titre")}</h3>
                    <p>${escapeHTML(seasonLabel + epLabel)}${entry.duration ? ` · ${formatTime(entry.currentTime)} / ${formatTime(entry.duration)}` : ""}</p>
                </div>
            </div>`;
    }).join("");

    grid.querySelectorAll(".resume-card").forEach(card => {
        card.addEventListener("click", ev => {
            if (ev.target.closest(".resume-menu-btn, .resume-menu")) return;
            resumeFromEntry(card.dataset.key);
        });
    });

    grid.querySelectorAll(".resume-menu-btn").forEach(btn => {
        btn.addEventListener("click", ev => {
            ev.stopPropagation();
            const menu = btn.parentElement.querySelector(".resume-menu");
            const isOpen = menu.classList.contains("open");
            grid.querySelectorAll(".resume-menu.open").forEach(m => m.classList.remove("open"));
            if (!isOpen) menu.classList.add("open");
        });
    });

    grid.querySelectorAll(".resume-menu-delete").forEach(btn => {
        btn.addEventListener("click", ev => {
            ev.stopPropagation();
            removeResumeEntry(btn.dataset.key);
        });
    });
}

function startResumeTick() {
    stopResumeTick();

    resumeTickInterval = setInterval(() => {
        const player = STATE.player;

        if (!player || !STATE.currentSheet) return;
        if (player.paused()) return;

        const current = Number(player.currentTime()) || 0;
        const duration = Number(player.duration()) || 0;

        if (!duration || current < 2) return;

        const sheet = STATE.currentSheet;
        const mediaId = getMediaId(sheet);

        if (!mediaId) return;

        const isEpisode = getMediaType(sheet) === "tv" && STATE.currentSeason && STATE.currentEpisode;

        const poster = isEpisode
            ? (STATE.currentEpisodes.find(e => Number(e.episode) === Number(STATE.currentEpisode))?._stillUrl || getMediaPoster(sheet))
            : getMediaPoster(sheet);

        const key = makeResumeKey(mediaId, isEpisode ? "tv" : "movie");
        STATE.activeResumeKey = key;
        // Ne recréer une entrée supprimée que si elle existe deja (pas de resurrection)
        if (!getResumeEntries().some(e => e.key === key)) return;

        upsertResumeEntry({
            mediaId,
            slug: slugify(getMediaTitle(sheet)),
            title: getMediaTitle(sheet),
            poster,
            season: isEpisode ? STATE.currentSeason : null,
            episode: isEpisode ? STATE.currentEpisode : null,
            currentTime: current,
            duration,
            percent: (current / duration) * 100
        }, true);
    }, 1000);
}

function stopResumeTick() {
    if (resumeTickInterval) {
        clearInterval(resumeTickInterval);
        resumeTickInterval = null;
    }
    if (resumePauseTimer) { clearTimeout(resumePauseTimer); resumePauseTimer = null; }
    const key = STATE.activeResumeKey;
    STATE.activeResumeKey = null;
    if (key) {
        const entries = getResumeEntries();
        const ent = entries.find(e => e.key === key);
        if (ent) {
            ent.status = null;
            saveResumeEntries(entries);
            renderResumeGrid();
        }
    }
}

async function resumeFromEntry(key) {
    const entry = getResumeEntries().find(e => e.key === key);
    if (!entry) return;

    logActivity("reprend", entry.title || "Reprendre la lecture");

    pushUrl(buildResumeUrl(entry.title, entry.season, entry.episode));

    let media = findMediaBySlug(entry.slug);

    if (!media) {
        await searchMedia(entry.title, { fromRoute: true });
        media = findMediaBySlug(entry.slug);
    }

    if (!media) {
        setMessage("Contenu introuvable.");
        return;
    }

    await openMedia(media, { fromRoute: true });

    const trySeek = (attempt = 0) => {
        const player = STATE.player;
        if (!player) return;

        if (player.readyState() >= 1) {
            player.currentTime(entry.currentTime);
            player.play().catch(() => {});
        } else if (attempt < 30) {
            setTimeout(() => trySeek(attempt + 1), 300);
        }
    };

    if (entry.episode) {
        await loadSeason(entry.season);
        await playEpisode(entry.season, entry.episode, { fromRoute: true });
        setTimeout(() => trySeek(), 500);
    } else {
        await playMovie(STATE.currentSheet, { fromRoute: true });
        setTimeout(() => trySeek(), 500);
    }
}

/* =========================================================
   EXPLORATEUR, LIVE TV, NORTHLIVE
========================================================= */

const TMDB_GENRES = {
    28: "Action", 12: "Aventure", 16: "Animation", 35: "Comédie",
    80: "Crime", 99: "Documentaire", 18: "Drame", 14: "Fantastique",
    27: "Horreur", 9648: "Mystère", 10749: "Romance", 878: "Sci-Fi", 53: "Thriller"
};

async function loadExplorer(filterKey = "trending", page = 1) {
    if (!DOM.mediaGrid) return;

    STATE.explorerFilter = filterKey;
    STATE.explorerPage = page;

    DOM.mediaGrid.innerHTML = `<div class="loading-spinner" style="margin: 40px auto;"></div>`;
    if (DOM.resultCount) DOM.resultCount.textContent = "…";

    const titleEl = document.getElementById("explorerTitle");
    const descEl = document.getElementById("explorerDesc");
    const msgEl = document.getElementById("catalogMessage");

    if (msgEl) msgEl.style.display = "block";

    let url = "";
    let title = "";
    let desc = "";
    let usePurstream = false;

    if (filterKey === "trending") {
        url = `https://api.themoviedb.org/3/trending/all/week?api_key=${CONFIG.TMDB_API_KEY}&language=fr-FR`;
        title = "Tendances de la semaine";
        desc = "Les films et séries les plus populaires.";
    } else if (filterKey === "movie") {
        url = `https://api.themoviedb.org/3/movie/popular?api_key=${CONFIG.TMDB_API_KEY}&language=fr-FR`;
        title = "Films populaires";
        desc = "Les plus gros succès du box-office.";
    } else if (filterKey === "tv") {
        url = `https://api.themoviedb.org/3/discover/tv?api_key=${CONFIG.TMDB_API_KEY}&language=fr-FR&sort_by=popularity.desc&page=${page}`;
        title = "Séries & Animes";
        desc = "Les séries les plus regardées.";
    } else if (filterKey.startsWith("genre-")) {
        const genreId = filterKey.split("-")[1];
        url = `https://api.themoviedb.org/3/discover/movie?api_key=${CONFIG.TMDB_API_KEY}&language=fr-FR&with_genres=${genreId}&sort_by=popularity.desc`;
        title = `Genre : ${TMDB_GENRES[genreId] || "Inconnu"}`;
        desc = `Films populaires dans la catégorie ${TMDB_GENRES[genreId]}.`;
    } else if (filterKey.startsWith("lang-")) {
        const langCode = filterKey.split("-")[1];
        url = `https://api.themoviedb.org/3/discover/movie?api_key=${CONFIG.TMDB_API_KEY}&language=fr-FR&with_original_language=${langCode}&sort_by=popularity.desc`;
        title = `Langue : ${langCode === "ja" ? "Japonais (Anime)" : langCode === "fr" ? "Français" : "Anglais"}`;
        desc = `Contenus originaux en ${langCode}.`;
    }

    if (titleEl) titleEl.textContent = title;
    if (descEl) descEl.textContent = desc;

    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error("Erreur API");

        const data = await res.json();
        let items = [];

        if (usePurstream) {
            items = extractSearchResults(data);
            const pagination = data?.pagination || data?.meta || data || {};
            STATE.explorerTotalPages = pagination?.totalPages ?? pagination?.total_pages ?? pagination?.last_page ?? pagination?.total ?? 1;
            if (STATE.explorerTotalPages < 1) STATE.explorerTotalPages = 1;
        } else {
            items = (data.results || []).filter(i => i.media_type !== "person");
            STATE.explorerTotalPages = data?.total_pages ?? 1;
        }

        // Masquer les contenus pas encore sortis (date de sortie future)
        const today = new Date().toISOString().slice(0, 10);
        items = items.filter(i => {
            const d = i.release_date || i.first_air_date || "";
            return !d || d <= today;
        });

        STATE.explorerPage = page;

        DOM.mediaGrid.innerHTML = "";
        if (DOM.resultCount) DOM.resultCount.textContent = items.length;

        if (!items.length) {
            DOM.mediaGrid.innerHTML = `<p class="empty-message">Aucun résultat.</p>`;
            renderExplorerPagination();
            return;
        }

        renderExplorerGrid(items);
        renderExplorerPagination();
    } catch (err) {
        console.error("[Explorer] Erreur:", err);
        DOM.mediaGrid.innerHTML = `<p class="empty-message">Erreur de chargement.</p>`;
        renderExplorerPagination();
    }
}

async function loadTop10() {
    const grid = document.getElementById("top10Grid");
    if (!grid) return;
    try {
        const res = await fetch(`${CONFIG.API_BASE}/catalog/top-10-for-home`);
        const json = await res.json();
        const items = json?.data?.items || [];
        if (!items.length) { grid.closest("#top10Section")?.remove(); return; }
        items.forEach((item, i) => {
            const title = item.title || item.name || "Sans titre";
            const poster = item.large_poster_path || item.small_poster_path || "";
            const card = document.createElement("article");
            card.className = "top10-card";
            card.tabIndex = 0;
            card.innerHTML = `
                <span class="top10-rank">${i + 1}</span>
                <div class="top10-poster">${poster ? `<img src="${poster}" alt="${title}" loading="lazy" decoding="async">` : `<div class="poster-placeholder">R</div>`}</div>
                <div class="top10-info"><h3>${title}</h3></div>`;
            card.addEventListener("click", () => {
                if (DOM.searchInput) DOM.searchInput.value = title;
                searchMedia(title);
            });
            grid.appendChild(card);
        });
        const prev = document.getElementById("top10Prev");
        const next = document.getElementById("top10Next");
        const amount = () => Math.max(160, grid.querySelector(".top10-card")?.offsetWidth || 160) * 2;
        const updateArrows = () => {
            if (prev) prev.disabled = grid.scrollLeft <= 4;
            if (next) next.disabled = grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 4;
        };
        prev?.addEventListener("click", () => grid.scrollBy({ left: -amount(), behavior: "smooth" }));
        next?.addEventListener("click", () => grid.scrollBy({ left: amount(), behavior: "smooth" }));
        grid.addEventListener("scroll", updateArrows);
        updateArrows();
    } catch (_) {
        grid.closest("#top10Section")?.remove();
    }
}

function renderExplorerGrid(items) {
    if (!DOM.mediaGrid) return;

    items.forEach(item => {
        const title = item.title || item.name || item.original_title || item.original_name || "Sans titre";
        const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : "";
        const year = (item.release_date || item.first_air_date || "").substring(0, 4);
        const type = item.media_type === "tv" || item.first_air_date ? "tv" : "movie";

        const card = document.createElement("article");
        card.className = "media-card";
        card.tabIndex = 0;

        card.innerHTML = `
            <div class="media-poster">
                ${poster ? `<img src="${poster}" alt="${title}" loading="lazy">` : `<div class="poster-placeholder">R</div>`}
                <span class="media-type">${type === "tv" ? "Série / Anime" : "Film"}</span>
            </div>
            <div class="media-card-info">
                <h3>${title}</h3>
                <span>${year || "Date inconnue"}</span>
            </div>`;

        card.addEventListener("click", () => {
            if (DOM.searchInput) DOM.searchInput.value = title;
            searchMedia(title);
        });

        DOM.mediaGrid.appendChild(card);
    });
}

function renderExplorerPagination() {
    const container = document.getElementById("mediaGrid");
    if (!container) return;

    let pag = document.getElementById("explorerPagination");
    if (!pag) {
        pag = document.createElement("div");
        pag.id = "explorerPagination";
        pag.className = "explorer-pagination";
        container.parentNode.appendChild(pag);
    }

    pag.hidden = false;

    const pageInfo = document.getElementById("explorerPageInfo");
    if (pageInfo) {
        pageInfo.textContent = `Page ${STATE.explorerPage} / ${STATE.explorerTotalPages}`;
    }

    const prevBtn = document.getElementById("explorerPrevPage");
    const nextBtn = document.getElementById("explorerNextPage");

    if (prevBtn) {
        prevBtn.disabled = STATE.explorerPage <= 1;
        prevBtn.classList.toggle("disabled", STATE.explorerPage <= 1);
        prevBtn.onclick = () => {
            if (STATE.explorerPage > 1) loadExplorer(STATE.explorerFilter, STATE.explorerPage - 1);
        };
    }

    if (nextBtn) {
        nextBtn.disabled = STATE.explorerPage >= STATE.explorerTotalPages;
        nextBtn.classList.toggle("disabled", STATE.explorerPage >= STATE.explorerTotalPages);
        nextBtn.onclick = () => {
            if (STATE.explorerPage < STATE.explorerTotalPages) loadExplorer(STATE.explorerFilter, STATE.explorerPage + 1);
        };
    }
}

function initializeExplorer() {
    const buttons = document.querySelectorAll(".filter-btn");

    buttons.forEach(btn => {
        btn.addEventListener("click", () => {
            buttons.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            loadExplorer(btn.getAttribute("data-filter"), 1);
        });
    });

    loadExplorer("trending", 1);
}

/* =========================================================
   LIVE TV — CHARGEMENT DES CHAÎNES
========================================================= */

async function loadLiveTV(page = 1, category = "all") {
    const liveGrid = document.getElementById("liveGrid");
    if (!liveGrid) return;

    STATE.livePage = page;
    STATE.currentLiveCategory = category;

    liveGrid.innerHTML = `<div class="loading-spinner" style="margin: 40px auto;"></div>`;

    const norm = s => String(s || "")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

    const PRIORITY = [
        ["tf1", "tf1 fhd"],
        ["france 2", "france 2 hd"],
        ["france 3", "france 3 hd"],
        ["__canal__"],
        ["france 5", "france 5 hd"],
        ["m6", "m6 fhd"],
        ["arte", "arte hd"],
        ["c8", "c8 hd"],
        ["w9", "w9 hd"],
        ["tmc", "tmc hd"],
        ["tfx"],
        ["lcp", "lcp hd", "lcp public senat"],
        ["france 4", "france 4 hd"],
        ["bfm tv", "bfm tv hd"],
        ["cnews", "c news", "i tele"],
        ["cstar", "c star", "cstar fhd", "c star fhd"],
        ["gulli", "gulli fhd"],
        ["france o", "france o hd"],
        ["tf1 series films", "tf1 series film hd", "hd1"],
        ["l equipe", "lequipe", "l equipe 21"],
        ["6ter", "6 ter", "6ter fhd"],
        ["rmc story", "rmc story hd"],
        ["rmc decouverte", "rmc decouverte hd"],
        ["cherie 25", "cherie25"],
        ["lci", "lci hd"],
        ["france info", "franceinfo", "france info hd"],
    ];
    const priorityIndex = ch => {
        const nn = norm(ch?.name);
        if (nn === "canal" || nn === "canal hd" || nn === "canal fhd" || nn === "canal plus") return 3;
        for (let i = 0; i < PRIORITY.length; i++) {
            if (PRIORITY[i].includes(nn)) return i;
        }
        return 999;
    };

    try {
        let allChannels = [];
        let apiPage = 1;
        const perPage = 100;

        while (true) {
            const params = new URLSearchParams({ page: String(apiPage), perPage: String(perPage) });
            if (category && category !== "all") params.set("categories", category);
            const res = await fetch(`${CONFIG.API_BASE}${CONFIG.ENDPOINTS.LIVE()}?${params}`);
            const json = await res.json();

            const items = json?.data?.items || json?.items || [];
            if (!items || !items.length) break;

            allChannels = allChannels.concat(items);
            if (items.length < perPage) break;
            apiPage++;

            if (apiPage > 50) break;
        }

        let channels = allChannels;

        channels.sort((a, b) => {
            const pa = priorityIndex(a);
            const pb = priorityIndex(b);
            if (pa !== pb) return pa - pb;
            return String(a.name || "").localeCompare(String(b.name || ""));
        });

        // Liste des chaines avec logo (vue par defaut) + toutes les chaines (recherche)
        const LOGO_NAMES = new Set(PRIORITY.flat().filter(x => x && x !== "__canal__"));
        ["canal", "canal hd", "canal fhd", "canal plus"].forEach(n => LOGO_NAMES.add(n));
        STATE.liveLogoChannels = channels.filter(c => LOGO_NAMES.has(norm(c.name)));
        STATE.liveChannels = channels;

        const countEl = document.getElementById("liveCount");
        if (countEl) countEl.textContent = STATE.liveLogoChannels.length;

        const categories = ["all", ...new Set(STATE.liveChannels.map(c => c.category || "Autres"))];
        const catContainer = document.getElementById("liveCategories");

        if (catContainer) {
            catContainer.innerHTML = categories.map(cat => `
                <button class="filter-btn ${cat === category ? "active" : ""}" data-live-category="${escapeHTML(cat)}">
                    ${cat === "all" ? "Toutes les chaînes" : escapeHTML(cat)}
                </button>
            `).join("");

            catContainer.querySelectorAll(".filter-btn").forEach(btn => {
                btn.addEventListener("click", () => {
                    const cat = btn.getAttribute("data-live-category");
                    catContainer.querySelectorAll(".filter-btn").forEach(b => b.classList.remove("active"));
                    btn.classList.add("active");
                    loadLiveTV(1, cat);
                });
            });
        }

        renderLiveGrid();
    } catch (err) {
        console.error("[Live] Erreur:", err);
        liveGrid.innerHTML = `<p class="empty-message">Erreur de chargement des chaînes.</p>`;
    }
}

function getLiveChannelRoute(channel) {
    const raw = channel?.api_name || channel?.slug || channel?.code || channel?.name || "";
    return slugify(raw);
}

function renderLiveGrid() {
    const liveGrid = document.getElementById("liveGrid");
    if (!liveGrid) return;

    const query = (document.getElementById("liveSearchInput")?.value || "").toLowerCase();

    // Sans recherche : uniquement les chaines avec logo. Avec recherche : toutes les chaines.
    const base = query ? STATE.liveChannels : (STATE.liveLogoChannels || STATE.liveChannels);

    const filtered = base.filter(c => {
        const name = String(c?.name || "");
        const category = String(c?.category || "Autres");

        const matchCat =
            STATE.currentLiveCategory === "all" ||
            category === STATE.currentLiveCategory;

        return matchCat && name.toLowerCase().includes(query);
    });

    const perPage = 48;
    const total = filtered.length;
    const countEl = document.getElementById("liveCount");
    if (countEl) countEl.textContent = total;
    STATE.liveTotalPages = Math.ceil(total / perPage) || 1;
    if (STATE.livePage > STATE.liveTotalPages) STATE.livePage = 1;

    const start = (STATE.livePage - 1) * perPage;
    const paged = filtered.slice(start, start + perPage);

    if (!paged.length) {
        liveGrid.innerHTML = `<p class="empty-message">Aucune chaîne trouvée.</p>`;
        renderLivePagination(0, 1);
        return;
    }

    liveGrid.innerHTML = paged.map((channel, index) => {
        const name = String(channel?.name || "Chaîne");
        const category = String(channel?.category || "Autres");
        const logo = typeof channel?.logo === "string" ? channel.logo : "";
        const route = getLiveChannelRoute(channel);
        const initials = name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase() || "TV";
        const localLogo = `/logos/${route}.png`;

        return `
            <article class="media-card live-card"
                data-channel="${escapeHTML(route)}"
                data-name="${escapeHTML(name)}"
                data-index="${index}">
                <div class="live-logo-container"
                    style="aspect-ratio:1;display:flex;align-items:center;justify-content:center;padding:15px;background:linear-gradient(160deg,#141220,#0d0b14);position:relative;overflow:hidden;">
                    <span class="live-logo-fallback">${escapeHTML(initials)}</span>
                    <img src="${escapeHTML(localLogo)}" data-fallback="${escapeHTML(logo)}" alt="${escapeHTML(name)}"
                        style="position:relative;z-index:1;max-width:100%;max-height:100%;object-fit:contain;" loading="lazy"
                        onload="this.previousElementSibling.style.display='none'"
                        onerror="var f=this.getAttribute('data-fallback');if(f&&this.dataset.t!=='1'){this.dataset.t='1';this.src=f;}else{this.remove();}">
                </div>
                <div class="media-card-info" style="text-align:center;">
                    <h3 style="font-size:13px;">${escapeHTML(name)}</h3>
                    <span style="font-size:10px;color:var(--purple-light);">${escapeHTML(category)}</span>
                </div>
            </article>`;
    }).join("");

    liveGrid.querySelectorAll(".live-card").forEach(card => {
        card.addEventListener("click", () => {
            history.pushState(null, "", `/direct/${encodeURIComponent(card.dataset.channel)}`);
            playLiveChannel(card.dataset.channel, card.dataset.name);
        });
    });

    renderLivePagination(total, STATE.liveTotalPages);
}

function renderLivePagination(total, totalPages) {
    let pag = document.getElementById("livePagination");
    if (!pag) {
        pag = document.createElement("div");
        pag.id = "livePagination";
        pag.className = "explorer-pagination";
        pag.innerHTML = `
            <button type="button" id="livePrevPage" class="filter-btn">← Précédent</button>
            <span id="livePageInfo" style="margin:0 12px;color:var(--text-soft);font-weight:700;">Page 1 / 1</span>
            <button type="button" id="liveNextPage" class="filter-btn">Suivant →</button>
        `;
        const liveGrid = document.getElementById("liveGrid");
        if (liveGrid && liveGrid.parentNode) {
            liveGrid.parentNode.appendChild(pag);
        } else {
            document.body.appendChild(pag);
        }
    }

    const pageInfo = document.getElementById("livePageInfo");
    const prevBtn = document.getElementById("livePrevPage");
    const nextBtn = document.getElementById("liveNextPage");

    if (!pageInfo || !prevBtn || !nextBtn) return;

    pageInfo.textContent = `Page ${STATE.livePage} / ${totalPages}`;
    pag.style.display = "flex";

    prevBtn.disabled = STATE.livePage <= 1;
    prevBtn.classList.toggle("disabled", STATE.livePage <= 1);
    prevBtn.onclick = () => {
        if (STATE.livePage > 1) loadLiveTV(STATE.livePage - 1);
    };

    nextBtn.disabled = STATE.livePage >= totalPages;
    nextBtn.classList.toggle("disabled", STATE.livePage >= totalPages);
    nextBtn.onclick = () => {
        if (STATE.livePage < totalPages) loadLiveTV(STATE.livePage + 1);
    };
}

/* =========================================================
   NORTHLIVE — LECTEUR TV INTÉGRÉ
========================================================= */

function clearLiveIframe() {
    const iframe = document.getElementById("northliveFrame");
    if (iframe) iframe.remove();

    const liveVideo = document.getElementById("liveVideo");
    if (liveVideo) liveVideo.remove();
    document.getElementById("liveControls")?.remove();
    document.getElementById("liveLoading")?.remove();
    if (STATE.liveHls) { try { STATE.liveHls.destroy(); } catch (_) {} STATE.liveHls = null; }

    const playerElement =
        STATE.player?.el?.() ||
        DOM.video?.closest(".video-js") ||
        DOM.video;

    if (playerElement) {
        playerElement.style.display = "";
    }
    DOM.playerWrapper?.querySelectorAll(":scope > .video-js, :scope > iframe, :scope > video").forEach(el => {
        el.style.display = "";
    });
    DOM.playerWrapper?.classList.remove("live-mode");
}

function showLiveStream(url, direct) {
    if (!DOM.playerWrapper) throw new Error("Zone du lecteur introuvable.");

    const playerElement =
        STATE.player?.el?.() ||
        DOM.video?.closest(".video-js") ||
        DOM.video;
    if (playerElement) playerElement.style.display = "none";
    DOM.playerWrapper.querySelectorAll(":scope > .video-js, :scope > iframe, :scope > video:not(#liveVideo)").forEach(el => {
        el.style.display = "none";
    });
    DOM.playerWrapper.classList.add("live-mode");

    document.getElementById("northliveFrame")?.remove();
    document.getElementById("liveVideo")?.remove();
    if (STATE.liveHls) { try { STATE.liveHls.destroy(); } catch (_) {} STATE.liveHls = null; }

    const video = document.createElement("video");
    video.id = "liveVideo";
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.autoplay = true;
    video.controls = false;
    video.style.cssText = "display:block;width:100%;height:100%;min-height:450px;border:0;background:#000;object-fit:contain;";
    DOM.playerWrapper.appendChild(video);

    const play = () => video.play().catch(() => {});

    if (direct || !window.Hls || !Hls.isSupported()) {
        video.src = url;
        video.addEventListener("loadedmetadata", play, { once: true });
        return;
    }

    class AdFilterLoader extends Hls.DefaultConfig.loader {
        load(context, config, callbacks) {
            const onSuccess = callbacks.onSuccess;
            callbacks.onSuccess = function (response, stats, ctx) {
                if (response && typeof response.data === "string" && response.data.includes("#EXTM3U")) {
                    response.data = response.data
                        .split(/\r?\n/)
                        .filter(line => !/EXT-X-DISCONTINUITY|EXT-X-CUE-OUT|EXT-X-CUE-IN|EXT-X-SPLICEPOINT|EXT-X-ASSET/.test(line))
                        .join("\n");
                }
                return onSuccess.call(this, response, stats, ctx);
            };
            super.load(context, config, callbacks);
        }
    }

    const hls = new Hls({ enableWorker: true, lowLatencyMode: true, liveSyncDurationCount: 4, loader: AdFilterLoader });
    STATE.liveHls = hls;
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, play);
    hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (!data || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
        else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
    });

    setupLiveControls(video);
}

function setupLiveControls(video) {
    const wrap = DOM.playerWrapper;
    if (!wrap) return;
    document.getElementById("liveControls")?.remove();

    const bar = document.createElement("div");
    bar.id = "liveControls";
    bar.className = "live-controls";
    bar.innerHTML = `
        <button type="button" class="live-ctrl" id="livePlayBtn" aria-label="Lecture / pause">❚❚</button>
        <button type="button" class="live-ctrl" id="liveMuteBtn" aria-label="Son">🔊</button>
        <input type="range" id="liveVol" min="0" max="1" step="0.05" value="1" aria-label="Volume">
        <span class="live-spacer"></span>
        <select id="liveServer" class="live-server" aria-label="Serveur"></select>
        <button type="button" class="live-ctrl" id="liveFsBtn" aria-label="Plein ecran">⛶</button>
    `;
    const bigPlay = document.createElement("button");
    bigPlay.type = "button";
    bigPlay.className = "live-bigplay";
    bigPlay.id = "liveBigPlay";
    bigPlay.innerHTML = "▶";
    wrap.appendChild(bigPlay);
    wrap.appendChild(bar);

    const playBtn = bar.querySelector("#livePlayBtn");
    const muteBtn = bar.querySelector("#liveMuteBtn");
    const vol = bar.querySelector("#liveVol");
    const srv = bar.querySelector("#liveServer");
    const fsBtn = bar.querySelector("#liveFsBtn");

    const sync = () => {
        const paused = video.paused;
        playBtn.textContent = paused ? "▶" : "❚❚";
        bigPlay.style.display = paused ? "grid" : "none";
    };
    const toggle = () => { video.paused ? video.play().catch(() => {}) : video.pause(); sync(); };
    playBtn.addEventListener("click", toggle);
    bigPlay.addEventListener("click", toggle);
    video.addEventListener("play", sync);
    video.addEventListener("pause", sync);
    sync();

    const syncMute = () => { muteBtn.textContent = video.muted || video.volume === 0 ? "🔇" : "🔊"; };
    muteBtn.addEventListener("click", () => { video.muted = !video.muted; syncMute(); });
    vol.addEventListener("input", () => { video.volume = Number(vol.value); video.muted = Number(vol.value) === 0; syncMute(); });
    video.addEventListener("volumechange", syncMute);

    const toggleFs = () => {
        if (document.fullscreenElement) document.exitFullscreen?.();
        else wrap.requestFullscreen?.();
    };
    fsBtn.addEventListener("click", toggleFs);

    const cur = STATE.currentLive || {};
    const curServer = cur.server || (String(cur.route || "").match(/-([bs])$/) || [])[1] || "";
    const servers = [{ value: "", label: "Auto" }];
    if (curServer) servers.push({ value: curServer, label: `Serveur ${curServer.toUpperCase()}` });
    const alt = curServer === "b" ? "s" : (curServer === "s" ? "b" : "");
    if (alt) servers.push({ value: alt, label: `Serveur ${alt.toUpperCase()}` });
    srv.innerHTML = servers.map(s => `<option value="${s.value}">${s.label}</option>`).join("");
    srv.value = curServer;
    srv.addEventListener("change", () => { if (cur.route) playLiveChannel(cur.route, cur.name, srv.value); });

    let hideTimer = null;
    const hide = () => {
        bar.classList.remove("show");
        bigPlay.style.opacity = "0";
    };
    const show = () => {
        bar.classList.add("show");
        if (!video.paused) bigPlay.style.opacity = "0";
        else bigPlay.style.opacity = "1";
        clearTimeout(hideTimer);
        hideTimer = setTimeout(hide, 3000);
    };
    wrap.addEventListener("mousemove", show);
    wrap.addEventListener("touchstart", show, { passive: true });
    wrap.addEventListener("mouseleave", hide);
    video.addEventListener("play", hide);
    show();
}

function setupLiveControls(video) {
    const wrap = DOM.playerWrapper;
    if (!wrap) return;
    document.getElementById("liveControls")?.remove();

    const bar = document.createElement("div");
    bar.id = "liveControls";
    bar.className = "live-controls";
    bar.innerHTML = `
        <button type="button" class="live-ctrl" id="livePlayBtn" aria-label="Lecture / pause">❚❚</button>
        <button type="button" class="live-ctrl" id="liveMuteBtn" aria-label="Son">🔊</button>
        <input type="range" id="liveVol" min="0" max="1" step="0.05" value="1" aria-label="Volume">
        <span class="live-spacer"></span>
        <select id="liveServer" class="live-server" aria-label="Serveur"></select>
        <button type="button" class="live-ctrl" id="liveFsBtn" aria-label="Plein ecran">⛶</button>
    `;
    wrap.appendChild(bar);

    const loader = document.createElement("div");
    loader.id = "liveLoading";
    loader.className = "live-loading";
    loader.innerHTML = '<div class="live-spinner"></div><div class="live-spinner-text">Chargement…</div>';
    wrap.appendChild(loader);
    const stopLoader = () => loader.remove();
    video.addEventListener("playing", stopLoader, { once: true });
    video.addEventListener("loadeddata", stopLoader, { once: true });
    setTimeout(stopLoader, 12000);

    const playBtn = bar.querySelector("#livePlayBtn");
    const muteBtn = bar.querySelector("#liveMuteBtn");
    const vol = bar.querySelector("#liveVol");
    const srv = bar.querySelector("#liveServer");
    const fsBtn = bar.querySelector("#liveFsBtn");

    const syncPlay = () => { playBtn.textContent = video.paused ? "▶" : "❚❚"; };
    playBtn.addEventListener("click", () => { video.paused ? video.play().catch(() => {}) : video.pause(); syncPlay(); });
    video.addEventListener("play", syncPlay);
    video.addEventListener("pause", syncPlay);

    const syncMute = () => { muteBtn.textContent = video.muted || video.volume === 0 ? "🔇" : "🔊"; };
    muteBtn.addEventListener("click", () => { video.muted = !video.muted; syncMute(); });
    vol.addEventListener("input", () => { video.volume = Number(vol.value); video.muted = Number(vol.value) === 0; syncMute(); });
    video.addEventListener("volumechange", syncMute);

    const toggleFs = () => {
        if (document.fullscreenElement) document.exitFullscreen?.();
        else wrap.requestFullscreen?.();
    };
    fsBtn.addEventListener("click", toggleFs);

    const cur = STATE.currentLive || {};
    const curServer = cur.server || (String(cur.route || "").match(/-([bs])$/) || [])[1] || "";
    const servers = [];
    servers.push({ value: "", label: "Auto" });
    if (curServer) servers.push({ value: curServer, label: `Serveur ${curServer.toUpperCase()}` });
    const alt = curServer === "b" ? "s" : (curServer === "s" ? "b" : "");
    if (alt) servers.push({ value: alt, label: `Serveur ${alt.toUpperCase()}` });
    srv.innerHTML = servers.map(s => `<option value="${s.value}">${s.label}</option>`).join("");
    srv.value = curServer;
    srv.addEventListener("change", () => {
      if (!cur.route) return;
      playLiveChannel(cur.route, cur.name, srv.value);
    });

    let hideTimer = null;
    const show = () => {
      bar.classList.add("show");
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (!video.paused) bar.classList.remove("show"); }, 3000);
    };
    wrap.addEventListener("mousemove", show);
    wrap.addEventListener("touchstart", show, { passive: true });
    show();
}

function showLiveIframe(url) {
    if (!DOM.playerWrapper) {
        throw new Error("Zone du lecteur introuvable.");
    }

    const playerElement =
        STATE.player?.el?.() ||
        DOM.video?.closest(".video-js") ||
        DOM.video;

    if (playerElement) {
        playerElement.style.display = "none";
    }

    document.getElementById("northliveFrame")?.remove();

    const iframe = document.createElement("iframe");
    iframe.id = "northliveFrame";
    iframe.title = "Lecteur TV en direct";
    iframe.src = url;
    iframe.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media";
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "no-referrer-when-downgrade";
    // Bloque les popups et redirections de pub (pas de allow-popups / allow-top-navigation)
    iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-presentation");
    iframe.style.cssText = `
        display:block; width:100%; height:100%;
        min-height:450px; border:0; background:#000;
    `;

    DOM.playerWrapper.appendChild(iframe);

    // Masque la preroll publicitaire du lecteur (6s)
    const overlay = document.createElement("div");
    overlay.className = "live-ad-overlay";
    overlay.innerHTML = "<span>Chargement du direct…</span>";
    DOM.playerWrapper.appendChild(overlay);
    overlay.addEventListener("click", () => overlay.remove());
    setTimeout(() => {
        overlay.classList.add("hide");
        setTimeout(() => overlay.remove(), 450);
    }, 6000);
}

async function playLiveChannel(channelRoute, name, server) {
    if (!(await ensureLiveAccess())) return;

    const route = String(channelRoute || "").trim().toLowerCase();
    const srvParam = String(server || "").trim();
    const srv = srvParam || (route.match(/-([bs])$/) || [])[1] || "";

    if (!route) {
        if (DOM.playerMessage) DOM.playerMessage.textContent = "Identifiant de chaîne introuvable.";
        return;
    }

    logActivity("chaîne live", name || route);
    STATE.currentLive = { route, name, server: srv };

    if (!CONFIG.NORTHLIVE_API_KEY) {
        if (DOM.playerMessage) DOM.playerMessage.textContent = "Clé API Northlive manquante.";
        return;
    }

    if (STATE.hls) { STATE.hls.destroy(); STATE.hls = null; }

    if (STATE.player) {
        try { STATE.player.pause(); STATE.player.reset(); } catch (_) {}
    }

    showElement(DOM.playerSection);
    if (DOM.playerTitle) DOM.playerTitle.textContent = `EN DIRECT : ${name || route.toUpperCase()}`;
    if (DOM.playerMessage) DOM.playerMessage.textContent = "Ouverture du lecteur Northlive…";

    DOM.playerSection?.scrollIntoView({ behavior: "smooth", block: "start" });

    const playerRoute = srvParam ? `tv/${route}/${srvParam}/player` : `tv/${route}/player`;

    try {
        const params = new URLSearchParams({ route: playerRoute });
        if (srvParam) params.set("server", srvParam);
        const r = await fetch(`/api/live?${params.toString()}`);
        const data = await r.json();
        if (!r.ok || !data.url) throw new Error(data.error || "Flux indisponible.");
        showLiveStream(data.url, data.direct);
        if (DOM.playerMessage) DOM.playerMessage.textContent = "";
    } catch (error) {
        console.error("[Northlive] Erreur lecteur :", error);
        if (DOM.playerMessage) {
            DOM.playerMessage.textContent = error.message || "Impossible de lire le direct.";
        }
    }
}

function handleDirectDeepLink() {
    const parts = location.pathname.split("/").filter(Boolean);
    if (parts[0] !== "direct" || parts.length < 2) return;
    const channelRoute = slugify(decodeURIComponent(parts[1])).toLowerCase();
    const server = parts[2] ? decodeURIComponent(parts[2]) : "";
    const ch = STATE.liveChannels.find(c => getLiveChannelRoute(c).toLowerCase() === channelRoute);
    const name = ch ? (ch.name || channelRoute) : channelRoute;
    playLiveChannel(channelRoute, name, server);
}

/* =========================================================
   ROUTING
========================================================= */

function buildSearchUrl(q) {
    return `/search/${encodeURIComponent(q.trim())}`;
}

function buildWatchUrl(title, season, episode) {
    const slug = slugify(title);
    if (season && episode) return `/watch/${slug}/s${season}/e${episode}`;
    if (season) return `/watch/${slug}/s${season}`;
    return `/watch/${slug}`;
}

function buildResumeUrl(title, season, episode) {
    const slug = slugify(title);
    if (season && episode) return `/resume/${slug}/s${season}&e${episode}`;
    if (season) return `/resume/${slug}/s${season}`;
    return `/resume/${slug}`;
}

function pushUrl(url) {
    if (location.pathname + location.search === url) return;
    history.pushState({ rayko: true }, "", url);
}

function parseRoute() {
    const path = decodeURIComponent(location.pathname);
    const parts = path.split("/").filter(Boolean);

    if (parts[0] === "search" && parts[1]) {
        return { type: "search", query: parts[1] };
    }

    if (parts[0] === "watch" && parts[1]) {
        const route = { type: "watch", slug: parts[1] };

        const sm = parts[2]?.match(/^s(\d+)$/i);
        if (sm) route.season = Number(sm[1]);

        const em = parts[3]?.match(/^e(\d+)$/i);
        if (em) route.episode = Number(em[1]);

        return route;
    }

    if (parts[0] === "resume" && parts[1]) {
        const route = { type: "resume", slug: parts[1] };

        const sm = parts[2]?.match(/^s(\d+)$/i);
        if (sm) route.season = Number(sm[1]);

        const em = parts[2]?.match(/^s(\d+)&e(\d+)$/i);
        if (em) {
            route.season = Number(em[1]);
            route.episode = Number(em[2]);
        }

        return route;
    }

    return { type: "home" };
}

function findMediaBySlug(slug) {
    return STATE.currentSearch.find(m => slugify(getMediaTitle(m)) === slug) || null;
}

async function applyRoute(route) {
    if (route.type === "search") {
        if (DOM.searchInput) DOM.searchInput.value = route.query;
        await searchMedia(route.query, { fromRoute: true });
        return;
    }

    if (route.type === "watch") {
        let media = findMediaBySlug(route.slug);

        if (!media) {
            const guess = route.slug.replace(/-/g, " ");
            await searchMedia(guess, { fromRoute: true });
            media = findMediaBySlug(route.slug);
        }

        if (!media) {
            setMessage("Contenu introuvable.");
            return;
        }

        await openMedia(media, { fromRoute: true });

        if (route.season) {
            await loadSeason(route.season);
            if (route.episode) {
                await playEpisode(route.season, route.episode, { fromRoute: true });
            }
        }
    }

    if (route.type === "resume") {
        const entry = getResumeEntries().find(e => e.slug === route.slug) ||
            getResumeEntries().find(e => e.key && e.key.startsWith(route.slug + ":"));

        if (!entry) {
            const guess = route.slug.replace(/-/g, " ");
            await searchMedia(guess, { fromRoute: true });
            const media = findMediaBySlug(route.slug);
            if (!media) {
                setMessage("Contenu introuvable.");
                return;
            }
            await openMedia(media, { fromRoute: true });
            if (route.season) {
                await loadSeason(route.season);
                if (route.episode) {
                    await playEpisode(route.season, route.episode, { fromRoute: true });
                }
            }
            return;
        }

        let media = findMediaBySlug(entry.slug);
        if (!media) {
            await searchMedia(entry.title, { fromRoute: true });
            media = findMediaBySlug(entry.slug);
        }

        if (!media) {
            setMessage("Contenu introuvable.");
            return;
        }

        await openMedia(media, { fromRoute: true });

        const trySeek = (attempt = 0) => {
            const player = STATE.player;
            if (!player) return;
            if (player.readyState() >= 1) {
                player.currentTime(entry.currentTime);
                player.play().catch(() => {});
            } else if (attempt < 30) {
                setTimeout(() => trySeek(attempt + 1), 300);
            }
        };

        if (route.season) {
            await loadSeason(route.season);
            if (route.episode) {
                await playEpisode(route.season, route.episode, { fromRoute: true });
                setTimeout(() => trySeek(), 500);
            }
        } else {
            await playMovie(STATE.currentSheet, { fromRoute: true });
            setTimeout(() => trySeek(), 500);
        }
    }
}

/* =========================================================
   API
========================================================= */

async function apiRequest(endpoint) {
    const res = await fetch(CONFIG.API_BASE + endpoint, {
        headers: { Accept: "application/json" }
    });

    if (!res.ok) throw new Error(`Erreur HTTP ${res.status}`);

    const json = await res.json();
    if (json?.type === "error") throw new Error(json.message || "Erreur API");

    return json;
}

function logActivity(type, detail) {
    try {
        const headers = { "Content-Type": "application/json" };
        const token = (typeof authToken === "function" && authToken()) || "";
        if (token) headers.Authorization = `Bearer ${token}`;
        fetch("/api/activity", {
            method: "POST",
            headers,
            body: JSON.stringify({ type, detail }),
            keepalive: true
        }).catch(() => {});
    } catch (_) {}
}

function setApiStatus(online, message = "") {
    const msg = message || (online ? "API connectée" : "API indisponible");
    const el = document.getElementById("apiStatusText");
    if (el) el.textContent = msg;
    DOM.apiIndicator?.classList.toggle("online", online);
    DOM.apiIndicator?.classList.toggle("offline", !online);
}

/* =========================================================
   RECHERCHE
========================================================= */

function extractSearchResults(response) {
    const data = getData(response);
    const items = data?.items;

    if (Array.isArray(items)) return items;
    if (Array.isArray(items?.movies?.items)) return items.movies.items;
    if (Array.isArray(items?.series?.items)) return items.series.items;
    if (Array.isArray(items?.results)) return items.results;
    if (Array.isArray(data?.results)) return data.results;
    if (Array.isArray(data?.medias)) return data.medias;
    if (items && getMediaId(items)) return [items];

    return [];
}

async function searchMedia(query, options = {}) {
    const requestId = ++STATE.searchRequestId;

    if (!query.trim()) {
        setMessage("Entre un titre.");
        return;
    }

    if (!options.fromRoute) logActivity("recherche", query.trim());

    // Depuis la page d'accueil, on bascule sur le catalogue pour afficher les résultats
    if (document.body.dataset.page === "home" && !options.fromRoute) {
        location.href = `/search/${encodeURIComponent(query.trim())}`;
        return;
    }

    setMessage("Recherche...");
    if (DOM.mediaGrid) DOM.mediaGrid.innerHTML = "";

    hideElement(DOM.detailSection);
    hideElement(DOM.playerSection);
    document.body.classList.remove("series-detail-open");

    if (!options.fromRoute) {
        pushUrl(buildSearchUrl(query));
    }

    try {
        const response = await apiRequest(CONFIG.ENDPOINTS.SEARCH(query));
        if (requestId !== STATE.searchRequestId) return;

        const results = extractSearchResults(response);
        STATE.currentSearch = results;

        renderSearchResults(results);
        setApiStatus(true);
        setMessage(results.length ? "" : "Aucun résultat.");
    } catch (error) {
        if (requestId !== STATE.searchRequestId) return;
        setMessage("Impossible de charger les résultats.");
        setApiStatus(false);
    }
}

function renderSearchResults(results) {
    if (!DOM.mediaGrid) return;

    DOM.mediaGrid.innerHTML = "";
    if (DOM.resultCount) DOM.resultCount.textContent = results.length;

    const msgEl = document.getElementById("catalogMessage");
    if (msgEl) msgEl.style.display = "none";

    results.forEach(media => {
        const id = getMediaId(media);
        if (!id) return;

        const title = getMediaTitle(media);
        const poster = getMediaPoster(media);
        const year = getMediaYear(media);
        const type = getMediaType(media);

        const card = document.createElement("article");
        card.className = "media-card";
        card.tabIndex = 0;

        card.innerHTML = `
            <div class="media-poster">
                ${poster
                    ? `<img src="${escapeHTML(poster)}" alt="${escapeHTML(title)}" loading="lazy">`
                    : `<div class="poster-placeholder">R</div>`}
                <span class="media-type">${type === "tv" ? "Série / Anime" : "Film"}</span>
            </div>
            <div class="media-card-info">
                <h3>${escapeHTML(title)}</h3>
                <span>${escapeHTML(year || "Date inconnue")}</span>
            </div>`;

        card.addEventListener("click", () => openMedia(media));
        DOM.mediaGrid.appendChild(card);
    });
}

/* =========================================================
   SHEET + DÉTAILS
========================================================= */

function extractSheet(response) {
    let data = response?.data ?? response;

    for (let i = 0; i < 4; i++) {
        if (!data || typeof data !== "object") break;

        if (Array.isArray(data)) { data = data[0]; continue; }
        if (data.items && !Array.isArray(data.items) && typeof data.items === "object") { data = data.items; continue; }
        if (data.media && typeof data.media === "object") { data = data.media; continue; }

        break;
    }

    return data;
}

async function openMedia(media, options = {}) {
    const id = getMediaId(media);
    if (!id) return;

    if (!options.fromRoute) logActivity("ouvre", getMediaTitle(media));

    if (!options.fromRoute) {
        pushUrl(buildWatchUrl(getMediaTitle(media)));
    }

    const requestId = ++STATE.sheetRequestId;

    STATE.seasonLoadId++;
    STATE.episodeRequestId++;

    STATE.currentMedia = media;
    STATE.currentSheet = null;
    STATE.currentSeason = 1;
    STATE.currentEpisode = 1;
    STATE.currentEpisodes = [];
    STATE.seasonNumbers = [];
    STATE.seasonCache.clear();
    STATE.isLoadingEpisode = false;

    hideElement(DOM.playerSection);
    showElement(DOM.detailSection);
    document.body.classList.remove("series-detail-open");

    if (DOM.detailContent) {
        DOM.detailContent.innerHTML = `
            <div class="detail-loading">
                <div class="loading-spinner"></div>
                <p>Chargement...</p>
            </div>`;
    }

    DOM.detailSection?.scrollIntoView({ behavior: "smooth", block: "start" });

    try {
        const response = await apiRequest(CONFIG.ENDPOINTS.SHEET(id));
        if (requestId !== STATE.sheetRequestId) return;

        const rawSheet = extractSheet(response);
        if (!rawSheet || typeof rawSheet !== "object") throw new Error("Réponse invalide.");

        const sheet = {
            ...media, ...rawSheet,
            id: rawSheet.id ?? id,
            type: rawSheet.type ?? media.type,
            title: rawSheet.title ?? media.title
        };

        STATE.currentSheet = sheet;
        document.body.classList.toggle("series-detail-open", getMediaType(sheet) === "tv");

        renderDetail(sheet);
        showElement(DOM.detailSection);

        if (getMediaType(sheet) === "tv") {
            await initializeSeries(sheet, requestId);
        }
    } catch (error) {
        if (requestId !== STATE.sheetRequestId) return;

        DOM.detailContent.innerHTML = `
            <div class="error-message">
                <h3>Erreur.</h3>
                <p>${escapeHTML(error.message)}</p>
            </div>`;

        showElement(DOM.detailSection);
    }
}

/* =========================================================
   SAISONS, ÉPISODES
========================================================= */

function getSeasonNumbers(sheet) {
    const found = new Set();

    const seasonData =
        sheet?.seasons ?? sheet?.season_list ?? sheet?.seasonList ??
        sheet?.available_seasons ?? sheet?.availableSeasons;

    if (typeof seasonData === "number" || (typeof seasonData === "string" && /^\d+$/.test(seasonData))) {
        const c = Number(seasonData);
        if (c > 0 && c < 100) for (let n = 1; n <= c; n++) found.add(n);
    }

    if (Array.isArray(seasonData)) {
        seasonData.forEach((season, index) => {
            let n = null;

            if (typeof season === "number") n = season;
            else if (typeof season === "string") {
                const m = season.match(/\d+/);
                if (m) n = Number(m[0]);
            } else if (season && typeof season === "object") {
                n = season.season_number ?? season.seasonNumber ?? season.number ?? season.season ?? null;
            }

            if (n !== null && Number(n) >= 0) found.add(Number(n));
            else if (seasonData.length) found.add(index + 1);
        });
    }

    const urls = Array.isArray(sheet?.urls) ? sheet.urls : [];

    urls.forEach(item => {
        const url = typeof item === "string" ? item : item?.url;
        if (url) {
            for (const match of String(url).matchAll(/\/S(\d+)\/E\d+/gi)) {
                found.add(Number(match[1]));
            }
        }
    });

    if (!found.size) {
        const c = Number(sheet?.season_count ?? sheet?.number_of_seasons ?? sheet?.numberOfSeasons ?? 0);
        if (c > 0 && c < 100) for (let n = 1; n <= c; n++) found.add(n);
    }

    return [...found].filter(n => Number.isInteger(n) && n >= 0).sort((a, b) => a - b);
}

function getSeasonCount(sheet) {
    return getSeasonNumbers(sheet).length;
}

async function initializeSeries(sheet, requestId) {
    const seasons = getSeasonNumbers(sheet);
    STATE.seasonNumbers = seasons;

    if (!seasons.length) {
        showSeasonError("Aucune saison détectée.");
        return;
    }

    renderSeasonSelector(seasons);
    if (requestId !== STATE.sheetRequestId) return;

    await loadSeason(seasons[0]);
}

function renderSeasonSelector(seasons) {
    const container = document.getElementById("seasonSelector");
    if (!container) return;

    container.innerHTML = `
        <div class="season-selector">
            <label for="seasonSelect">Choisir une saison</label>
            <select id="seasonSelect">
                ${seasons.map(n => `<option value="${n}">Saison ${n}</option>`).join("")}
            </select>
        </div>
        <div id="seasonEpisodes">
            <p class="loading-text">Chargement des épisodes...</p>
        </div>`;

    container.querySelector("#seasonSelect").addEventListener("change", ev => {
        loadSeason(Number(ev.target.value));
    });
}

function extractEpisodeArray(response) {
    const data = getData(response);

    const c = [
        data?.episodes, data?.items?.episodes, data?.items?.items,
        data?.items, data?.results, data?.data?.episodes,
        data?.data?.items, data?.season?.episodes
    ];

    for (const cand of c) {
        if (Array.isArray(cand)) return cand;
    }

    if (data && typeof data === "object") {
        for (const v of Object.values(data)) {
            if (Array.isArray(v) && v.some(i =>
                i && typeof i === "object" &&
                (i.episode || i.episode_number || i.episodeNumber || i.url)
            )) return v;
        }
    }

    return [];
}

function getEpisodeNumber(ep, index) {
    return Number(ep?.episode ?? ep?.episode_number ?? ep?.episodeNumber ?? ep?.number ?? index + 1);
}

function getEpisodeTitle(ep, index) {
    return ep?.title || ep?.name || ep?.episode_title || `Épisode ${getEpisodeNumber(ep, index)}`;
}

function getEpisodeOverview(ep) {
    return ep?.overview || ep?.description || ep?.synopsis || "";
}

function getEpisodePoster(ep) {
    return normalizeImageUrl(
        ep?._stillUrl || ep?.still_path || ep?.image ||
        ep?.thumbnail || ep?.poster_path || ep?.poster ||
        ep?.posterUrl || ep?.cover || ep?.coverUrl || ""
    );
}

function getEpisodesFromSheet(sheet, seasonNumber) {
    const urls = Array.isArray(sheet?.urls) ? sheet.urls : [];
    const found = [];

    urls.forEach(item => {
        const url = typeof item === "string" ? item : item?.url;
        if (!url) return;

        const m = String(url).match(/\/S(\d+)\/E(\d+)/i);
        if (!m) return;
        if (Number(m[1]) !== seasonNumber) return;

        found.push({ episode: Number(m[2]), title: `Épisode ${m[2]}`, url });
    });

    found.sort((a, b) => a.episode - b.episode);
    return found;
}

async function loadSeason(seasonNumber) {
    const id = getCurrentMediaId();
    const sheet = STATE.currentSheet;

    if (!id || !sheet) return;

    const loadId = ++STATE.seasonLoadId;
    STATE.currentSeason = seasonNumber;

    const container = document.getElementById("seasonEpisodes");
    if (container) {
        container.innerHTML = `
            <div class="season-loading">
                <div class="loading-spinner"></div>
                <p>Chargement saison ${seasonNumber}...</p>
            </div>`;
    }

    try {
        let episodes = STATE.seasonCache.get(seasonNumber);

        if (!episodes) {
            const response = await apiRequest(CONFIG.ENDPOINTS.SEASON(id, seasonNumber));
            if (loadId !== STATE.seasonLoadId) return;

            episodes = extractEpisodeArray(response);

            episodes = episodes.map((ep, i) => ({
                ...ep,
                episode: getEpisodeNumber(ep, i)
            }));

            episodes.sort((a, b) => a.episode - b.episode);

            if (!episodes.length) {
                episodes = getEpisodesFromSheet(sheet, seasonNumber);
            }

            if (episodes.some(ep => !getEpisodePoster(ep))) {
                const tmdbId = await resolveTmdbId(sheet);

                if (tmdbId) {
                    const stills = await fetchTmdbSeasonStills(tmdbId, seasonNumber);

                    episodes = episodes.map(ep => {
                        if (getEpisodePoster(ep)) return ep;
                        const still = stills.get(Number(ep.episode));
                        return still ? { ...ep, _stillUrl: still } : ep;
                    });
                }
            }

            STATE.seasonCache.set(seasonNumber, episodes);
        }

        if (loadId !== STATE.seasonLoadId) return;

        STATE.currentEpisodes = episodes;
        renderEpisodes(episodes, seasonNumber);
    } catch (error) {
        if (loadId !== STATE.seasonLoadId) return;

        const fallback = getEpisodesFromSheet(sheet, seasonNumber);
        STATE.currentEpisodes = fallback;

        if (fallback.length) {
            renderEpisodes(fallback, seasonNumber);
        } else if (container) {
            container.innerHTML = `<p class="error-message">Impossible de charger la saison ${seasonNumber}.</p>`;
        }
    }
}

function renderEpisodes(episodes, seasonNumber) {
    const container = document.getElementById("seasonEpisodes");
    if (!container) return;

    if (!episodes.length) {
        container.innerHTML = `<p class="empty-message">Aucun épisode.</p>`;
        return;
    }

    const seriesPoster = getMediaPoster(STATE.currentSheet);

    container.innerHTML = `
        <div class="episodes-header">
            <h3>Saison ${seasonNumber}</h3>
            <span>${episodes.length} épisodes</span>
        </div>
        <div class="episodes-list">
            ${episodes.map((ep, i) => {
                const n = getEpisodeNumber(ep, i);
                const title = getEpisodeTitle(ep, i);
                const ov = getEpisodeOverview(ep);
                const poster = getEpisodePoster(ep);

                const thumb = poster
                    ? `<img src="${escapeHTML(poster)}" alt="" loading="lazy">`
                    : seriesPoster
                        ? `<img src="${escapeHTML(seriesPoster)}" alt="" loading="lazy" style="object-fit:cover;filter:blur(6px) brightness(0.5);">`
                        : `<div class="episode-placeholder">▶</div>`;

                return `
                    <article class="episode-card">
                        <div class="episode-thumbnail">
                            ${thumb}
                            <span class="episode-number-badge">E${n}</span>
                        </div>
                        <div class="episode-info">
                            <h4>${n}. ${escapeHTML(title)}</h4>
                            ${ov ? `<p>${escapeHTML(ov)}</p>` : ""}
                        </div>
                        <button class="episode-play-button" data-episode="${n}" type="button">
                            ▶ Regarder
                        </button>
                    </article>`;
            }).join("")}
        </div>`;

    container.querySelectorAll("[data-episode]").forEach(btn => {
        btn.addEventListener("click", () => {
            playEpisode(seasonNumber, Number(btn.dataset.episode));
        });
    });
}

function showSeasonError(msg) {
    const c = document.getElementById("seasonEpisodes");
    if (c) c.innerHTML = `<p class="error-message">${escapeHTML(msg)}</p>`;
}

function renderDetail(sheet) {
    if (!DOM.detailContent) return;

    const title = getMediaTitle(sheet);
    const poster = getMediaPoster(sheet);
    const backdrop = getMediaBackdrop(sheet);
    const year = getMediaYear(sheet);
    const isSeries = getMediaType(sheet) === "tv";

    const overview = sheet?.overview || sheet?.synopsis || sheet?.description || "Aucun synopsis.";
    const cats = Array.isArray(sheet?.categories) ? sheet.categories : [];
    const runtime = formatDuration(sheet?.runtime);
    const sc = getSeasonCount(sheet);

    DOM.detailContent.innerHTML = `
        <div class="detail-backdrop" ${backdrop ? `style="background-image:url('${escapeHTML(backdrop)}')"` : ""}></div>
        <div class="detail-layout">
            <div class="detail-poster">
                ${poster ? `<img src="${escapeHTML(poster)}" alt="${escapeHTML(title)}">` : `<div class="poster-placeholder">R</div>`}
            </div>
            <div class="detail-information">
                <h1>${escapeHTML(title)}</h1>
                <div class="detail-meta">
                    ${year ? `<span>${escapeHTML(year)}</span>` : ""}
                    <span>${isSeries ? "Série / Anime" : "Film"}</span>
                    ${runtime ? `<span>${escapeHTML(runtime)}</span>` : ""}
                    ${isSeries && sc ? `<span>${sc} saisons</span>` : ""}
                </div>
                ${cats.length
                    ? `<div class="detail-categories">
                        ${cats.map(c => `<span>${escapeHTML(typeof c === "string" ? c : c?.name || c?.title || "")}</span>`).join("")}
                       </div>`
                    : ""}
                <h3>Synopsis</h3>
                <p class="detail-overview">${escapeHTML(overview)}</p>
                ${isSeries
                    ? `<div id="seasonSelector"><p>Préparation...</p></div>`
                    : `<button id="moviePlayButton" type="button">▶ Regarder le film</button>`}
            </div>
        </div>`;

    if (!isSeries) {
        document.getElementById("moviePlayButton")?.addEventListener("click", () => {
            playMovie(sheet);
        });
    }
}

/* =========================================================
   LECTEUR VIDEO.JS
========================================================= */

function initializePlayer() {
    if (STATE.player) return STATE.player;
    if (typeof videojs === "undefined" || !DOM.video) return null;

    STATE.player = videojs(DOM.video, {
        controls: true, autoplay: false, preload: "auto",
        fluid: true, responsive: true,
        playbackRates: [0.5, 0.75, 1, 1.25, 1.5, 2],
        controlBar: { pictureInPictureToggle: true, fullscreenToggle: true }
    });

    STATE.player.on("pause", () => {
        if (resumePauseTimer) clearTimeout(resumePauseTimer);
        resumePauseTimer = setTimeout(() => {
            STATE.activeResumeKey = null;
            const entries = getResumeEntries();
            const ent = entries.find(e => e.status === "active");
            if (ent) { ent.status = null; saveResumeEntries(entries); renderResumeGrid(); }
        }, 30000);
    });
    STATE.player.on("play", () => {
        if (resumePauseTimer) { clearTimeout(resumePauseTimer); resumePauseTimer = null; }
    });

    const controlBar = STATE.player.controlBar.el();
    const nextBtn = document.createElement("button");
    nextBtn.id = "vjs-next-episode";
    nextBtn.type = "button";
    nextBtn.className = "vjs-control vjs-button vjs-next-episode-control";
    nextBtn.innerHTML = "<span class=\"vjs-control-text\">Épisode Suivant</span><span class=\"vjs-next-episode-icon\"><svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"currentColor\" aria-hidden=\"true\"><path d=\"M6 5v14l9-7-9-7zm10 0h2v14h-2z\"/></svg></span>";
    nextBtn.setAttribute("aria-label", "Épisode Suivant");
    nextBtn.style.display = "none";
    nextBtn.addEventListener("click", () => navigateEpisode(1));
    controlBar.appendChild(nextBtn);

    return STATE.player;
}

function isAuthorizedMediaUrl(url) {
    try {
        const u = new URL(url);
        return u.protocol === "https:" && CONFIG.AUTHORIZED_MEDIA_HOSTS.includes(u.hostname);
    } catch {
        return false;
    }
}

function getStreamUrl(response) {
    const data = getData(response);

    const sources = [
        ...(Array.isArray(data?.sources) ? data.sources : []),
        ...(Array.isArray(data?.items?.sources) ? data.items.sources : []),
        ...(Array.isArray(data?.items) ? data.items : [])
    ];

    const src = sources.find(i => {
        const u = typeof i === "string" ? i : i?.stream_url || i?.url;
        return u && isAuthorizedMediaUrl(u);
    });

    if (src) return typeof src === "string" ? src : src.stream_url || src.url;

    const direct = data?.stream_url || data?.url || data?.items?.stream_url || data?.items?.url;
    return direct && isAuthorizedMediaUrl(direct) ? direct : "";
}

function openPlayer(title) {
    clearLiveIframe();
    showElement(DOM.playerSection);

    if (DOM.playerTitle) DOM.playerTitle.textContent = title;
    if (DOM.playerMessage) DOM.playerMessage.textContent = "Préparation...";

    ensureDownloadPanel();

    DOM.playerSection?.scrollIntoView({ behavior: "smooth", block: "start" });
    startResumeTick();
    updateNextEpisodeTopButton();
}

function updateNextEpisodeTopButton() {
    const btn = document.getElementById("nextEpisodeTopButton");
    const vjsBtn = document.getElementById("vjs-next-episode");
    const isSeries = getMediaType(STATE.currentSheet || {}) === "tv";
    if (!isSeries || !STATE.currentSeason || !STATE.currentEpisodes.length) {
        if (btn) btn.hidden = true;
        if (vjsBtn) vjsBtn.style.display = "none";
        return;
    }

    const nums = STATE.currentEpisodes.map((e, i) => getEpisodeNumber(e, i)).sort((a, b) => a - b);
    const idx = nums.indexOf(STATE.currentEpisode);

    let nextNum = null;
    if (idx !== -1 && idx < nums.length - 1) {
        nextNum = nums[idx + 1];
    } else {
        const seasons = STATE.seasonNumbers;
        const nextS = seasons[seasons.indexOf(STATE.currentSeason) + 1];
        if (nextS !== undefined) {
            nextNum = 1;
        }
    }

    if (nextNum === null) {
        if (btn) btn.hidden = true;
        if (vjsBtn) vjsBtn.style.display = "none";
        return;
    }

    const label = `Épisode Suivant (S${STATE.currentSeason}E${nextNum})`;
    if (btn) {
        btn.textContent = `▶ ${label}`;
        btn.hidden = false;
    }
    if (vjsBtn) {
        vjsBtn.querySelector(".vjs-control-text").textContent = label;
        vjsBtn.style.display = "";
    }
}

function setPlayerSource(url) {
    const isMobile = /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    if (isMobile) {
        if (!isAuthorizedMediaUrl(url)) {
            if (DOM.playerMessage) DOM.playerMessage.textContent = "Source non autorisée.";
            return;
        }
        const video = DOM.video;
        if (video) {
            video.src = url;
            video.load();
            video.play().catch(() => {
                if (DOM.playerMessage) DOM.playerMessage.textContent = "Clique sur Lecture.";
            });
        }
        if (DOM.playerMessage) DOM.playerMessage.textContent = "";
        return;
    }

    const player = initializePlayer();
    if (!player) return;

    if (!isAuthorizedMediaUrl(url)) {
        if (DOM.playerMessage) DOM.playerMessage.textContent = "Source non autorisée.";
        return;
    }

    const isHLS = /\.m3u8($|\?)/i.test(url);

    player.src({ src: url, type: isHLS ? "application/x-mpegURL" : "video/mp4" });

    player.ready(() => {
        player.play().catch(() => {
            if (DOM.playerMessage) DOM.playerMessage.textContent = "Clique sur Lecture.";
        });
    });

    if (DOM.playerMessage) DOM.playerMessage.textContent = "";
}

/* =========================================================
   TÉLÉCHARGEMENTS (conversion serveur FFmpeg, puis envoi client)
========================================================= */

async function fetchEpisodeStream(season, episode) {
    const id = getCurrentMediaId();
    if (!id) throw new Error("Fiche introuvable.");

    const r = await apiRequest(CONFIG.ENDPOINTS.EPISODE(id, season, episode));
    const url = getStreamUrl(r);

    if (!url) throw new Error(`Aucune source pour S${season}E${episode}.`);
    return url;
}

function safeDownloadName(v) {
    return String(v || "rayko-stream")
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9._-]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 100) || "rayko-stream";
}

function ensureDownloadPanel() {
    if (document.getElementById("downloadPanel")) return;

    const panel = document.createElement("section");
    panel.id = "downloadPanel";
    panel.className = "download-panel";

    panel.innerHTML = `
        <div class="download-actions">
            <button type="button" id="downloadCurrentButton" class="download-button">
                ⬇ Télécharger cet épisode
            </button>
            <button type="button" id="downloadRangeToggle" class="download-button secondary">
                ▤ Plusieurs épisodes
            </button>
        </div>
        <div id="downloadRangeBox" class="download-range-box" hidden>
            <div class="download-range-fields">
                <label>Début <input id="downloadStartEpisode" type="number" min="1" value="1"></label>
                <label>Fin <input id="downloadEndEpisode" type="number" min="1" value="12"></label>
            </div>
            <button type="button" id="downloadRangeStart" class="download-button">▶ Commencer</button>
        </div>
        <div id="downloadProgressBox" class="download-progress-box" hidden>
            <div class="download-progress-heading">
                <strong id="downloadProgressTitle">Préparation...</strong>
                <span id="downloadProgressPercent">0 %</span>
            </div>
            <div class="download-progress-track">
                <div id="downloadProgressFill" class="download-progress-fill"></div>
            </div>
            <p id="downloadProgressMessage" aria-live="polite">En attente</p>
            <div class="download-progress-buttons">
                <button type="button" id="downloadCancelButton" class="download-cancel-button">Annuler</button>
            </div>
        </div>`;

    const nav = document.getElementById("episodeNavigation");
    if (nav) nav.insertAdjacentElement("afterend", panel);
    else DOM.playerSection?.appendChild(panel);

    document.getElementById("downloadCurrentButton")?.addEventListener("click", () => {
        downloadEpisodes([{ season: STATE.currentSeason, episode: STATE.currentEpisode }]);
    });

    document.getElementById("downloadRangeToggle")?.addEventListener("click", () => {
        const box = document.getElementById("downloadRangeBox");
        box.hidden = !box.hidden;
        const nums = STATE.currentEpisodes.map((i, idx) => getEpisodeNumber(i, idx)).sort((a, b) => a - b);
        if (nums.length) {
            document.getElementById("downloadStartEpisode").value = nums[0];
            document.getElementById("downloadEndEpisode").value = nums[nums.length - 1];
        }
    });

    document.getElementById("downloadRangeStart")?.addEventListener("click", () => {
        const s = Number(document.getElementById("downloadStartEpisode").value);
        const e = Number(document.getElementById("downloadEndEpisode").value);
        const avail = STATE.currentEpisodes.map((i, idx) => getEpisodeNumber(i, idx)).sort((a, b) => a - b);

        if (!Number.isInteger(s) || !Number.isInteger(e) || s < 0 || e < s) {
            alert("Numéros invalides.");
            return;
        }

        const sel = avail.filter(n => n >= s && n <= e);
        if (!sel.length) { alert("Aucun épisode."); return; }

        downloadEpisodes(sel.map(ep => ({ season: STATE.currentSeason, episode: ep })));
    });

    document.getElementById("downloadCancelButton")?.addEventListener("click", () => {
        STATE.downloadCancelled = true;
        if (STATE.downloadJob) {
            fetch(`/api/download/${encodeURIComponent(STATE.downloadJob)}`, { method: "DELETE" }).catch(() => {});
        }
        setDownloadProgress(0, "Annulation", "Annulé.");
    });
}

function setDownloadProgress(p, title, msg) {
    const box = document.getElementById("downloadProgressBox");
    if (!box) return;

    box.hidden = false;
    const v = Math.max(0, Math.min(100, Number(p) || 0));

    document.getElementById("downloadProgressFill").style.width = `${v}%`;
    document.getElementById("downloadProgressPercent").textContent = `${Math.round(v)} %`;
    document.getElementById("downloadProgressTitle").textContent = title;
    document.getElementById("downloadProgressMessage").textContent = msg;
}

async function downloadOneEpisode(season, episode, index, total) {
    const url = await fetchEpisodeStream(season, episode);
    if (STATE.downloadCancelled) throw new Error("Annulé.");

    const mediaTitle = safeDownloadName(getMediaTitle(STATE.currentSheet));
    const filename = `${mediaTitle}_S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}.mp4`;

    const r = await fetch("/api/download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, filename })
    });

    if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        throw new Error(e.error || `Erreur ${r.status}.`);
    }

    const { id } = await r.json();
    STATE.downloadJob = id;

    let status;
    while (!STATE.downloadCancelled) {
        const sr = await fetch(`/api/download/${encodeURIComponent(id)}/status`);
        if (!sr.ok) throw new Error("Statut indisponible.");

        status = await sr.json();
        const cur = Number(status.percent) || 0;
        const global = ((index + cur / 100) / total) * 100;

        setDownloadProgress(
            global,
            `Épisode ${index + 1}/${total} — S${season}E${episode}`,
            status.message || (status.state === "done" ? "Terminé." : "Conversion…")
        );

        if (status.state === "error") throw new Error(status.error || "Échec.");
        if (status.state === "done") break;

        await new Promise(resolve => setTimeout(resolve, 700));
    }

    if (STATE.downloadCancelled) {
        await fetch(`/api/download/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
        throw new Error("Annulé.");
    }

    const fr = await fetch(`/api/download/${encodeURIComponent(id)}/file`);
    if (!fr.ok) throw new Error("Fichier indisponible.");

    const blob = await fr.blob();
    const url2 = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url2;
    a.download = filename;

    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url2), 30000);
    STATE.downloadJob = null;
}

async function downloadEpisodes(queue) {
    if (STATE.downloadJob) {
        alert("Téléchargement en cours.");
        return;
    }

    STATE.downloadCancelled = false;
    ensureDownloadPanel();

    const total = queue.length;

    try {
        for (let i = 0; i < total; i++) {
            if (STATE.downloadCancelled) break;
            await downloadOneEpisode(queue[i].season, queue[i].episode, i, total);
        }

        if (!STATE.downloadCancelled) {
            setDownloadProgress(100, "Terminé", `${total} épisode(s) téléchargé(s).`);
        }
    } catch (err) {
        setDownloadProgress(0, "Interrompu", err.message);
    } finally {
        STATE.downloadJob = null;
    }
}

/* =========================================================
   LECTURE FILM
========================================================= */

async function playMovie(sheet, options = {}) {
    if (!options.fromRoute) {
        pushUrl(buildWatchUrl(getMediaTitle(sheet)));
    }

    openPlayer(getMediaTitle(sheet));

    try {
        const urls = Array.isArray(sheet.urls) ? sheet.urls : [];
        const src = urls.find(i => {
            const u = typeof i === "string" ? i : i?.url;
            return u && isAuthorizedMediaUrl(u);
        });

        if (src) {
            setPlayerSource(typeof src === "string" ? src : src.url);
            return;
        }

        if (DOM.playerMessage) DOM.playerMessage.textContent = "Aucune source.";
    } catch {
        if (DOM.playerMessage) DOM.playerMessage.textContent = "Erreur.";
    }
}

/* =========================================================
   LECTURE ÉPISODE
========================================================= */

async function playEpisode(seasonNumber, episodeNumber, options = {}) {
    const id = getCurrentMediaId();
    if (!id || STATE.isLoadingEpisode) return;

    const requestId = ++STATE.episodeRequestId;

    STATE.isLoadingEpisode = true;
    STATE.currentSeason = seasonNumber;
    STATE.currentEpisode = episodeNumber;

    if (!options.fromRoute) {
        pushUrl(buildWatchUrl(getMediaTitle(STATE.currentSheet), seasonNumber, episodeNumber));
    }

    const ep = STATE.currentEpisodes.find((i, idx) => getEpisodeNumber(i, idx) === episodeNumber);
    const title = ep ? getEpisodeTitle(ep, 0) : `Épisode ${episodeNumber}`;

    if (!options.fromRoute) logActivity("lecture", `${getMediaTitle(STATE.currentSheet)} S${seasonNumber}E${episodeNumber}`);

    openPlayer(`${getMediaTitle(STATE.currentSheet)} — Saison ${seasonNumber}, ${title}`);

    try {
        const r = await apiRequest(CONFIG.ENDPOINTS.EPISODE(id, seasonNumber, episodeNumber));
        if (requestId !== STATE.episodeRequestId) return;

        const url = getStreamUrl(r);
        if (!url) throw new Error("Aucune source.");

        setPlayerSource(url);
        renderEpisodeNavigation();
    } catch {
        if (requestId !== STATE.episodeRequestId) return;
        if (DOM.playerMessage) DOM.playerMessage.textContent = "Impossible de récupérer cet épisode.";
    } finally {
        if (requestId === STATE.episodeRequestId) {
            STATE.isLoadingEpisode = false;
            updateNextEpisodeTopButton();
        }
    }
}

/* =========================================================
   NAVIGATION ENTRE ÉPISODES
========================================================= */

async function navigateEpisode(direction) {
    const seasons = STATE.seasonNumbers;
    const cs = STATE.currentSeason;
    const ce = STATE.currentEpisode;

    const nums = STATE.currentEpisodes.map((e, i) => getEpisodeNumber(e, i)).sort((a, b) => a - b);
    const idx = nums.indexOf(ce);

    if (direction > 0) {
        if (idx !== -1 && idx < nums.length - 1) {
            await playEpisode(cs, nums[idx + 1]);
            return;
        }

        const nextS = seasons[seasons.indexOf(cs) + 1];
        if (nextS !== undefined) {
            await loadSeason(nextS);
            const nn = STATE.currentEpisodes.map((e, i) => getEpisodeNumber(e, i)).sort((a, b) => a - b);
            if (nn.length) await playEpisode(nextS, nn[0]);
        }
    } else {
        if (idx > 0) {
            await playEpisode(cs, nums[idx - 1]);
            return;
        }

        const prevS = seasons[seasons.indexOf(cs) - 1];
        if (prevS !== undefined) {
            await loadSeason(prevS);
            const pn = STATE.currentEpisodes.map((e, i) => getEpisodeNumber(e, i)).sort((a, b) => a - b);
            if (pn.length) await playEpisode(prevS, pn[pn.length - 1]);
        }
    }
}

function renderEpisodeNavigation() {
    let nav = document.getElementById("episodeNavigation");

    if (!nav) {
        nav = document.createElement("div");
        nav.id = "episodeNavigation";
        nav.className = "episode-navigation";
        DOM.playerSection?.appendChild(nav);
    }

    nav.innerHTML = `
        <button id="previousEpisodeButton" type="button">◀ Précédent</button>
        <span>Saison ${STATE.currentSeason} · Épisode ${STATE.currentEpisode}</span>
        <button id="nextEpisodeButton" type="button">Suivant ▶</button>`;

    document.getElementById("previousEpisodeButton")?.addEventListener("click", () => navigateEpisode(-1));
    document.getElementById("nextEpisodeButton")?.addEventListener("click", () => navigateEpisode(1));

    ensureDownloadPanel();
}

/* =========================================================
   RACCOURCIS CLAVIER
========================================================= */

function setupKeyboardControls() {
    document.addEventListener("keydown", ev => {
        const t = ev.target;

        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) {
            return;
        }

        const p = STATE.player;

        if (ev.key.toLowerCase() === "f" && document.getElementById("liveVideo")) {
            ev.preventDefault();
            if (document.fullscreenElement) document.exitFullscreen?.();
            else DOM.playerWrapper?.requestFullscreen?.();
            return;
        }

        if (!p || !DOM.playerSection || DOM.playerSection.hidden) return;

        if (ev.key.toLowerCase() === "f") {
            ev.preventDefault();
            p.isFullscreen() ? p.exitFullscreen() : p.requestFullscreen();
            return;
        }

        if (ev.key === "ArrowRight") {
            ev.preventDefault();
            p.currentTime(Math.min(p.duration() || Infinity, p.currentTime() + CONFIG.SEEK_SECONDS));
            return;
        }

        if (ev.key === "ArrowLeft") {
            ev.preventDefault();
            p.currentTime(Math.max(0, p.currentTime() - CONFIG.SEEK_SECONDS));
            return;
        }

        if (ev.code === "Space") {
            ev.preventDefault();
            p.paused() ? p.play().catch(() => {}) : p.pause();
        }
    });
}

/* =========================================================
   FERMETURE DU LECTEUR
========================================================= */

function closePlayer() {
    clearLiveIframe();

    if (STATE.hls) { STATE.hls.destroy(); STATE.hls = null; }
    if (STATE.player) { STATE.player.pause(); STATE.player.reset(); }

    stopResumeTick();
    hideElement(DOM.playerSection);
}

function showCatalog() {
    clearLiveIframe();

    STATE.sheetRequestId++;
    STATE.seasonLoadId++;
    STATE.episodeRequestId++;

    stopResumeTick();

    hideElement(DOM.detailSection);
    hideElement(DOM.playerSection);
    document.body.classList.remove("series-detail-open");

    if (location.pathname !== "/") {
        history.pushState({ rayko: true }, "", "/");
    }

    DOM.mediaGrid?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* =========================================================
   VÉRIFICATION API
========================================================= */

async function checkAPI() {
    try {
        await apiRequest(CONFIG.ENDPOINTS.SEARCH("test"));
        setApiStatus(true);
    } catch {
        setApiStatus(false);
    }
}

/* =========================================================
   INITIALISATION PRINCIPALE
========================================================= */

async function initializeRaykoStream() {
    const page = document.body?.dataset?.page || "home";

    logActivity("page", location.pathname);
    window.addEventListener("popstate", () => logActivity("navigation", location.pathname));

    // Heartbeat : garde le serveur eveille (toutes les 10s)
    setInterval(() => { fetch("/api/ping", { cache: "no-store" }).catch(() => {}); }, 10000);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) fetch("/api/ping", { cache: "no-store" }).catch(() => {});
    });

    // Comptes / auth
    injectAuthUI();
    refreshAuth().then(async () => {
        loadResumeFromServer();
        const params = new URLSearchParams(location.search);
        if (params.get("payment") === "success") {
            const orderId = params.get("token") || params.get("order_id");
            if (orderId) {
                try {
                    const r = await fetch("/api/payment/verify?order_id=" + encodeURIComponent(orderId), { headers: authHeaders() });
                    const d = await r.json();
                    if (d.paid) alert("Merci d'avoir payé ! Votre accès VIP est activé. Rechargez la page.");
                    else alert("Paiement en cours de vérification par Rayko.");
                } catch (_) {}
                await refreshAuth();
            }
            history.replaceState({}, "", location.pathname);
        }
    });
    document.addEventListener("click", ev => {
        if (ev.target.closest("[data-close]")) closeModal();
    });

    // 0. Migration des anciennes entrées de resume
    migrateResumeEntries();

    // 1. Toggle flou miniatures
    initializeBlurToggle();

    // 2. Reprendre la lecture (seulement sur home)
    if (page === "home") {
        loadTop10();
        renderResumeGrid();
        // Rafraîchir l'affichage du temps toutes les secondes (seulement si données changent)
        let lastResumeHash = null;
        setInterval(() => {
            const entries = getResumeEntries();
            const hash = JSON.stringify(entries);
            if (hash !== lastResumeHash) {
                lastResumeHash = hash;
                renderResumeGrid();
            }
        }, 1000);
        setInterval(() => {
            if (STATE.auth && STATE.auth.authenticated && !STATE.player?.playing?.()) loadResumeFromServer();
        }, 5000);
        document.getElementById("resumeClearAll")?.addEventListener("click", () => {
            if (confirm("Effacer tout l'historique de lecture ?")) clearAllResume();
        });
        document.getElementById("resumeReload")?.addEventListener("click", () => {
            const btn = document.getElementById("resumeReload");
            const original = btn.textContent;
            btn.textContent = "Rechargé !";
            setTimeout(() => { btn.textContent = original; }, 1000);

            if (STATE.player && STATE.currentSheet) {
                const current = Number(STATE.player.currentTime()) || 0;
                const duration = Number(STATE.player.duration()) || 0;
                const sheet = STATE.currentSheet;
                const mediaId = getMediaId(sheet);
                const key = mediaId ? makeResumeKey(mediaId, (getMediaType(sheet) === "tv" && STATE.currentSeason && STATE.currentEpisode) ? "tv" : "movie") : null;
                // Ne mettre à jour que si l'entrée existe déjà (ne pas recréer une entrée supprimée)
                if (key && getResumeEntries().some(e => e.key === key) && duration && current >= 2) {
                    const isEpisode = getMediaType(sheet) === "tv" && STATE.currentSeason && STATE.currentEpisode;
                    const poster = isEpisode
                        ? (STATE.currentEpisodes.find(e => Number(e.episode) === Number(STATE.currentEpisode))?._stillUrl || getMediaPoster(sheet))
                        : getMediaPoster(sheet);
                    upsertResumeEntry({
                        mediaId,
                        slug: slugify(getMediaTitle(sheet)),
                        title: getMediaTitle(sheet),
                        poster,
                        season: isEpisode ? STATE.currentSeason : null,
                        episode: isEpisode ? STATE.currentEpisode : null,
                        currentTime: current,
                        duration,
                        percent: (current / duration) * 100
                    }, true);
                }
            }
            renderResumeGrid();
        });
        document.addEventListener("click", () => {
            document.querySelectorAll(".resume-menu.open").forEach(m => m.classList.remove("open"));
        });
    }

    // 3. Explorateur (accueil + catalogue)
    if (page === "catalog" || page === "home") {
        initializeExplorer();
    }

    // 4. Live TV (seulement sur direct)
    if (page === "direct") {
        loadLiveTV().then(handleDirectDeepLink);
        document.getElementById("liveSearchInput")?.addEventListener("input", () => { STATE.livePage = 1; renderLiveGrid(); });
    }

    // 5. Recherche (toutes les pages)
    if (DOM.searchForm) {
        DOM.searchForm.addEventListener("submit", ev => {
            ev.preventDefault();
            searchMedia(DOM.searchInput?.value || "");
        });
    }

    // Journal global : toutes les interactions visibles
    document.addEventListener("click", ev => {
        const el = ev.target.closest("button, a, .media-card, .live-card, .resume-card, [role='button']");
        if (!el || el.closest(".resume-menu")) return;
        const label = (el.getAttribute("aria-label") || el.textContent || "")
            .replace(/\s+/g, " ").trim().slice(0, 80);
        logActivity("clic", label || el.tagName.toLowerCase());
    }, true);

    // 6. Navigation menu (liens inter-pages)
    document.getElementById("homeNav")?.addEventListener("click", ev => {
        ev.preventDefault();
        location.href = "/";
    });

    document.getElementById("catalogNav")?.addEventListener("click", ev => {
        ev.preventDefault();
        location.href = "/catalog";
    });

    document.getElementById("liveNav")?.addEventListener("click", ev => {
        ev.preventDefault();
        location.href = "/direct";
    });

    DOM.closePlayerButton?.addEventListener("click", closePlayer);
    document.getElementById("nextEpisodeTopButton")?.addEventListener("click", () => {
        navigateEpisode(1);
    });

    document.getElementById("backToCatalog")?.addEventListener("click", ev => {
        ev.preventDefault();
        location.href = "/catalog";
    });

    document.getElementById("homeButton")?.addEventListener("click", ev => {
        ev.preventDefault();
        location.href = "/";
    });

    // 7. Masquer les sections détails/lecteur
    if (DOM.detailSection?.hasAttribute("hidden")) hideElement(DOM.detailSection);
    if (DOM.playerSection?.hasAttribute("hidden")) hideElement(DOM.playerSection);

    // 8. Clavier et API
    setupKeyboardControls();
    checkAPI();

    // 9. Routing
    window.addEventListener("popstate", async () => {
        stopResumeTick();
        await applyRoute(parseRoute());
    });

    const initialRoute = parseRoute();
    if (initialRoute.type !== "home") {
        await applyRoute(initialRoute);
    }
}

/* =========================================================
   COMPTES / AUTH / RÔLES / ADMIN
========================================================= */

STATE.auth = null;

function authToken() { return localStorage.getItem("rayko_token") || ""; }
function setAuthToken(t) { if (t) localStorage.setItem("rayko_token", t); else localStorage.removeItem("rayko_token"); }
function authHeaders() { const t = authToken(); return t ? { Authorization: `Bearer ${t}` } : {}; }

async function refreshAuth() {
    const token = authToken();
    try {
        const r = await fetch("/api/auth/me", { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        const d = await r.json();
        STATE.auth = { token, authenticated: !!d.authenticated, username: d.username || null, role: d.role || "member" };
    } catch (_) {
        STATE.auth = { token, authenticated: false, username: null, role: "member" };
    }
    updateAccountButton();
    return STATE.auth;
}

async function ensureLiveAccess() {
    if (!STATE.auth) await refreshAuth();
    if (STATE.auth && (STATE.auth.role === "vip" || STATE.auth.role === "admin" || STATE.auth.paid)) return true;
    showPaymentModal();
    return false;
}

function injectAuthUI() {
    if (document.getElementById("accountButton")) return;
    const right = document.querySelector(".header-right");
    if (!right) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "accountButton";
    btn.className = "account-button";
    btn.innerHTML = '<span class="account-avatar">R</span><span class="account-label">Connexion</span>';
    btn.addEventListener("click", openAccountModal);
    right.insertBefore(btn, right.firstChild);
}

function updateAccountButton() {
    const btn = document.getElementById("accountButton");
    if (!btn) return;
    const a = STATE.auth;
    const label = btn.querySelector(".account-label");
    const av = btn.querySelector(".account-avatar");
    if (a && a.authenticated) {
        if (label) label.textContent = a.username || "Compte";
        if (av) av.textContent = (a.username || "R").charAt(0).toUpperCase();
        btn.classList.toggle("is-admin", a.role === "admin");
    } else {
        if (label) label.textContent = "Connexion";
        if (av) av.textContent = "R";
        btn.classList.remove("is-admin");
    }
}

function closeModal() { document.getElementById("raykoModalOverlay")?.remove(); }

function openModal(html) {
    closeModal();
    const overlay = document.createElement("div");
    overlay.id = "raykoModalOverlay";
    overlay.className = "modal-overlay";
    overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
    overlay.addEventListener("click", e => { if (e.target === overlay) closeModal(); });
    document.body.appendChild(overlay);
    return overlay;
}

function openAccountModal() {
    const a = STATE.auth;
    if (a && a.authenticated) {
        const adminBtn = a.role === "admin" ? '<button type="button" class="modal-btn primary" id="openAdminPanel">🛠️ Panneau Admin</button>' : "";
        const vipBadge = a.role === "vip" ? '<span class="role-badge vip">VIP</span>' : a.role === "admin" ? '<span class="role-badge admin">ADMIN</span>' : '<span class="role-badge member">Membre</span>';
        openModal(`
            <div class="modal-head">
                <h3>Mon compte</h3>
                <button type="button" class="modal-close" data-close>✕</button>
            </div>
            <div class="modal-body">
                <p class="account-line"><strong>${escapeHTML(a.username || "")}</strong> ${vipBadge}</p>
                <div class="modal-actions">
                    ${adminBtn}
                    <button type="button" class="modal-btn" id="logoutButton">Se déconnecter</button>
                </div>
            </div>`);
        document.getElementById("logoutButton")?.addEventListener("click", doLogout);
        document.getElementById("openAdminPanel")?.addEventListener("click", openAdminPanel);
        return;
    }
    openModal(`
        <div class="modal-head">
            <h3>Connexion</h3>
            <button type="button" class="modal-close" data-close>✕</button>
        </div>
        <div class="modal-body">
            <div class="auth-tabs">
                <button type="button" class="auth-tab active" data-tab="login">Se connecter</button>
                <button type="button" class="auth-tab" data-tab="register">Créer un compte</button>
            </div>
            <form id="authForm" class="auth-form">
                <label>Nom d'utilisateur
                    <input type="text" id="authUsername" autocomplete="username" required minlength="3" maxlength="20" placeholder="Ton pseudo">
                </label>
                <label>Mot de passe
                    <input type="password" id="authPassword" autocomplete="current-password" required minlength="4" placeholder="Ton mot de passe">
                </label>
                <p class="auth-error" id="authError"></p>
                <button type="submit" class="modal-btn primary" id="authSubmit">Se connecter</button>
            </form>
        </div>`);
    let mode = "login";
    const tabs = document.querySelectorAll(".auth-tab");
    tabs.forEach(t => t.addEventListener("click", () => {
        mode = t.dataset.tab;
        tabs.forEach(x => x.classList.toggle("active", x === t));
        const btn = document.getElementById("authSubmit");
        if (btn) btn.textContent = mode === "login" ? "Se connecter" : "Créer un compte";
        const err = document.getElementById("authError"); if (err) err.textContent = "";
    }));
    document.getElementById("authForm")?.addEventListener("submit", async ev => {
        ev.preventDefault();
        const username = document.getElementById("authUsername").value.trim();
        const password = document.getElementById("authPassword").value;
        const errEl = document.getElementById("authError");
        if (errEl) errEl.textContent = "";
        try {
            const r = await fetch(`/api/auth/${mode}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ username, password })
            });
            const d = await r.json();
            if (!r.ok) { if (errEl) errEl.textContent = d.error || "Erreur."; return; }
            setAuthToken(d.token);
            await refreshAuth();
            await loadResumeFromServer();
            closeModal();
        } catch (_) { if (errEl) errEl.textContent = "Serveur indisponible."; }
    });
}

async function doLogout() {
    try { await fetch("/api/auth/logout", { method: "POST", headers: authHeaders() }); } catch (_) {}
    setAuthToken("");
    STATE.auth = { authenticated: false, username: null, role: "member" };
    updateAccountButton();
    closeModal();
}

async function startPayment() {
    try {
        const r = await fetch("/api/payment/checkout", { method: "POST", headers: authHeaders() });
        const d = await r.json();
        if (!r.ok) { alert(d.error || "Erreur"); return; }
        if (d.alreadyPaid) { await refreshAuth(); closeModal(); return; }
        if (d.url) window.location.href = d.url;
    } catch (e) { alert("Erreur réseau."); }
}

function showPaymentModal() {
    openModal(`
        <div class="modal-head">
            <h3>Accès VIP requis</h3>
            <button type="button" class="modal-close" data-close>✕</button>
        </div>
        <div class="modal-body">
            <p class="pay-text">Il faut payer <strong>2€</strong> pour accéder au flux en direct (à vie).</p>
            <p class="pay-sub">Les membres VIP et les admins ont un accès illimité au direct.</p>
            <div class="modal-actions">
                <button type="button" class="modal-btn primary" id="payButton">Payer 2€ avec PayPal</button>
                <button type="button" class="modal-btn" id="paidButton" style="display:none">J'ai payé</button>
                <button type="button" class="modal-btn" data-close>Annuler</button>
            </div>`);
    document.getElementById("payButton")?.addEventListener("click", () => { window.open("https://paypal.me/itzrvyko/2EUR", "_blank"); document.getElementById("paidButton").style.display = ""; });
    document.getElementById("paidButton")?.addEventListener("click", async () => {
        try { await fetch("/api/payment/notify", { method: "POST", headers: authHeaders() }); } catch (_) {}
        alert("Merci d'avoir payé, Rayko va vérifier l'achat et vous mettre (ou pas) l'accès au flux en direct.");
    });
}

async function openAdminPanel() {
    let users = [];
    try {
        const r = await fetch("/api/admin/users", { headers: authHeaders() });
        const d = await r.json();
        if (!r.ok) { openModal(`<div class="modal-head"><h3>Accès refusé</h3><button class="modal-close" data-close>✕</button></div><div class="modal-body"><p>${escapeHTML(d.error || "")}</p></div>`); return; }
        users = d.users || [];
    } catch (_) { users = []; }

    const rows = users.map(u => `
        <tr data-user="${escapeHTML(u.username)}">
            <td>${escapeHTML(u.username)}</td>
            <td>
                <select class="role-select" data-user="${escapeHTML(u.username)}">
                    <option value="member"${u.role === "member" ? " selected" : ""}>Membre</option>
                    <option value="vip"${u.role === "vip" ? " selected" : ""}>VIP</option>
                    <option value="admin"${u.role === "admin" ? " selected" : ""}>Admin</option>
                </select>
            </td>
            <td><span class="role-status" data-user="${escapeHTML(u.username)}"></span></td>
        </tr>`).join("");

    openModal(`
        <div class="modal-head">
            <h3>Panneau Admin</h3>
            <button type="button" class="modal-close" data-close>✕</button>
        </div>
        <div class="modal-body">
            <p class="pay-sub">Change le rôle d'un membre. VIP = accès au direct.</p>
            <table class="admin-table">
                <thead><tr><th>Utilisateur</th><th>Rôle</th><th></th></tr></thead>
                <tbody>${rows || '<tr><td colspan="3">Aucun compte.</td></tr>'}</tbody>
            </table>
        </div>`);

    document.querySelectorAll(".role-select").forEach(sel => {
        sel.addEventListener("change", async () => {
            const status = document.querySelector(`.role-status[data-user="${sel.dataset.user}"]`);
            if (status) status.textContent = "…";
            try {
                const r = await fetch("/api/admin/role", {
                    method: "POST",
                    headers: { "Content-Type": "application/json", ...authHeaders() },
                    body: JSON.stringify({ username: sel.dataset.user, role: sel.value })
                });
                const d = await r.json();
                if (status) { status.textContent = r.ok ? "✔" : (d.error || "✘"); status.style.color = r.ok ? "var(--success)" : "var(--danger)"; }
            } catch (_) { if (status) status.textContent = "✘"; }
        });
    });
}

/* =========================================================
   DÉMARRAGE
========================================================= */

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initializeRaykoStream());
} else {
    initializeRaykoStream();
}