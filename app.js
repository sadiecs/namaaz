const appData = {
    prayerNames: ["Fazr", "Zohar", "Asar", "Magrib", "Esha"],
    statusTypes: {
        unmarked: { label: "Not Marked", color: "#6c757d" },
        ontime: { label: "On Time", color: "#28a745" },
        missed: { label: "Missed/Qaza Pending", color: "#dc3545" },
        qaza: { label: "Qaza Completed", color: "#007bff" }
    },
    startYear: 2025,
    endYear: 2084,
    months: [
        "January", "February", "March", "April", "May", "June",
        "July", "August", "September", "October", "November", "December"
    ]
};

// Default calendar to current date (clamped to startYear..endYear)
const _initToday = new Date();
let currentYear = Math.min(Math.max(_initToday.getFullYear(), appData.startYear), appData.endYear);
let currentMonth = _initToday.getMonth(); // Current month (0-based)
let prayerData = {};
let selectedDate = null;

// === Cloud Sync State (GitHub Gist) ===
const TOKEN_KEY = "qaza_github_token";
const GIST_ID_KEY = "qaza_gist_id";
const PENDING_KEY = "qaza_sync_pending";
const GIST_FILE = "qaza-namaz-data.json";
let githubToken = localStorage.getItem(TOKEN_KEY) || "";
let gistId = localStorage.getItem(GIST_ID_KEY) || "";
// Changes not yet uploaded: single days, or "all" after Import / Clear
let pending = JSON.parse(localStorage.getItem(PENDING_KEY) || '{"all":0,"days":{}}');
let autoPushTimer = null;
let syncQueue = Promise.resolve();

// === LocalStorage Functions ===
function storeLocal() {
    localStorage.setItem('prayerData', JSON.stringify(prayerData));
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}
// Pass the changed date, or nothing if the whole record was replaced
function saveToLocalStorage(date) {
    if (date) pending.days[date] = Math.random();
    else pending = { all: Math.random(), days: {} };
    storeLocal();
    if (githubToken && gistId) {
        clearTimeout(autoPushTimer);
        autoPushTimer = setTimeout(() => syncGist("auto"), 1500);
    }
}
function loadFromLocalStorage() {
    const stored = localStorage.getItem('prayerData');
    if (stored) {
        prayerData = JSON.parse(stored);
    }
}

// === Calendar and App Logic ===
document.addEventListener('DOMContentLoaded', () => {
    loadFromLocalStorage();
    refreshSyncButton();
    updateCurrentDate();
    renderCalendar();
    updateStatistics();
    if (githubToken && gistId) syncGist("auto"); // fetch other devices' changes
});

function updateCurrentDate() {
    const now = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    document.getElementById('currentDate').textContent = now.toLocaleDateString('en-US', options);
}

function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

function daysInMonth(year, month) {
    if (month === 1) return isLeapYear(year) ? 29 : 28;
    const month31 = [0, 2, 4, 6, 7, 9, 11];
    return month31.includes(month) ? 31 : 30;
}

function renderCalendar() {
    const monthAndYear = document.getElementById("monthAndYear");
    monthAndYear.textContent = `${appData.months[currentMonth]} ${currentYear}`;
    const calendar = document.getElementById("calendar");
    calendar.innerHTML = "";

    const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    let headerRow = calendar.insertRow();
    for (const day of daysOfWeek) {
        const th = document.createElement("th");
        th.textContent = day;
        headerRow.appendChild(th);
    }

    const firstDay = new Date(currentYear, currentMonth, 1).getDay();
    const dim = daysInMonth(currentYear, currentMonth);

    let date = 1;
    for (let i = 0; i < 6; i++) {
        const row = calendar.insertRow();
        for (let j = 0; j < 7; j++) {
            const cell = row.insertCell();
            if (i === 0 && j < firstDay) {
                cell.classList.add("inactive");
                cell.textContent = "";
            } else if (date > dim) {
                cell.classList.add("inactive");
                cell.textContent = "";
            } else {
                const monthStr = String(currentMonth + 1).padStart(2, '0');
                const dateStr = String(date).padStart(2, '0');
                const dateString = `${currentYear}-${monthStr}-${dateStr}`;
                cell.textContent = date;

                const today = new Date();
                if (currentYear === today.getFullYear() && currentMonth === today.getMonth() && date === today.getDate()) {
                    cell.classList.add("today");
                }

                const dotContainer = document.createElement("div");
                dotContainer.classList.add("dot-container");
                for (const prayerName of appData.prayerNames) {
                    const key = prayerName.toLowerCase();
                    const status = (prayerData[dateString] && prayerData[dateString][key]) || "unmarked";
                    const dot = document.createElement("span");
                    dot.classList.add("dot");
                    dot.style.backgroundColor = appData.statusTypes[status].color;
                    dot.title = `${prayerName}: ${appData.statusTypes[status].label}`;
                    dotContainer.appendChild(dot);
                }
                cell.appendChild(dotContainer);

                cell.onclick = () => openModal(dateString);
                date++;
            }
        }
    }
}

function openModal(dateString) {
    selectedDate = dateString;
    const modal = document.getElementById("dailyModal");
    modal.style.display = "flex";
    document.getElementById("modalDate").textContent = formatDate(dateString);

    const prayerList = document.getElementById("prayerList");
    prayerList.innerHTML = "";

    for (const prayer of appData.prayerNames) {
        const key = prayer.toLowerCase();

        const div = document.createElement("div");
        div.classList.add("prayer-status");

        const label = document.createElement("div");
        label.textContent = prayer;
        div.appendChild(label);

        for (const [status, meta] of Object.entries(appData.statusTypes)) {
            const btn = document.createElement("button");
            btn.textContent = meta.label;
            btn.classList.add("status-btn", `status-${status}`);

            if (
                (prayerData[selectedDate] && prayerData[selectedDate][key] === status) ||
                (!prayerData[selectedDate] && status === "unmarked")
            ) {
                btn.classList.add("active");
            }
            btn.onclick = () => {
                const siblings = div.querySelectorAll("button");
                siblings.forEach(b => b.classList.remove("active"));
                btn.classList.add("active");

                if (!prayerData[selectedDate]) prayerData[selectedDate] = {};
                prayerData[selectedDate][key] = status;
                saveToLocalStorage(selectedDate);
                updateStatistics();
            };
            div.appendChild(btn);
        }

        prayerList.appendChild(div);
    }
}

function formatDate(dateStr) {
    const d = new Date(dateStr);
    return d.toDateString();
}

function closeModal() {
    const modal = document.getElementById("dailyModal");
    modal.style.display = "none";
    renderCalendar();
}

function saveModal() {
    closeModal();
}

function markAll(status) {
    if (!selectedDate) return;
    if (!prayerData[selectedDate]) prayerData[selectedDate] = {};
    for (const prayer of appData.prayerNames) {
        prayerData[selectedDate][prayer.toLowerCase()] = status;
    }
    saveToLocalStorage(selectedDate);
    updateStatistics();
    openModal(selectedDate);
}

function prevMonth() {
    if (currentMonth === 0) {
        currentMonth = 11;
        prevYear();
    } else {
        currentMonth--;
        renderCalendar();
    }
}

function nextMonth() {
    if (currentMonth === 11) {
        currentMonth = 0;
        nextYear();
    } else {
        currentMonth++;
        renderCalendar();
    }
}

function prevYear() {
    if (currentYear > appData.startYear) {
        currentYear--;
        renderCalendar();
        updateStatistics();
    }
}

function nextYear() {
    if (currentYear < appData.endYear) {
        currentYear++;
        renderCalendar();
        updateStatistics();
    }
}

function updateStatistics() {
    let ontime = 0, missed = 0, qaza = 0;

    for (const date in prayerData) {
        if (!date.startsWith(currentYear)) continue;
        for (const prayer of appData.prayerNames) {
            const key = prayer.toLowerCase();
            const status = prayerData[date][key] || "unmarked";
            if (status === "ontime") ontime++;
            else if (status === "missed") missed++;
            else if (status === "qaza") qaza++;
        }
    }
    const dim = isLeapYear(currentYear) ? 366 : 365;
    const totalPrayers = dim * appData.prayerNames.length;

    document.getElementById("totalPrayers").textContent = totalPrayers;
    document.getElementById("ontimeCount").textContent = ontime;
    document.getElementById("missedCount").textContent = missed;
    document.getElementById("qazaCount").textContent = qaza;
    const completion = totalPrayers === 0 ? 0 : Math.round(((ontime + qaza) / totalPrayers) * 100);
    document.getElementById("completionPercent").textContent = `${completion} %`;
}

function exportData() {
    const dataStr = JSON.stringify(prayerData, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "qaza_namaz_backup_2025_2084.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function importData(input) {
    if (input.files.length === 0) return;
    const file = input.files[0];
    const reader = new FileReader();
    reader.onload = function (event) {
        try {
            prayerData = JSON.parse(event.target.result);
            saveToLocalStorage();
            alert("Backup imported successfully!");
            renderCalendar();
            updateStatistics();
        } catch (e) {
            alert("Invalid file format!");
        }
        input.value = "";
    };
    reader.readAsText(file);
}

function clearAllData() {
    if (confirm("Are you sure you sure you want to clear all data? This action cannot be undone.")) {
        prayerData = {};
        saveToLocalStorage();
        renderCalendar();
        updateStatistics();
    }
}

// === GitHub Gist Sync ===
const STATUS_TO_CODE = { unmarked: "u", ontime: "o", missed: "m", qaza: "q" };
const CODE_TO_STATUS = { u: "unmarked", o: "ontime", m: "missed", q: "qaza" };

function refreshSyncButton() {
    document.getElementById("syncOpenBtnLabel").textContent = githubToken && gistId ? "Gist Sync On" : "Set Up Gist Sync";
}

function openSyncModal() {
    document.getElementById("githubTokenInput").value = githubToken;
    document.getElementById("syncModal").style.display = "flex";
}

function closeSyncModal() {
    document.getElementById("syncModal").style.display = "none";
}

function onTokenInput(val) {
    githubToken = val.trim();
    gistId = ""; // a different token may belong to a different account
    localStorage.setItem(TOKEN_KEY, githubToken);
    localStorage.removeItem(GIST_ID_KEY);
    refreshSyncButton();
}

function setSyncStatus(status, msg) {
    const el = document.getElementById("syncStatusMsg");
    el.style.display = "block";
    el.style.color = status === "error" ? "#dc3545" : status === "success" ? "#28a745" : "#007bff";
    el.textContent = msg;
}

async function github(path, method = "GET", body) {
    const res = await fetch("https://api.github.com" + path, {
        method,
        cache: "no-store",
        headers: { "Accept": "application/vnd.github+json", "Authorization": `Bearer ${githubToken}` },
        body: body && JSON.stringify(body)
    });
    if (res.ok) return res.json();
    const hints = { 401: "Token is wrong or expired.", 403: "Token lacks Gist permission, or rate limit reached.", 404: "Gist not found, or token lacks Gist permission." };
    const err = new Error(hints[res.status] || `GitHub error (HTTP ${res.status})`);
    err.status = res.status;
    throw err;
}

// Find this app's gist on the account, so other devices need only the token
async function findGistId() {
    for (let page = 1; page <= 10; page++) {
        const list = await github(`/gists?per_page=100&page=${page}`);
        const match = list.find(g => !g.public && g.files[GIST_FILE]);
        if (match) return match.id;
        if (list.length < 100) break;
    }
    return "";
}

function packData(data) {
    return Object.entries(data).map(([date, day]) =>
        [date, appData.prayerNames.map(p => STATUS_TO_CODE[day[p.toLowerCase()]] || "u").join("")]
    ).filter(row => row[1] !== "uuuuu");
}

function unpackData(rows) {
    const data = {};
    for (const [date, codes] of rows) {
        data[date] = {};
        appData.prayerNames.forEach((p, i) => {
            data[date][p.toLowerCase()] = CODE_TO_STATUS[codes[i]] || "unmarked";
        });
    }
    return data;
}

// Cloud record with this device's not-yet-uploaded changes on top
function mergePending(remote) {
    if (pending.all) return { ...prayerData };
    const merged = { ...remote };
    for (const date in pending.days) {
        if (prayerData[date]) merged[date] = prayerData[date];
    }
    return merged;
}

// mode: "push" (button), "pull" (button) or "auto"
function syncGist(mode) {
    syncQueue = syncQueue.then(() => runSync(mode));
    return syncQueue;
}

async function runSync(mode) {
    if (!githubToken) return setSyncStatus("error", "Paste your GitHub token first.");
    setSyncStatus("syncing", "Syncing with GitHub Gist...");
    try {
        const id = gistId || await findGistId();
        if (!id && mode !== "push") throw new Error("No cloud data yet. Click 'Save & Push' on your main device first.");

        // First link by Pull: an earlier Import or Clear must not overwrite the cloud
        if (mode === "pull" && !gistId) pending.all = 0;

        let remote = {};
        if (id) {
            const file = (await github(`/gists/${id}`)).files[GIST_FILE];
            if (!file) throw new Error("The gist has no data file.");
            const text = file.truncated ? await (await fetch(file.raw_url)).text() : file.content;
            remote = unpackData(JSON.parse(text).p);
        }
        // The Push button uploads every day on this device
        if (mode === "push") {
            for (const date in prayerData) pending.days[date] = Math.random();
        }

        const sent = JSON.parse(JSON.stringify(pending));
        const merged = mergePending(remote);
        let newId = id;
        if (!id || sent.all || Object.keys(sent.days).length) {
            const files = { [GIST_FILE]: { content: JSON.stringify({ u: new Date().toISOString(), p: packData(merged) }) } };
            const saved = id
                ? await github(`/gists/${id}`, "PATCH", { files })
                : await github("/gists", "POST", { description: "Qaza Namaz Tracker data", public: false, files });
            newId = saved.id;
        }

        gistId = newId;
        localStorage.setItem(GIST_ID_KEY, gistId);
        // Keep anything edited while the upload was running
        if (pending.all === sent.all) pending.all = 0;
        for (const date in sent.days) {
            if (pending.days[date] === sent.days[date]) delete pending.days[date];
        }
        prayerData = mergePending(merged);
        storeLocal();
        refreshSyncButton();
        renderCalendar();
        updateStatistics();
        setSyncStatus("success", `✓ Synced ${packData(prayerData).length} tracked days.`);
    } catch (err) {
        if (err.status === 404) {
            gistId = "";
            localStorage.removeItem(GIST_ID_KEY);
            refreshSyncButton();
        }
        setSyncStatus("error", err.message);
    }
}
