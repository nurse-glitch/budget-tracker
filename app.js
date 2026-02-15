/* Budget Pocket - IndexedDB Offline Tracker
   - Stores settings + transactions locally on device
   - Export/Import JSON backup
   - Works well as an iPhone "Add to Home Screen" web app
*/

(() => {
    "use strict";

    const DB_NAME = "budget-pocket-db";
    const DB_VERSION = 1;
    const STORE_SETTINGS = "settings";
    const STORE_TX = "transactions";

    const $ = (id) => document.getElementById(id);

    const ui = {
        incomeValue: $("incomeValue"),
        fixedValue: $("fixedValue"),
        savingsValue: $("savingsValue"),
        budgetValue: $("budgetValue"),
        remainingValue: $("remainingValue"),
        dailyValue: $("dailyValue"),
        incomeInput: $("incomeInput"),
        fixedInput: $("fixedInput"),
        savingsInput: $("savingsInput"),
        daysInput: $("daysInput"),
        settingsForm: $("settingsForm"),
        txForm: $("txForm"),
        txType: $("txType"),
        txAmount: $("txAmount"),
        txNote: $("txNote"),
        txList: $("txList"),
        statusLine: $("statusLine"),
        btnResetMonth: $("btnResetMonth"),
        btnExport: $("btnExport"),
        fileImport: $("fileImport"),
        btnQuick55: $("btnQuick55"),
        btnQuick80: $("btnQuick80")
    };

    let db = null;
    let settings = null;
    let allTx = [];
    let filter = "all";

    function formatMoney(value) {
        const n = Number(value || 0);
        return n.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    }

    function nowISO() {
        return new Date().toISOString();
    }

    function monthKey(date = new Date()) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, "0");
        return `${y}-${m}`;
    }

    function isValidMonthKey(value) {
        return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
    }

    function normalizeMonthKey(value, fallback = monthKey()) {
        return isValidMonthKey(value) ? value : fallback;
    }

    function toNonNegativeNumber(value, fallback = 0) {
        const n = Number(value);
        return Number.isFinite(n) && n >= 0 ? n : fallback;
    }

    function defaultSettings() {
        return {
            id: "main",
            month: monthKey(),
            income: 9285.86,
            fixed: 6609.00,
            savings: 1000.00,
            days: 30
        };
    }

    function sanitizeSettings(raw, fallback = defaultSettings()) {
        const base = fallback || defaultSettings();
        const parsedDays = Number(raw && raw.days);
        const days = Math.max(
            28,
            Math.min(31, Number.isFinite(parsedDays) ? Math.round(parsedDays) : Number(base.days || 30))
        );

        return {
            id: "main",
            month: normalizeMonthKey(raw && raw.month, normalizeMonthKey(base.month)),
            income: toNonNegativeNumber(raw && raw.income, toNonNegativeNumber(base.income, 0)),
            fixed: toNonNegativeNumber(raw && raw.fixed, toNonNegativeNumber(base.fixed, 0)),
            savings: toNonNegativeNumber(raw && raw.savings, toNonNegativeNumber(base.savings, 0)),
            days
        };
    }

    function normalizeTransaction(raw, fallbackMonth = monthKey()) {
        if (!raw || typeof raw !== "object") return null;

        const id = String(raw.id || "").trim();
        const type = raw.type === "income" ? "income" : raw.type === "expense" ? "expense" : null;
        const amount = Number(raw.amount);

        if (!id || !type || !Number.isFinite(amount) || amount <= 0) {
            return null;
        }

        const dt = new Date(raw.createdAt || "");
        const createdAt = Number.isNaN(dt.getTime()) ? nowISO() : dt.toISOString();

        return {
            id,
            month: normalizeMonthKey(raw.month, fallbackMonth),
            type,
            amount,
            note: String(raw.note || "").trim().slice(0, 80),
            createdAt
        };
    }

    function openDB() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, DB_VERSION);

            req.onupgradeneeded = () => {
                const d = req.result;

                if (!d.objectStoreNames.contains(STORE_SETTINGS)) {
                    d.createObjectStore(STORE_SETTINGS, { keyPath: "id" });
                }

                if (!d.objectStoreNames.contains(STORE_TX)) {
                    const store = d.createObjectStore(STORE_TX, { keyPath: "id" });
                    store.createIndex("by_month", "month", { unique: false });
                    store.createIndex("by_type", "type", { unique: false });
                    store.createIndex("by_created", "createdAt", { unique: false });
                }
            };

            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    function tx(storeName, mode = "readonly") {
        const t = db.transaction(storeName, mode);
        return t.objectStore(storeName);
    }

    async function getSettings() {
        const store = tx(STORE_SETTINGS, "readonly");
        return new Promise((resolve, reject) => {
            const req = store.get("main");
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => reject(req.error);
        });
    }

    async function saveSettings(s) {
        const store = tx(STORE_SETTINGS, "readwrite");
        return new Promise((resolve, reject) => {
            const req = store.put(s);
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });
    }

    async function addTransaction(t) {
        const store = tx(STORE_TX, "readwrite");
        return new Promise((resolve, reject) => {
            const req = store.add(t);
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });
    }

    async function deleteTransaction(id) {
        const store = tx(STORE_TX, "readwrite");
        return new Promise((resolve, reject) => {
            const req = store.delete(id);
            req.onsuccess = () => resolve(true);
            req.onerror = () => reject(req.error);
        });
    }

    async function listTransactionsForMonth(mKey) {
        const store = tx(STORE_TX, "readonly");
        const idx = store.index("by_month");
        return new Promise((resolve, reject) => {
            const req = idx.getAll(IDBKeyRange.only(mKey));
            req.onsuccess = () => {
                const items = req.result || [];
                items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
                resolve(items);
            };
            req.onerror = () => reject(req.error);
        });
    }

    async function listAllTransactions() {
        const store = tx(STORE_TX, "readonly");
        return new Promise((resolve, reject) => {
            const req = store.getAll();
            req.onsuccess = () => {
                const items = req.result || [];
                items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
                resolve(items);
            };
            req.onerror = () => reject(req.error);
        });
    }

    function calcTotals() {
        const incomeBase = Number(settings.income || 0);
        const fixed = Number(settings.fixed || 0);
        const savings = Number(settings.savings || 0);
        const days = Math.max(28, Math.min(31, Number(settings.days || 30)));

        let incomeTx = 0;
        let expenseTx = 0;

        for (const t of allTx) {
            if (t.type === "income") {
                incomeTx += Number(t.amount || 0);
            } else {
                expenseTx += Number(t.amount || 0);
            }
        }

        const incomeTotal = incomeBase + incomeTx;
        const spendingBudget = Math.max(0, incomeTotal - fixed - savings);
        const remaining = spendingBudget - expenseTx;
        const daily = spendingBudget / days;

        return {
            incomeBase,
            incomeTx,
            incomeTotal,
            fixed,
            savings,
            spendingBudget,
            expenseTx,
            remaining,
            daily,
            days
        };
    }

    function setStatus(msg) {
        ui.statusLine.textContent = msg;
    }

    function renderStats() {
        const totals = calcTotals();

        ui.incomeValue.textContent = formatMoney(totals.incomeTotal);
        ui.fixedValue.textContent = formatMoney(totals.fixed);
        ui.savingsValue.textContent = formatMoney(totals.savings);
        ui.budgetValue.textContent = formatMoney(totals.spendingBudget);
        ui.remainingValue.textContent = formatMoney(totals.remaining);
        ui.dailyValue.textContent = formatMoney(totals.daily);

        const monthLabel = settings.month;
        const txCount = allTx.length;
        const warn = totals.remaining < 300 ? " ⚠️ Low remaining" : "";
        setStatus(`Month: ${monthLabel} • Transactions: ${txCount}${warn}`);
    }

    function renderList() {
        ui.txList.innerHTML = "";

        const shown = allTx.filter((t) => {
            if (filter === "all") return true;
            return t.type === filter;
        });

        if (shown.length === 0) {
            const empty = document.createElement("div");
            empty.className = "tx-item";
            empty.innerHTML = `
                <div class="tx-left">
                    <div class="tx-topline"><span class="badge">Empty</span> No transactions yet</div>
                    <div class="tx-meta">Add your first expense/income above.</div>
                </div>
                <div class="tx-amount">—</div>
            `;
            ui.txList.appendChild(empty);
            return;
        }

        for (const t of shown) {
            const item = document.createElement("div");
            item.className = "tx-item";

            const txType = t.type === "income" ? "income" : "expense";
            const badgeClass = txType === "income" ? "badge-income" : "badge-expense";
            const sign = txType === "income" ? "+" : "−";
            const when = new Date(t.createdAt).toLocaleString(undefined, {
                year: "numeric",
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit"
            });

            const note = (t.note || "").trim() || "(no note)";
            const left = document.createElement("div");
            left.className = "tx-left";

            const topLine = document.createElement("div");
            topLine.className = "tx-topline";

            const badge = document.createElement("span");
            badge.className = `badge ${badgeClass}`;
            badge.textContent = txType.toUpperCase();

            const noteText = document.createElement("span");
            noteText.textContent = note;

            topLine.appendChild(badge);
            topLine.appendChild(noteText);

            const meta = document.createElement("div");
            meta.className = "tx-meta";
            meta.textContent = when;

            const actions = document.createElement("div");
            actions.className = "tx-actions";

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.className = "link";
            deleteBtn.setAttribute("data-del", t.id);
            deleteBtn.textContent = "Delete";

            actions.appendChild(deleteBtn);
            left.appendChild(topLine);
            left.appendChild(meta);
            left.appendChild(actions);

            const amountEl = document.createElement("div");
            amountEl.className = "tx-amount";
            amountEl.appendChild(document.createTextNode(`${sign}${formatMoney(t.amount)} `));

            const currency = document.createElement("span");
            currency.className = "sar";
            currency.textContent = "SAR";
            amountEl.appendChild(currency);

            item.appendChild(left);
            item.appendChild(amountEl);

            ui.txList.appendChild(item);
        }

        ui.txList.querySelectorAll("[data-del]").forEach((el) => {
            el.addEventListener("click", async () => {
                const id = el.getAttribute("data-del");
                await deleteTransaction(id);
                await refreshMonth();
            });
        });
    }

    function syncSettingsForm() {
        ui.incomeInput.value = String(settings.income ?? "");
        ui.fixedInput.value = String(settings.fixed ?? "");
        ui.savingsInput.value = String(settings.savings ?? "");
        ui.daysInput.value = String(settings.days ?? "");
    }

    async function refreshMonth() {
        const currentMonth = settings.month;
        allTx = await listTransactionsForMonth(currentMonth);
        renderStats();
        renderList();
    }

    function uuid() {
        // Simple unique id without dependencies
        return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }

    function getChipButtons() {
        return Array.from(document.querySelectorAll(".chip"));
    }

    function setFilter(newFilter) {
        filter = newFilter;
        for (const btn of getChipButtons()) {
            btn.classList.toggle("chip-on", btn.dataset.filter === filter);
        }
        renderList();
    }

    async function resetMonth() {
        // Creates a new month key and keeps settings values.
        // Transactions remain stored but are separated by month key.
        settings.month = monthKey();
        await saveSettings(settings);
        syncSettingsForm();
        await refreshMonth();
    }

    function downloadJSON(filename, obj) {
        const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);

        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();

        URL.revokeObjectURL(url);
    }

    async function exportBackup() {
        const transactions = await listAllTransactions();
        const payload = {
            exportedAt: nowISO(),
            app: "Budget Pocket",
            version: 1,
            settings,
            transactions
        };

        const fname = `budget-pocket-backup-${settings.month}.json`;
        downloadJSON(fname, payload);
    }

    async function importBackup(file) {
        let payload = null;
        try {
            const text = await file.text();
            payload = JSON.parse(text);
        } catch (e) {
            throw new Error("Invalid JSON file.");
        }

        if (!payload || typeof payload !== "object" || !Array.isArray(payload.transactions)) {
            throw new Error("Invalid backup format.");
        }

        const fallbackSettings = sanitizeSettings(settings || defaultSettings(), defaultSettings());
        settings = sanitizeSettings(payload.settings || fallbackSettings, fallbackSettings);
        await saveSettings(settings);

        // Import transactions (skip duplicates by id across all months)
        const existing = await listAllTransactions();
        const existingIds = new Set(existing.map((t) => t.id));
        let importedCount = 0;

        for (const rawTx of payload.transactions) {
            const normalized = normalizeTransaction(rawTx, settings.month);
            if (!normalized || existingIds.has(normalized.id)) continue;
            await addTransaction(normalized);
            existingIds.add(normalized.id);
            importedCount += 1;
        }

        syncSettingsForm();
        await refreshMonth();
        setStatus(`Import complete: ${importedCount} new transaction(s).`);
    }

    function registerServiceWorker() {
        if (!("serviceWorker" in navigator)) return;

        window.addEventListener("load", async () => {
            try {
                await navigator.serviceWorker.register("./service-worker.js", { scope: "./" });
            } catch (e) {
                // Silent - app still works without SW
            }
        });
    }

    function wireUI() {
        ui.settingsForm.addEventListener("submit", async (e) => {
            e.preventDefault();

            const income = Number(ui.incomeInput.value || 0);
            const fixed = Number(ui.fixedInput.value || 0);
            const savings = Number(ui.savingsInput.value || 0);
            const days = Number(ui.daysInput.value || 30);

            settings.income = Math.max(0, income);
            settings.fixed = Math.max(0, fixed);
            settings.savings = Math.max(0, savings);
            settings.days = Math.max(28, Math.min(31, days || 30));

            await saveSettings(settings);
            await refreshMonth();
        });

        ui.txForm.addEventListener("submit", async (e) => {
            e.preventDefault();

            const type = ui.txType.value;
            const amount = Number(ui.txAmount.value || 0);
            const note = ui.txNote.value || "";

            if (!amount || amount <= 0) return;

            const t = {
                id: uuid(),
                month: settings.month,
                type,
                amount,
                note: note.trim(),
                createdAt: nowISO()
            };

            await addTransaction(t);

            ui.txAmount.value = "";
            ui.txNote.value = "";

            await refreshMonth();
        });

        ui.btnResetMonth.addEventListener("click", async () => {
            const ok = confirm("Reset month? This starts a new month view (old transactions stay in history).");
            if (!ok) return;
            await resetMonth();
        });

        ui.btnExport.addEventListener("click", async () => {
            await exportBackup();
        });

        ui.fileImport.addEventListener("change", async () => {
            const file = ui.fileImport.files && ui.fileImport.files[0];
            ui.fileImport.value = "";
            if (!file) return;

            try {
                await importBackup(file);
            } catch (e) {
                alert(`Import failed: ${e.message || e}`);
            }
        });

        ui.btnQuick55.addEventListener("click", () => {
            ui.txType.value = "expense";
            ui.txAmount.value = "55";
            ui.txNote.focus();
        });

        ui.btnQuick80.addEventListener("click", () => {
            ui.txType.value = "expense";
            ui.txAmount.value = "80";
            ui.txNote.focus();
        });

        getChipButtons().forEach((btn) => {
            btn.addEventListener("click", () => setFilter(btn.dataset.filter));
        });
    }

    async function bootstrap() {
        try {
            setStatus("Opening database…");
            db = await openDB();

            settings = await getSettings();
            if (!settings) {
                settings = defaultSettings();
                await saveSettings(settings);
            } else {
                settings = sanitizeSettings(settings, defaultSettings());
                // If month has changed, auto-roll to current month
                const current = monthKey();
                if (settings.month !== current) {
                    settings.month = current;
                }
                await saveSettings(settings);
            }

            syncSettingsForm();
            wireUI();
            await refreshMonth();
            setFilter("all");
            registerServiceWorker();
        } catch (e) {
            setStatus(`Error: ${e.message || e}`);
        }
    }

    bootstrap();
})();
