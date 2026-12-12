"use strict";
/* Rayko Player : lecteur de style YouTube autour d'un <video> natif */
window.RaykoUI = (() => {
    const I = {
        play: "<svg viewBox='0 0 24 24'><path d='M8 5v14l11-7z'/></svg>",
        pause: "<svg viewBox='0 0 24 24'><path d='M6 5h4v14H6zM14 5h4v14h-4z'/></svg>",
        replay: "<svg viewBox='0 0 24 24'><path d='M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z'/></svg>",
        back: "<svg viewBox='0 0 24 24'><path d='M11.99 5V1l-5 5 5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6h-2c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z'/><text x='12' y='16' font-size='7' text-anchor='middle' font-weight='700'>10</text></svg>",
        fwd: "<svg viewBox='0 0 24 24'><path d='M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z'/><text x='12' y='16' font-size='7' text-anchor='middle' font-weight='700'>10</text></svg>",
        vol: "<svg viewBox='0 0 24 24'><path d='M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1c2.9.9 5 3.5 5 6.7s-2.1 5.8-5 6.7v2.1c4-.9 7-4.5 7-8.8s-3-7.9-7-8.8z'/></svg>",
        mute: "<svg viewBox='0 0 24 24'><path d='M16.5 12A4.5 4.5 0 0 0 14 8v2.2l2.4 2.4c.1-.2.1-.4.1-.6zM19 12c0 .9-.2 1.8-.5 2.600l1.500 1.500A8.800 8.800 0 0 0 21 12c0-4.300-3-7.900-7-8.800v2.100c2.900.9 5 3.500 5 6.700zM4.300 3L3 4.300 7.700 9H3v6h4l5 5v-6.700l4.300 4.300c-.7.5-1.400.9-2.300 1.200v2.100c1.400-.3 2.600-1 3.700-1.800l2 2 1.300-1.300L4.300 3zM12 4L9.900 6.100 12 8.200V4z'/></svg>",
        fs: "<svg viewBox='0 0 24 24'><path d='M7 14H5v5h5v-2H7v-3zM5 10h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z'/></svg>",
        fsx: "<svg viewBox='0 0 24 24'><path d='M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z'/></svg>",
        pip: "<svg viewBox='0 0 24 24'><path d='M19 7h-8v6h8V7zm2-4H3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H3V5h18v14z'/></svg>",
        gear: "<svg viewBox='0 0 24 24'><path d='M19.4 13a7.800 7.800 0 0 0 0-2l2.100-1.600-2-3.500-2.500 1a7.300 7.300 0 0 0-1.700-1L15 3h-4l-.4 2.900c-.6.3-1.200.6-1.700 1l-2.500-1-2 3.500L6.600 11a7.800 7.800 0 0 0 0 2l-2.100 1.600 2 3.500 2.500-1c.5.4 1.100.7 1.700 1L11 21h4l.4-2.900c.6-.3 1.200-.6 1.700-1l2.500 1 2-3.500L19.400 13zM13 15a3 3 0 1 1 0-6 3 3 0 0 1 0 6z'/></svg>"
    };
    const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

    function fmt(s) {
        if (!isFinite(s) || s < 0) s = 0;
        s = Math.floor(s);
        const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
        const p = n => String(n).padStart(2, "0");
        return h ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
    }
    function el(tag, cls, html) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html != null) e.innerHTML = html;
        return e;
    }
    function btn(cls, icon, label) {
        const b = el("button", "ry-btn " + cls, icon);
        b.type = "button";
        b.setAttribute("aria-label", label);
        b.title = label;
        return b;
    }

    function attach(video) {
        if (video._ryRoot) return video._ryRoot;
        video.removeAttribute("controls");
        video.controls = false;
        video.setAttribute("playsinline", "");
        video.disableRemotePlayback = true;

        const root = el("div", "ry-player ry-paused");
        root.tabIndex = 0;
        video._ryRoot = root;
        video.parentNode.insertBefore(root, video);
        root.appendChild(video);
        video.classList.add("ry-video");

        const title = el("div", "ry-title");
        const spinner = el("div", "ry-spinner");
        const bigPlay = el("button", "ry-bigplay", I.play);
        bigPlay.type = "button";
        bigPlay.setAttribute("aria-label", "Lecture");
        const toast = el("div", "ry-toast");

        const controls = el("div", "ry-controls");
        const progress = el("div", "ry-progress");
        const buf = el("div", "ry-buf");
        const fill = el("div", "ry-fill");
        const knob = el("div", "ry-knob");
        const tip = el("div", "ry-tip", "0:00");
        progress.append(buf, fill, knob, tip);

        const row = el("div", "ry-row");
        const bPlay = btn("ry-play", I.play, "Lecture (espace)");
        const bBack = btn("", I.back, "Reculer de 10 s");
        const bFwd = btn("", I.fwd, "Avancer de 10 s");
        const bMute = btn("ry-mute", I.vol, "Son (m)");
        const vol = el("input", "ry-vol");
        vol.type = "range"; vol.min = 0; vol.max = 1; vol.step = 0.02; vol.value = 1;
        vol.setAttribute("aria-label", "Volume");
        const time = el("div", "ry-time", "0:00 / 0:00");
        const spacer = el("div", "ry-spacer");
        const bSpeed = btn("ry-speed", I.gear, "Vitesse");
        const menu = el("div", "ry-menu");
        RATES.forEach(r => {
            const o = el("button", "ry-opt", r === 1 ? "Normale" : r + "x");
            o.type = "button"; o.dataset.rate = r;
            menu.appendChild(o);
        });
        const bPip = btn("ry-pip", I.pip, "Picture-in-picture");
        const bFs = btn("ry-fs", I.fs, "Plein écran (f)");
        if (!document.pictureInPictureEnabled) bPip.style.display = "none";
        const speedWrap = el("div", "ry-speedwrap");
        speedWrap.append(menu, bSpeed);
        row.append(bPlay, bBack, bFwd, bMute, vol, time, spacer, speedWrap, bPip, bFs);
        controls.append(progress, row);
        root.append(title, spinner, bigPlay, toast, controls);

        let hideT = null, dragging = false, toastT = null;
        const dur = () => (isFinite(video.duration) ? video.duration : 0);

        function showUI() {
            root.classList.add("ry-ui");
            clearTimeout(hideT);
            if (!video.paused && !dragging) {
                hideT = setTimeout(() => { root.classList.remove("ry-ui"); menu.classList.remove("open"); }, 2800);
            }
        }
        function flash(text) {
            toast.textContent = text;
            toast.classList.add("show");
            clearTimeout(toastT);
            toastT = setTimeout(() => toast.classList.remove("show"), 700);
        }
        function toggle() {
            if (video.paused || video.ended) video.play().catch(() => {});
            else video.pause();
        }
        function seekBy(d) {
            video.currentTime = Math.max(0, Math.min(dur() || Infinity, video.currentTime + d));
            flash((d > 0 ? "+" : "") + d + " s");
        }
        function fsActive() { return document.fullscreenElement === root || document.webkitFullscreenElement === root; }
        function toggleFs() {
            if (fsActive()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
            else if (root.requestFullscreen) root.requestFullscreen().catch(() => {});
            else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
            else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
        }
        function updateVol() {
            const m = video.muted || video.volume === 0;
            bMute.innerHTML = m ? I.mute : I.vol;
            vol.value = m ? 0 : video.volume;
            vol.style.setProperty("--v", (m ? 0 : video.volume) * 100 + "%");
        }
        function updateTime() {
            const d = dur();
            const pct = d ? (video.currentTime / d) * 100 : 0;
            fill.style.width = pct + "%";
            knob.style.left = pct + "%";
            time.textContent = fmt(video.currentTime) + " / " + fmt(d);
            if (video.buffered.length) {
                let end = 0;
                for (let i = 0; i < video.buffered.length; i++) {
                    if (video.buffered.start(i) <= video.currentTime + 0.5) end = Math.max(end, video.buffered.end(i));
                }
                buf.style.width = d ? (end / d) * 100 + "%" : "0%";
            }
        }
        function updatePlay() {
            const ended = video.ended;
            const paused = video.paused;
            root.classList.toggle("ry-paused", paused);
            const ic = ended ? I.replay : paused ? I.play : I.pause;
            bPlay.innerHTML = ic;
            bigPlay.innerHTML = ended ? I.replay : I.play;
            showUI();
        }

        video.addEventListener("play", updatePlay);
        video.addEventListener("pause", updatePlay);
        video.addEventListener("ended", updatePlay);
        video.addEventListener("timeupdate", updateTime);
        video.addEventListener("progress", updateTime);
        video.addEventListener("loadedmetadata", updateTime);
        video.addEventListener("durationchange", updateTime);
        video.addEventListener("volumechange", updateVol);
        video.addEventListener("waiting", () => root.classList.add("ry-loading"));
        video.addEventListener("seeking", () => root.classList.add("ry-loading"));
        ["playing", "canplay", "seeked", "loadeddata"].forEach(e =>
            video.addEventListener(e, () => root.classList.remove("ry-loading")));
        video.addEventListener("loadstart", () => root.classList.add("ry-loading"));
        video.addEventListener("error", () => root.classList.remove("ry-loading"));
        video.addEventListener("emptied", updateTime);

        // clic : lecture/pause ; double clic : plein écran
        let clickT = null;
        video.addEventListener("click", () => {
            if (clickT) { clearTimeout(clickT); clickT = null; toggleFs(); return; }
            clickT = setTimeout(() => { clickT = null; toggle(); }, 220);
        });
        bigPlay.addEventListener("click", toggle);
        bPlay.addEventListener("click", toggle);
        bBack.addEventListener("click", () => seekBy(-10));
        bFwd.addEventListener("click", () => seekBy(10));
        bFs.addEventListener("click", toggleFs);
        bPip.addEventListener("click", () => {
            if (document.pictureInPictureElement) document.exitPictureInPicture();
            else video.requestPictureInPicture?.().catch(() => {});
        });
        bMute.addEventListener("click", () => { video.muted = !video.muted; if (!video.muted && video.volume === 0) video.volume = 0.5; });
        vol.addEventListener("input", () => { video.muted = false; video.volume = Number(vol.value); });
        bSpeed.addEventListener("click", () => menu.classList.toggle("open"));
        menu.addEventListener("click", e => {
            const o = e.target.closest(".ry-opt"); if (!o) return;
            video.playbackRate = Number(o.dataset.rate);
            menu.classList.remove("open");
            flash(o.textContent);
        });
        video.addEventListener("ratechange", () => {
            menu.querySelectorAll(".ry-opt").forEach(o => o.classList.toggle("active", Number(o.dataset.rate) === video.playbackRate));
        });
        document.addEventListener("fullscreenchange", () => {
            const a = fsActive();
            root.classList.toggle("ry-fullscreen", a);
            bFs.innerHTML = a ? I.fsx : I.fs;
        });

        // barre de progression : clic, glisser, aperçu du temps au survol
        function ratio(e) {
            const r = progress.getBoundingClientRect();
            const x = (e.touches ? e.touches[0].clientX : e.clientX);
            return Math.max(0, Math.min(1, (x - r.left) / r.width));
        }
        function scrub(e) {
            const d = dur(); if (!d) return;
            const p = ratio(e);
            video.currentTime = p * d;
            fill.style.width = p * 100 + "%";
            knob.style.left = p * 100 + "%";
        }
        progress.addEventListener("pointerdown", e => {
            dragging = true; progress.setPointerCapture(e.pointerId);
            root.classList.add("ry-scrub"); scrub(e);
        });
        progress.addEventListener("pointermove", e => {
            const d = dur(); const p = ratio(e);
            tip.textContent = fmt(p * d);
            const w = progress.clientWidth, tw = tip.offsetWidth;
            tip.style.left = Math.max(tw / 2, Math.min(w - tw / 2, p * w)) + "px";
            if (dragging) scrub(e);
        });
        const endDrag = e => {
            if (!dragging) return;
            dragging = false; root.classList.remove("ry-scrub"); showUI();
        };
        progress.addEventListener("pointerup", endDrag);
        progress.addEventListener("pointercancel", endDrag);

        root.addEventListener("mousemove", showUI);
        root.addEventListener("touchstart", showUI, { passive: true });
        root.addEventListener("mouseleave", () => { if (!video.paused) { clearTimeout(hideT); hideT = setTimeout(() => root.classList.remove("ry-ui"), 600); } });

        // raccourcis (actifs quand le lecteur a le focus ou la souris dessus)
        root.addEventListener("keydown", e => {
            if (e.target.tagName === "INPUT" && e.target !== vol) return;
            const k = e.key.toLowerCase();
            if (e.code === "Space" || k === "k") { e.preventDefault(); toggle(); }
            else if (k === "arrowright" || k === "l") { e.preventDefault(); seekBy(k === "l" ? 10 : 5); }
            else if (k === "arrowleft" || k === "j") { e.preventDefault(); seekBy(k === "j" ? -10 : -5); }
            else if (k === "arrowup") { e.preventDefault(); video.volume = Math.min(1, video.volume + 0.05); video.muted = false; flash(Math.round(video.volume * 100) + "%"); }
            else if (k === "arrowdown") { e.preventDefault(); video.volume = Math.max(0, video.volume - 0.05); flash(Math.round(video.volume * 100) + "%"); }
            else if (k === "m") { video.muted = !video.muted; }
            else if (k === "f") { e.preventDefault(); toggleFs(); }
            else if (/^[0-9]$/.test(k) && dur()) { video.currentTime = dur() * Number(k) / 10; }
            showUI();
        });

        updateVol(); updatePlay(); updateTime();
        root.classList.add("ry-ui");

        root._ry = {
            setTitle(t) { title.textContent = t || ""; },
            toggleFs, fsActive
        };
        return root;
    }
    return { attach };
})();
