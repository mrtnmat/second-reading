"use strict";

const atlas = window.ATLAS;
const { nodes, sources, links, routes, timelines } = atlas;
const $ = (id) => document.getElementById(id);
const escape = (text) => String(text ?? "").replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const views = { trace: "Trace", timeline: "Timeline", params: "Parameters", record: "Recorded hit", bench: "Run the code" };
const outgoing = {};
const incoming = {};
for (const [from, relation, to] of links) {
    (outgoing[from] ??= []).push([relation, to]);
    (incoming[to] ??= []).push([relation, from]);
}
const listing = Object.values(nodes).sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true }));
const searchable = listing.map((node) => [node, [node.title, node.kind, node.ref, node.detail,
    ...Object.values(node.facts ?? {})].join(" ").toLowerCase()]);
let state;
let animation = "anim-3000";
let frame = 66;
let playback;
let bench;
let benchStatus = "Loading WebAssembly…";
let lastTick = 0;
const tickLog = [];

function url(view, route, id) {
    const clip = Object.hasOwn(timelines, id) ? id : animation;
    return `#${view}/${route}/${id}${view === "timeline" ? `/${clip}` : ""}`;
}

function entity(id, text = nodes[id].title) {
    return `<a data-entity="${id}" href="${url(state.view, state.route, id)}">${escape(text)}</a>`;
}

function readHash() {
    const [view, route, id, clip] = location.hash.slice(1).split("/");
    return {
        view: Object.hasOwn(views, view) ? view : "trace",
        route: routes.some(([key]) => key === route) ? route : "close",
        id: Object.hasOwn(nodes, id) ? id : "vanguard",
        clip: Object.hasOwn(timelines, id) ? id : Object.hasOwn(timelines, clip) ? clip : animation
    };
}

function selectMode(view, id = state.id) {
    location.hash = url(view, state.route, id);
}

function updateNavigation() {
    for (const link of $("views").querySelectorAll("a")) {
        link.href = url(link.dataset.view, state.route, state.id);
        link.setAttribute("aria-current", link.dataset.view === state.view ? "page" : "false");
    }
    for (const link of $("routes").querySelectorAll("a")) {
        link.setAttribute("aria-current", link.dataset.route === state.route ? "true" : "false");
    }
}

function index() {
    const query = $("search").value.trim().toLowerCase().split(/\s+/);
    const kind = $("kind").value;
    const matches = searchable.filter(([node, text]) =>
        (!kind || node.kind === kind) && query.every((term) => text.includes(term)));
    $("result-count").textContent = `${matches.length} entities`;
    $("results").innerHTML = matches.map(([node]) =>
        entity(node.id, node.title) + `<small>${escape(node.kind)} · ${escape(node.ref)}</small>`).join("");
    updateSelection();
}

function relations(items, heading) {
    if (!items?.length) return "";
    return `<section class="relation"><h3>${heading}</h3><ul>${items.map(([verb, id]) =>
        `<li><small>${escape(verb)}</small>${entity(id)}</li>`).join("")}</ul></section>`;
}

function inspector() {
    const node = nodes[state.id];
    const facts = Object.entries(node.facts ?? {});
    const provenance = node.sources.map((ref) => {
        const source = sources[ref];
        const filename = source.path.split("/").pop();
        return `<details data-source="${ref}">
            <summary>${escape(filename)} <small>line ${source.line}</small></summary>
            <p class="source-path">${escape(source.path)}:${source.line}</p>
            <pre>${escape(source.text)}</pre>
        </details>`;
    }).join("");
    const timeline = Object.hasOwn(timelines, node.id) ?
        `<a class="action" href="${url("timeline", state.route, node.id)}">Open frame timeline →</a>` : "";
    const record = node.id === "vresp1" ?
        `<a class="action" href="${url("record", state.route, node.id)}">Open recorded HP trace →</a>` : "";
    const run = ["request", "ai-atk", "receiver", "tae0-23", "fn-0x6ae940", "fn-0x2ac488"].includes(node.id) ?
        `<a class="action" href="${url("bench", state.route, node.id)}">Run the code →</a>` : "";
    const open = [...$("inspector").querySelectorAll("details[open]")].map((item) => item.dataset.source);
    $("inspector").innerHTML = `<p class="eyebrow">ENTITY INSPECTOR</p>
        <div class="entity-heading"><span class="type">${escape(node.kind)}</span>
        ${node.status ? `<span class="status">${escape(node.status)}</span>` : ""}</div>
        <h2 tabindex="-1">${escape(node.title)}</h2>
        <p class="reference">${escape(node.ref)}</p><p>${escape(node.detail)}</p>
        ${timeline}${run}${record}
        ${facts.length ? `<dl>${facts.map(([label, value]) =>
            `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join("")}</dl>` : ""}
        <section class="provenance"><h3>Source evidence</h3>${provenance}
        ${["Function", "Field", "Global", "Execution stage", "Historical question"].includes(node.kind) ?
            `<p class="muted small">${escape(atlas.indexNote)}</p>` : ""}</section>
        ${relations(outgoing[node.id], "Outgoing links")}
        ${relations(incoming[node.id], "Referenced by")}`;
    for (const item of $("inspector").querySelectorAll("details")) {
        item.open = open.includes(item.dataset.source);
    }
}

function trace() {
    const [, name, description, steps] = routes.find(([key]) => key === state.route);
    $("view").innerHTML = `<div class="view-head"><h2>${escape(name)}</h2><p>${escape(description)}</p></div>
        <ol class="diagram">${steps.map((id) => {
            const node = nodes[id];
            const neighbors = (outgoing[id] ?? []).filter(([, other]) => !steps.includes(other)).slice(0, 2);
            return `<li><div class="stage">
                ${entity(id, "")}<span class="type">${escape(node.kind)}</span>
                <strong>${escape(node.title)}</strong><small>${escape(node.ref)}</small>
                </div>${neighbors.length ? `<div class="neighbors">${neighbors.map(([, other]) => entity(other)).join("")}</div>` : ""}
            </li>`;
        }).join("")}</ol>
        <div class="trace-foot">${entity("vanguard", "Encounter and placement")}
            ${entity("recomp", "Reference build")} ${entity("port", "C port")}</div>`;
    for (const item of $("view").querySelectorAll(".stage > a")) {
        item.setAttribute("aria-label", nodes[item.dataset.entity].title);
    }
}

function stopPlayback() {
    clearInterval(playback);
    playback = undefined;
    if ($("play")) $("play").textContent = "Play";
}

function setFrame(value) {
    const timer = timelines[animation];
    frame = Math.min(timer.end, Math.max(0, value));
    $("scrub").value = frame;
    $("cursor").style.left = `${frame / timer.end * 100}%`;
    $("frame").textContent = `Frame ${frame} · ${(frame / 30).toFixed(3)} s`;
    const live = timer.events.filter(([, , start, end]) => frame >= start && frame <= end);
    $("now").textContent = live.length ? live.map(([, label]) => label).join(" · ") : "No indexed event at this frame";
    for (const bar of $("tracks").querySelectorAll(".bar")) {
        bar.classList.toggle("on", frame >= Number(bar.dataset.start) && frame <= Number(bar.dataset.end));
    }
}

function timeline() {
    const timer = timelines[animation];
    const options = Object.keys(timelines).map((id) =>
        `<option value="${id}" ${animation === id ? "selected" : ""}>${escape(nodes[id].title)}</option>`).join("");
    function tickMark(ratio) {
        const value = Math.round(timer.end * ratio);
        return `<span style="left:${value / timer.end * 100}%">${value}</span>`;
    }
    $("view").innerHTML = `<div class="view-head"><h2>Animation timeline</h2>
        <p>Scrub authored events and compare their frame numbers with recorded placement poses.</p></div>
        <div class="timeline-controls"><label>Animation <select id="animation">${options}</select></label>
        <button id="play" type="button">Play</button></div>
        <div class="timeline-status"><output id="frame" for="scrub"></output><span id="now"></span></div>
        <label class="sr-only" for="scrub">Animation frame at 30 frames per second</label>
        <input id="scrub" type="range" min="0" max="${timer.end}" step="1">
        <div class="track-grid" id="tracks">
            <div class="axis-label">FRAMES / 30 FPS</div>
            <div class="axis">${[0, .25, .5, .75, 1].map(tickMark).join("")}</div>
            ${timer.events.map(([id, label, start, end, kind]) =>
                `<div class="track-label">${entity(id, label)}</div><div class="lane">
                    <a class="bar ${kind}" data-entity="${id}" data-start="${start}" data-end="${end}"
                       href="${url("timeline", state.route, id)}" aria-label="${escape(label)}, frames ${start} to ${end}"
                       style="left:${100 * start / timer.end}%;width:${100 * (end - start + 1) / timer.end}%"></a>
                    <small>${start}${end === start ? "" : `–${end}`}</small></div>`).join("")}
            <div class="cursor-column"><div id="cursor"></div></div>
        </div>
        <p class="legend"><span>■ Authored hit</span> <span>■ Recorded poses</span> <span>■ Action flag</span>
        ${animation === "anim-3003" ? "<span>□ Timing prediction</span>" : ""}</p>
        <p class="muted small">The axis covers the last indexed event. A file window and a placed pose use different clocks.</p>
        ${animation === "anim-3301" ? `<p class="notice">${entity("jump-missing")} · Live recordings show judge 180 only.</p>` : ""}
        ${animation === "anim-3003" ? `<p class="notice">${entity("pose-early")}</p>` : ""}
        ${entity(animation, "Inspect animation and sources →")}`;
    $("animation").addEventListener("change", (event) => selectMode("timeline", event.target.value));
    $("scrub").addEventListener("input", (event) => { stopPlayback(); setFrame(Number(event.target.value)); });
    $("play").addEventListener("click", () => {
        if (playback) return stopPlayback();
        if (frame === timer.end) setFrame(0);
        $("play").textContent = "Pause";
        const start = performance.now() - 1000 * frame / 30;
        playback = setInterval(() => {
            setFrame(Math.floor((performance.now() - start) * 30 / 1000));
            if (frame >= timer.end) stopPlayback();
        }, 1000 / 30);
    });
    setFrame(frame);
}

function parameters() {
    const options = ["anim-3000", "anim-3001", "anim-3002", "anim-3300", "anim-3301"];
    $("view").innerHTML = `<div class="view-head"><h2>Parameters</h2>
        <p>Follow a TAE judge into its behavior row, or compare the AI’s written weights with the derived odds.</p></div>
        <h3>Attack records</h3>
        <div class="scroll-table"><table><thead><tr><th>Judge</th><th>BehaviorParam</th><th>AtkParam_Npc</th><th>Phys.</th>
        <th>Stamina</th><th>Shape / flags</th></tr></thead><tbody>${atlas.params.map(
            ([id, behavior, attack, phys, stamina, shapes, other]) =>
                `<tr><th scope="row">${entity(id, id.split("-")[1])}</th><td>${entity(behavior, behavior.split("-")[1])}</td>
                <td>${entity(attack, attack.split("-")[1])}</td><td>${escape(phys)}</td><td>${escape(stamina)}</td>
                <td>${escape(shapes)} ${escape(other)}</td></tr>`).join("")}
        </tbody></table></div>
        <h3>Distance bands · ${entity("choice", "debu103000Battle")}</h3>
        <div class="scroll-table"><table><thead><tr><th>Surface distance</th>${options.map(
            (id) => `<th scope="col">${entity(id, id.split("-")[1])}</th>`).join("")}</tr></thead>
        <tbody>${atlas.odds.map(([band, ...values]) =>
            `<tr><th scope="row">${escape(band)} m</th>${values.map((value) => `<td>${escape(value)}</td>`).join("")}</tr>`).join("")}
        </tbody></table></div>
        <p class="muted small">Derived percentage with script weight in parentheses. ${entity("lua-edge", "Precision at 10.2f")}</p>`;
}

function recordedHit() {
    const { seconds, hp, damage } = atlas.replay;
    $("view").innerHTML = `<div class="view-head"><h2>Two hits in vresp1</h2>
        <p>Recorded HP changes after two unguarded hits. Time is measured from plugin load.</p></div>
        <div class="record">
            <label for="record-time">Time after plugin load</label>
            <input id="record-time" type="range" min="${Math.floor(seconds[0]) - 1}"
                   max="${Math.ceil(seconds[1]) + 1}" step=".001" value="${seconds[0]}">
            <div class="timeline-status"><output for="record-time" id="record-position"></output></div>
            <div class="hp-meter" role="meter" aria-label="Player HP" aria-valuemin="0" aria-valuemax="${hp[0]}" id="hp-meter">
                <span id="hp-fill"></span>
            </div>
            <div class="buttons">${seconds.map((time, i) =>
                `<button data-time="${time}" type="button">Hit ${i + 1} · ${time.toFixed(3)} s</button>`).join("")}</div>
            <p class="muted small">Between hits the display holds the last reported HP. These are recorded events, with no interpolation.</p>
        </div>
        <div class="scroll-table"><table><thead><tr><th>Observation</th><th>Recorded value</th><th>Implementation</th></tr></thead>
            <tbody><tr><th scope="row">Applied damage</th><td>${damage} HP per hit</td><td>${entity("damage")}</td></tr>
            <tr><th scope="row">First-hit displacement</th><td>About 3.2 m</td><td>${entity("reaction")}</td></tr>
            <tr><th scope="row">Push setter</th><td>0 calls</td><td>${entity("root")}</td></tr></tbody></table></div>
        ${entity("vresp1", "Inspect run, probe and reproduction steps →")}`;
    const slider = $("record-time");
    const update = () => {
        const time = slider.valueAsNumber;
        const hits = seconds.filter((timestamp) => time >= timestamp).length;
        $("record-position").textContent = `${time.toFixed(3)} s · ${hp[hits]} HP`;
        $("hp-fill").style.width = `${hp[hits] / hp[0] * 100}%`;
        $("hp-meter").setAttribute("aria-valuenow", hp[hits]);
    };
    slider.addEventListener("input", update);
    for (const button of $("view").querySelectorAll("[data-time]")) {
        button.addEventListener("click", () => { slider.value = button.dataset.time; update(); });
    }
    update();
}

function showTicks() {
    $("tick-log").innerHTML = tickLog.map(([n, id, sent, action, seen, pending, start, end, combo]) =>
        `<tr><th scope="row">${n}</th><td>${id}</td><td>${sent}</td><td>${action}</td><td>${seen}</td>
        <td>${pending}</td><td>${start}</td><td>${end}</td><td>${combo}</td></tr>`).join("");
}

function tick(id, sent, action, combo) {
    bench.tick(id, sent, action);
    tickLog.push([++lastTick, id, +sent, +action, bench.seen(), bench.pending(),
        bench.started(), bench.finished(), bench.combo(combo)]);
    if (tickLog.length > 12) tickLog.shift();
    showTicks();
}

function resetBench() {
    bench.reset();
    tickLog.length = 0;
    lastTick = 0;
    showTicks();
}

function showBytes() {
    const id = $("flag-id").valueAsNumber;
    if (!Number.isInteger(id) || id < 0 || id > 60) {
        $("bytes").textContent = "Enter an event ID from 0 to 60.";
        return;
    }
    const count = bench.event_bytes(id);
    const fields = Array.from({ length: count }, (_, i) => bench.event_byte(i).toString(16));
    $("bytes").innerHTML = fields.length ? fields.map((off) => {
        const id = `field-actionctrl-0x${off}`;
        return Object.hasOwn(nodes, id) ? entity(id, `+0x${off}`) : `+0x${off}`;
    }).join(" · ") : "No byte stores in the lookup table.";
}

function runCode() {
    $("view").innerHTML = `<div class="view-head"><h2>Run the code</h2>
        <p>These controls execute des_demo’s C modules compiled to WebAssembly.</p></div>
        <section class="experiment">
            <h3>Attack request handshake</h3>
            <p>A synthetic tick feeds the brain the prior action update’s two signals. Try changing the request while the action is active.</p>
            ${bench ? `<form id="tick-form">
                <label>Request <select id="request-id"><option>3002</option><option>3003</option><option>3000</option><option value="-1">−1 (none)</option></select></label>
                <label><input id="sent" type="checkbox" checked> ESD sent a command</label>
                <label><input id="in-action" type="checkbox" checked> ActionCtrl +0x239</label>
                <label><input id="window" type="checkbox" checked> Combo window +0x10d</label>
                <div class="buttons"><button type="submit">Step tick</button><button type="button" id="preset">Run combo preset</button>
                <button type="button" id="reset">Reset</button></div></form>
                <div class="scroll-table"><table><thead><tr><th>Tick</th><th>Request</th><th>ESD cmd</th><th>In action</th>
                <th>Seen</th><th>Pending</th><th>Started</th><th>Finished</th><th>Combo</th></tr></thead>
                <tbody id="tick-log"></tbody></table></div>` : `<p role="status">${escape(benchStatus)}</p>`}
            <p class="muted small">${entity("ai-atk", "Lifted-code comparison and conditions")} ·
            ${entity("fn-0x6ae940", "Original brain tick")} · ${entity("request", "Request fields")}</p>
        </section>
        <section class="experiment">
            <h3>TAE type 0 → ActionCtrl bytes</h3>
            <p>Look up the byte stores associated with a type 0 event ID. The receiver separately applies case-specific guards and calls.</p>
            ${bench ? `<label>Event ID <input id="flag-id" type="number" min="0" max="60" step="1" value="23"></label>
            <p>Byte offsets <span id="bytes" aria-live="polite"></span></p>` : ""}
            <p class="muted small">${entity("tae0-23", "Combo-window event")} · ${entity("fn-0x2ac488", "Original dispatcher")}</p>
        </section>`;
    if (!bench) return;
    $("tick-form").addEventListener("submit", (event) => {
        event.preventDefault();
        tick(Number($("request-id").value), $("sent").checked, $("in-action").checked, $("window").checked);
    });
    $("reset").addEventListener("click", resetBench);
    $("preset").addEventListener("click", () => {
        resetBench();
        tick(3002, true, true, false);
        tick(3002, true, true, true);
        tick(3003, true, true, true);
        tick(-1, true, false, false);
    });
    $("flag-id").addEventListener("input", showBytes);
    showTicks();
    showBytes();
}

function updateSelection() {
    for (const link of document.querySelectorAll("[data-entity]")) {
        link.setAttribute("aria-current", link.dataset.entity === state.id ? "true" : "false");
        link.href = url(state.view, state.route, link.dataset.entity);
    }
}

function navigate() {
    const next = readHash();
    const prior = state;
    const newAnimation = next.view === "timeline" && next.clip !== animation;
    if (newAnimation) {
        animation = next.clip;
        frame = timelines[animation].events[0][2];
    }
    state = next;
    if (!prior || prior.view !== next.view || prior.route !== next.route || newAnimation) {
        stopPlayback();
        ({ trace, timeline, params: parameters, record: recordedHit, bench: runCode })[state.view]();
    }
    updateNavigation();
    inspector();
    if (prior?.id !== next.id) $("inspector").scrollTop = 0;
    updateSelection();
}

$("routes").innerHTML = routes.map(([id, name, , steps]) =>
    `<a data-route="${id}" href="${url("trace", id, steps[0])}">${escape(name)}</a>`).join("");
$("views").innerHTML = Object.entries(views).map(([id, label]) =>
    `<a data-view="${id}">${escape(label)}</a>`).join("");
for (const kind of [...new Set(listing.map((node) => node.kind))].sort()) {
    $("kind").add(new Option(kind));
}
$("search").addEventListener("input", index);
$("kind").addEventListener("change", index);
window.addEventListener("hashchange", navigate);
document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-entity]");
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.classList.contains("bar")) {
        stopPlayback();
        setFrame(Number(link.dataset.start));
    }
    if (matchMedia("(max-width: 760px)").matches) {
        requestAnimationFrame(() => {
            $("inspector").querySelector("h2")?.focus({ preventScroll: true });
            $("inspector").scrollIntoView();
        });
    }
});
navigate();
index();

(async () => {
    try {
        const payload = Uint8Array.from(atob(atlas.wasm), (char) => char.charCodeAt(0));
        const { instance } = await WebAssembly.instantiate(payload);
        bench = instance.exports;
        bench.reset();
    } catch (error) {
        benchStatus = `WebAssembly could not start: ${error.message}`;
    }
    if (state.view === "bench") {
        runCode();
        updateSelection();
    }
})();
