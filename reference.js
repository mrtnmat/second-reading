"use strict";

function openDeepLink() {
    let target;
    try {
        target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    } catch (error) {
        if (!(error instanceof URIError)) throw error;
    }
    if (!target) return;
    for (let node = target; node; node = node.parentElement) {
        if (node instanceof HTMLDetailsElement) node.open = true;
    }
}

openDeepLink();
addEventListener("hashchange", openDeepLink);

document.addEventListener("DOMContentLoaded", () => {
    const results = document.querySelector("#search-results");
    if (!results) return;
    const form = document.querySelector("form[role=search]");
    const query = form.elements.q;
    const status = document.querySelector("#search-summary");
    const game = document.createElement("select");
    game.setAttribute("aria-label", "Filter by game");
    game.add(new Option("All volumes", ""));
    for (const volume of [...new Set(window.SEARCH.map(row => row.volume))].sort()) {
        game.add(new Option(volume));
    }
    status.before(game);
    query.value = new URLSearchParams(location.search).get("q") || "";

    function normalize(text) {
        return text.normalize("NFKC").toLowerCase().replace(/[’']/g, "");
    }

    function search() {
        const phrase = normalize(query.value.trim());
        const words = phrase.split(/\s+/).filter(Boolean);
        const ranked = [];
        for (const row of window.SEARCH) {
            if (!words.length || (game.value && game.value !== row.volume)) continue;
            const name = normalize(row.title);
            const terms = normalize(row.terms);
            const summary = normalize(row.summary);
            const parent = normalize(row.parent);
            const body = normalize(row.body);
            const exact = name === phrase || terms === phrase;
            let score = exact ? 100 : name.includes(phrase) ? 35 : 0;
            let found = true;
            for (const word of words) {
                if (name.includes(word)) score += 12;
                else if (terms.includes(word)) score += 9;
                else if (parent.includes(word) || summary.includes(word)) score += 4;
                else if (body.includes(word)) score += 1;
                else { found = false; break; }
            }
            if (found) ranked.push({row, score});
        }
        ranked.sort((a, b) => b.score - a.score || a.row.title.localeCompare(b.row.title));
        results.replaceChildren();
        for (const {row} of ranked.slice(0, 60)) {
            const li = document.createElement("li");
            const link = document.createElement("a");
            link.href = row.url;
            link.textContent = row.parent ? `${row.parent} · ${row.title}` : row.title;
            const kind = document.createElement("span");
            kind.className = "kind";
            kind.textContent = `${row.volume} · ${row.kind}`;
            li.append(link, kind);
            if (row.summary) {
                const p = document.createElement("p");
                p.textContent = row.summary;
                li.append(p);
            }
            results.append(li);
        }
        status.textContent = words.length
            ? `${ranked.length} matches${ranked.length > 60 ? " · first 60 shown" : ""}`
            : "Enter a topic, symbol, address, or phrase.";
    }
    game.addEventListener("change", search);
    search();
});
