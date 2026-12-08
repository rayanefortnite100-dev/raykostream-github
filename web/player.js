/* =========================================================
   RAYKO PLAYER CUSTOM — LECTEUR STYLE NETFLIX
   ========================================================= */

"use strict";

const RaykoPlayer = (() => {
    const instances = new WeakMap();

    class RaykoPlayer {
        constructor(videoEl, options = {}) {
            this.video = videoEl;
            this.options = options;
            this._handlers = {};
            this._fullscreen = false;
            this._duration = 0;
            this._ready = false;
            this._hideTimer = null;
            this._wrap = null;
            this._controls = null;
            this._bar = null;
            this._playBtn = null;
            this._progress = null;
            this._fill = null;
            this._buffer = null;
            this._timeCur = null;
            this._timeDur = null;
            this._volume = null;
            this._volFill = null;
            this._fsBtn = null;
            this._title = null;
            this._message = null;
            this._nextBtn = null;
            this._loading = null;

            this._buildUI();
            this._bindVideo();
            this._bindControls();
            this._bindUI();

            instances.set(this, { video: this.video });
        }

        /* ---------- UI ---------- */
        _buildUI() {
            const video = this.video;
            const wrap = document.createElement("div");
            wrap.className = "rayko-player-wrap";

            const controls = document.createElement("div");
            controls.className = "rayko-controls";

            const playBtn = document.createElement("button");
            playBtn.type = "button";
            playBtn.className = "rayko-play-btn";
            playBtn.innerHTML = "<span style='display:inline-block;transform:translateX(4px)'><svg viewBox='0 0 24 24' width='26' height='26' fill='#fff'><path d='M8 5v14l11.7-7z'/></svg></span>";
            playBtn.setAttribute("aria-label", "Lecture / pause");

            const loading = document.createElement("div");
            loading.className = "rayko-loading";

            const title = document.createElement("div");
            title.className = "rayko-title";
            title.textContent = "";

            const message = document.createElement("div");
            message.className = "rayko-message";
            message.textContent = "";

            const bar = document.createElement("div");
            bar.className = "rayko-control-bar";

            const prevBtn = document.createElement("button");
            prevBtn.type = "button";
            prevBtn.className = "rayko-ctrl";
            prevBtn.setAttribute("aria-label", "Précédent 10s");
            prevBtn.innerHTML = "<svg viewBox='0 0 24 24'><path d='M6 18l8.5-6L6 6v12z' fill='#fff'/></svg>";

            const playPauseBtn = document.createElement("button");
            playPauseBtn.type = "button";
            playPauseBtn.className = "rayko-ctrl";
            playPauseBtn.setAttribute("aria-label", "Lecture / pause");
            playPauseBtn.innerHTML = "<svg viewBox='0 0 24 24'><path d='M8 5v14l11.7-7zM19 5v14h2V5z' fill='#fff'/></svg>";

            const progress = document.createElement("div");
            progress.className = "rayko-progress";
            const buffer = document.createElement("div");
            buffer.className = "rayko-progress-buffer";
            const fill = document.createElement("div");
            fill.className = "rayko-progress-fill";
            progress.appendChild(buffer);
            progress.appendChild(fill);

            const timeCur = document.createElement("span");
            timeCur.className = "rayko-time";
            timeCur.textContent = "0:00";
            const timeDur = document.createElement("span");
            timeDur.className = "rayko-time";
            timeDur.textContent = "0:00";

            const volume = document.createElement("div");
            volume.className = "rayko-volume";
            const volFill = document.createElement("div");
            volFill.className = "rayko-volume-fill";
            volFill.style.width = "100%";
            volume.appendChild(volFill);

            const muteBtn = document.createElement("button");
            muteBtn.type = "button";
            muteBtn.className = "rayko-ctrl";
            muteBtn.setAttribute("aria-label", "Son");
            muteBtn.innerHTML = "<svg viewBox='0 0 24 24'><path d='M3 9v6h4l5 5V4L7 9H3zM13 5V3c0-1.1 0.9-2 2-2h6c1.1 0 2 0.9 2 2v6c0 1.1-0.9 2-2 2h-6c-1.1 0-2-0.9-2-2V5z' fill='#fff'/></svg>";

            const fsBtn = document.createElement("button");
            fsBtn.type = "button";
            fsBtn.className = "rayko-ctrl rayko-fullscreen";
            fsBtn.setAttribute("aria-label", "Plein écran");
            fsBtn.innerHTML = "<svg viewBox='0 0 24 24'><path d='M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12.7-6.9L13.1 2c-0.39-0.39-1.02-0.39-1.41 0l-2.32 2.32c-0.39 0.39-0.39 1.02 0 1.41l1.8 1.8c0.39 0.39 1.02 0.39 1.41 0l1.8-1.8c0.39-0.39 0.39-1.02 0-1.41zM19 15l-1.8-1.8c-0.39-0.39-1.02-0.39-1.41 0l-1.8 1.8c0.39 0.39 1.02 0.39 1.41 0L19 14c0.39-0.39 0.39-1.02 0-1.41z' fill='#fff'/></svg>";

            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "rayko-next";
            nextBtn.style.display = "none";
            nextBtn.innerHTML = "<svg viewBox='0 0 24 24'><path d='M16 5l4.5-6L6 11v12l11.7-7z' fill='#fff'/></svg><span>Épisode suivant</span>";
            nextBtn.setAttribute("aria-label", "Épisode suivant");

            bar.appendChild(prevBtn);
            bar.appendChild(playPauseBtn);
            bar.appendChild(progress);
            bar.appendChild(timeCur);
            bar.appendChild(timeDur);
            bar.appendChild(volume);
            bar.appendChild(muteBtn);
            bar.appendChild(fsBtn);

            controls.appendChild(playBtn);
            controls.appendChild(loading);
            controls.appendChild(title);
            controls.appendChild(message);
            controls.appendChild(bar);
            controls.appendChild(nextBtn);

            wrap.appendChild(video);
            wrap.appendChild(controls);

            if (video.parentNode) {
                video.parentNode.insertBefore(wrap, video);
                wrap.appendChild(video);
            } else {
                document.body.appendChild(wrap);
            }

            this._wrap = wrap;
            this._controls = controls;
            this._bar = bar;
            this._playBtn = playBtn;
            this._loading = loading;
            this._title = title;
            this._message = message;
            this._progress = progress;
            this._fill = fill;
            this._buffer = buffer;
            this._timeCur = timeCur;
            this._timeDur = timeDur;
            this._volume = volume;
            this._volFill = volFill;
            this._fsBtn = fsBtn;
            this._nextBtn = nextBtn;
            this._playPauseBtn = playPauseBtn;
        }

        _bindVideo() {
            const v = this.video;
            const emit = (type, detail) => {
                const ev = new CustomEvent(type, { detail, bubbles: false });
                v.dispatchEvent(ev);
                this._emit(type, detail);
            };

            v.addEventListener("play", () => emit("play"));
            v.addEventListener("pause", () => emit("pause"));
            v.addEventListener("loadedmetadata", () => {
                this._duration = v.duration || 0;
                this._ready = true;
                this._timeDur.textContent = this._format(this._duration);
                this._hideLoading();
                this._setPlayBtnState();
                emit("loadedmetadata");
            });
            v.addEventListener("loadeddata", () => this._hideLoading());
            v.addEventListener("canplay", () => this._hideLoading());
            v.addEventListener("waiting", () => this._showLoading());
            v.addEventListener("timeupdate", () => {
                this._fill.style.width = (v.currentTime / (v.duration || 1)) * 100 + "%";
                this._timeCur.textContent = this._format(v.currentTime);
                const buffered = v.buffered;
                if (buffered && buffered.length) {
                    const end = buffered.end(buffered.length - 1);
                    this._buffer.style.width = (end / (v.duration || 1)) * 100 + "%";
                }
                emit("timeupdate", { currentTime: v.currentTime, duration: v.duration });
            });
            v.addEventListener("ended", () => {
                this._setPlayBtnState();
                this._nextBtn.style.display = "flex";
                emit("ended");
            });
            v.addEventListener("error", () => emit("error", v.error));
            v.addEventListener("volumechange", () => {
                this._volFill.style.width = (v.volume * 100) + "%";
            });
            v.addEventListener("fullscreenchange", () => {
                this._fullscreen = !!document.fullscreenElement;
                this._controls.classList.toggle("show", this._fullscreen);
            });
            v.addEventListener("webkitfullscreenchange", () => {
                this._fullscreen = !!document.webkitFullscreenElement;
                this._controls.classList.toggle("show", this._fullscreen);
            });
        }

        _bindControls() {
            const v = this.video;
            const togglePlay = () => v.paused ? v.play() : v.pause();

            this._playBtn.addEventListener("click", togglePlay);
            this._playPauseBtn.addEventListener("click", togglePlay);
            v.addEventListener("click", togglePlay);

            this._playBtn.addEventListener("mouseenter", () => this._showControls());
            this._controls.addEventListener("mouseenter", () => this._showControls());
            this._controls.addEventListener("mousemove", () => this._showControls());
            this._controls.addEventListener("mouseleave", () => this._hideControls());
            this._controls.addEventListener("touchstart", () => this._showControls(), { passive: true });

            // Progress bar seek
            let dragging = false;
            const startDrag = (e) => { dragging = true; this._seekFromEvent(e); };
            const moveDrag = (e) => { if (dragging) this._seekFromEvent(e); };
            const endDrag = () => { dragging = false; };
            this._progress.addEventListener("mousedown", startDrag);
            this._progress.addEventListener("touchstart", (e) => startDrag(e.touches[0]), { passive: false });
            window.addEventListener("mousemove", moveDrag);
            window.addEventListener("touchmove", (e) => { if (dragging) moveDrag(e.touches[0]); }, { passive: false });
            window.addEventListener("mouseup", endDrag);
            window.addEventListener("touchend", endDrag);

            this._progress.addEventListener("click", (e) => this._seekFromEvent(e));

            this._volume.addEventListener("mousedown", (e) => {
                const rect = this._volume.getBoundingClientRect();
                v.volume = (e.clientX - rect.left) / rect.width;
            });

            this._fsBtn.addEventListener("click", () => this.toggleFullscreen());
            this._nextBtn.addEventListener("click", (e) => {
                e.stopPropagation();
                this._emit("nextepisode");
            });
        }

        _bindUI() {
            // masquer auto les contrôles après inactivité si pas en pause
            const resetHide = () => {
                clearTimeout(this._hideTimer);
                if (!this.video.paused && !this._fullscreen) {
                    this._hideTimer = setTimeout(() => this._controls.classList.remove("show"), 3000);
                } else {
                    this._controls.classList.add("show");
                }
            };
            this.video.addEventListener("play", resetHide);
            this.video.addEventListener("pause", () => {
                clearTimeout(this._hideTimer);
                this._controls.classList.add("show");
            });
            this.video.addEventListener("mousemove", resetHide);
        }

        _seekFromEvent(e) {
            const v = this.video;
            const rect = this._progress.getBoundingClientRect();
            const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            v.currentTime = x * (v.duration || 0);
        }

        _showControls() {
            this._controls.classList.add("show");
            clearTimeout(this._hideTimer);
            if (!this.video.paused && !this._fullscreen) {
                this._hideTimer = setTimeout(() => this._controls.classList.remove("show"), 3000);
            }
        }

        _hideControls() {
            this._controls.classList.remove("show");
        }

        _showLoading() { this._loading.style.display = "block"; }
        _hideLoading() { this._loading.style.display = "none"; }

        _setPlayBtnState() {
            const p = this.video.paused;
            this._playBtn.classList.toggle("hidden", !p);
            this._playBtn.style.display = p ? "flex" : "none";
            const icon = this._playPauseBtn.querySelector("svg path");
            if (icon) {
                icon.setAttribute("d", p ? "M8 5v14l11.7-7zM19 5v14h2V5z" : "M6 19h4v5H6v-5zm8-5H8v5h4v-5z");
            }
        }

        _format(s) {
            const sec = Math.max(0, Math.floor(Number(s) || 0));
            const h = Math.floor(sec / 3600);
            const m = Math.floor((sec % 3600) / 60);
            const r = sec % 60;
            const pad = n => String(n).padStart(2, "0");
            return h ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
        }

        /* ---------- API ---------- */
        on(type, handler) {
            (this._handlers[type] = this._handlers[type] || []).push(handler);
            return this;
        }

        off(type, handler) {
            if (!this._handlers[type]) return this;
            this._handlers[type] = this._handlers[type].filter(h => h !== handler);
            return this;
        }

        once(type, handler) {
            const onceHandler = (detail) => {
                this.off(type, onceHandler);
                handler(detail);
            };
            this.on(type, onceHandler);
            return this;
        }

        _emit(type, detail) {
            (this._handlers[type] || []).forEach(h => {
                try { h(detail); } catch (_) {}
            });
        }

        el() { return this.video; }

        play() { return this.video.play(); }
        pause() { this.video.pause(); }
        get paused() { return this.video.paused; }
        get playing() { return !this.video.paused; }

        get currentTime() { return this.video.currentTime; }
        set currentTime(v) { this.video.currentTime = v; }

        get duration() { return this.video.duration || 0; }

        get readyState() {
            return this.video.readyState >= 1 ? 1 : 0;
        }

        get volume() { return this.video.volume; }
        set volume(v) { this.video.volume = v; }

        get muted() { return this.video.muted; }
        set muted(v) { this.video.muted = v; }

        src(obj) {
            const v = this.video;
            const src = obj && obj.src ? obj.src : obj;
            const type = obj && obj.type ? obj.type : "";
            v.src = src;
            if (type) {
                // On recrée un source élément pour forcer le type
                const existing = v.querySelector("source");
                if (existing) existing.remove();
                const s = document.createElement("source");
                s.src = src;
                s.type = type;
                v.appendChild(s);
            }
            v.load();
            this._showLoading();
            this._setPlayBtnState();
            this._title.textContent = "";
            return this;
        }

        setTitle(t) { this._title.textContent = t || ""; return this; }

        message(t, show = true) {
            this._message.textContent = t || "";
            this._message.classList.toggle("show", show && !!t);
            return this;
        }

        reset() {
            try { this.video.pause(); } catch (_) {}
            this.video.src = "";
            this.video.load();
            this._fill.style.width = "0%";
            this._buffer.style.width = "0%";
            this._timeCur.textContent = "0:00";
            this._timeDur.textContent = "0:00";
            this._duration = 0;
            this._ready = false;
            this._setPlayBtnState();
            this._nextBtn.style.display = "none";
            this._message.textContent = "";
            this._hideLoading();
        }

        toggleFullscreen() {
            const el = this._wrap;
            if (!document.fullscreenElement) {
                el.requestFullscreen?.().catch(() => {});
            } else {
                document.exitFullscreen?.();
            }
        }

        get isFullscreen() { return !!document.fullscreenElement; }
        requestFullscreen() { return this._wrap.requestFullscreen?.(); }
        exitFullscreen() { return document.exitFullscreen?.(); }

        showNext(show) {
            this._nextBtn.style.display = show ? "flex" : "none";
            this._nextBtn.classList.toggle("visible", !!show);
        }

        destroy() {
            this.reset();
            if (this._wrap && this._wrap.parentNode) {
                this._wrap.parentNode.replaceChild(this.video, this._wrap);
            }
        }
    }

    return RaykoPlayer;
})();

window.RaykoPlayer = RaykoPlayer;
