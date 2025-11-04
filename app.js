// Constants
const APP_FOLDER = "LaptopInwardOutward";
const INWARD_FOLDER = "Inward";
const OUTWARD_FOLDER = "Outward";
const SUMMARY_SHEET_NAME = "Summary";
const SCOPES = [
    "https://www.googleapis.com/auth/drive.file",
    "https://www.googleapis.com/auth/spreadsheets"
];

// DOM elements
const signinBtn = document.getElementById("btn-signin");
const signoutBtn = document.getElementById("btn-signout");
const authStatus = document.getElementById("auth-status");
const setupBtn = document.getElementById("btn-ensure-structure");
const setupStatus = document.getElementById("setup-status");

const inwardForm = document.getElementById("inward-form");
const inwardSubmit = inwardForm.querySelector('button[type="submit"]');
const inwardList = document.getElementById("inward-list");
const inwardSearch = document.getElementById("inward-search");
const refreshInwardBtn = document.getElementById("refresh-inward");

const outwardForm = document.getElementById("outward-form");
const outwardSubmit = outwardForm.querySelector('button[type="submit"]');
const outwardList = document.getElementById("outward-list");
const outwardSearch = document.getElementById("outward-search");
const refreshOutwardBtn = document.getElementById("refresh-outward");

const refreshSummaryBtn = document.getElementById("refresh-summary");
const summaryList = document.getElementById("summary-list");

// Globals
let tokenClient = null;
let accessToken = null;
let gapiReady = false;
let googleReady = false;

// Utility helpers
function setEnabled(el, enabled) {
    if (!el) return;
    el.disabled = !enabled;
}

function showMessage(el, message, type = "info") {
    if (!el) return;
    el.textContent = message;
    el.className = type;
}

function fmtDate(d) {
    if (!d) return "";
    if (typeof d === "string") return d;
    return d.toISOString().slice(0, 10);
}

// Google API init callbacks (called by script onload in index.html)
// window.gapiLoaded = async function () {
//     try {
//         await gapi.load("client", async () => {
//             await gapi.client.init({});
//             gapiReady = true;
//             maybeEnableUI();
//         });
//     } catch (e) {
//         console.error(e);
//     }
// };

window.gapiLoaded = async function () {
    try {
        await gapi.load("client", async () => {
            await gapi.client.init({});
            // Load Sheets + Drive API discovery docs
            await gapi.client.load("https://sheets.googleapis.com/$discovery/rest?version=v4");
            await gapi.client.load("https://www.googleapis.com/discovery/v1/apis/drive/v3/rest");
            gapiReady = true;
            maybeEnableUI();
        });
    } catch (e) {
        console.error(e);
    }
};

window.googleLoaded = function () {
    googleReady = true;
    const clientMeta = document.querySelector('meta[name="google-signin-client_id"]');
    const clientId = clientMeta ? clientMeta.content : "";
    if (!clientId) {
        console.error("Missing Google Client ID meta tag content");
        return;
    }
    tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPES.join(" "),
        callback: (response) => {
            accessToken = response.access_token;
            authStatus.textContent = "Signed in";
            signinBtn.style.display = "none";
            signoutBtn.style.display = "inline-block";
            maybeEnableUI();
        }
    });
    maybeEnableUI();
};

// If scripts already loaded before this file, run initializers now
try {
    if (window.__gapiScriptLoaded && typeof window.gapiLoaded === "function") {
        // Re-run to ensure client is initialized
        window.gapiLoaded();
    }
} catch (e) { console.error(e); }
try {
    if (window.__googleScriptLoaded && typeof window.googleLoaded === "function") {
        window.googleLoaded();
    }
} catch (e) { console.error(e); }

function maybeEnableUI() {
    const ready = gapiReady && googleReady;
    setEnabled(setupBtn, ready && !!accessToken);
    setEnabled(inwardSubmit, ready && !!accessToken);
    setEnabled(outwardSubmit, ready && !!accessToken);
    setEnabled(refreshInwardBtn, ready && !!accessToken);
    setEnabled(refreshOutwardBtn, ready && !!accessToken);
    setEnabled(refreshSummaryBtn, ready && !!accessToken);
}

signinBtn.addEventListener("click", () => {
    if (!tokenClient) {
        alert("Google auth is not ready yet. Please wait a moment and try again.");
        return;
    }
    tokenClient.requestAccessToken({ prompt: "consent" });
});

signoutBtn.addEventListener("click", () => {
    if (accessToken) {
        google.accounts.oauth2.revoke(accessToken);
        accessToken = null;
    }
    authStatus.textContent = "Signed out";
    signinBtn.style.display = "inline-block";
    signoutBtn.style.display = "none";
    maybeEnableUI();
});

// Drive Helpers
async function driveRequest(path, method = "GET", body) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
        method,
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json"
        },
        body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) throw new Error(await res.text());
    return res.json();
}

async function uploadGoogleSheet(name, parentFolderId, headers) {
    // Create a Google Sheet via Sheets API first, then move into folder
    const sheet = await gapi.client.sheets.spreadsheets.create({
        properties: { title: name }
    });
    const spreadsheetId = sheet.result.spreadsheetId;
    if (headers && headers.length) {
        await gapi.client.sheets.spreadsheets.values.update({
            spreadsheetId,
            range: "A1:Z1",
            valueInputOption: "RAW",
            resource: { values: [headers] }
        });
    }
    // Move file into folder
    await fetch(`https://www.googleapis.com/drive/v3/files/${spreadsheetId}?addParents=${parentFolderId}&removeParents=root&fields=id,parents`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${accessToken}` }
    });
    return spreadsheetId;
}

async function findOrCreateFolderByName(name, parentId = null) {
    const qParts = ["mimeType = 'application/vnd.google-apps.folder'", `name = '${name.replace(/'/g, "\\'")}'`, "trashed = false"];
    if (parentId) qParts.push(`'${parentId}' in parents`);
    const q = qParts.join(" and ");
    const res = await driveRequest(`files?q=${encodeURIComponent(q)}&fields=files(id,name)`);
    if (res.files && res.files.length) return res.files[0].id;
    const create = await fetch("https://www.googleapis.com/drive/v3/files", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: parentId ? [parentId] : undefined })
    });
    if (!create.ok) throw new Error(await create.text());
    const data = await create.json();
    return data.id;
}

async function listFilesInFolder(parentId, mimeType = null) {
    const qParts = ["trashed = false", `'${parentId}' in parents`];
    if (mimeType) qParts.push(`mimeType = '${mimeType}'`);
    const q = qParts.join(" and ");
    const res = await driveRequest(`files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType)`);
    return res.files || [];
}

// Sheets Helpers
async function appendRow(spreadsheetId, values) {
    await gapi.client.sheets.spreadsheets.values.append({
        spreadsheetId,
        range: "A:Z",
        valueInputOption: "USER_ENTERED",
        resource: { values: [values] }
    });
}

async function readAllRows(spreadsheetId) {
    const res = await gapi.client.sheets.spreadsheets.values.get({ spreadsheetId, range: "A:Z" });
    const rows = res.result.values || [];
    return rows;
}

// App state for folder and sheet IDs
const ids = {
    rootFolderId: null,
    inwardFolderId: null,
    outwardFolderId: null,
    summarySheetId: null
};

async function ensureStructure() {
    showMessage(setupStatus, "Ensuring folder and sheets...");
    ids.rootFolderId = await findOrCreateFolderByName(APP_FOLDER);
    ids.inwardFolderId = await findOrCreateFolderByName(INWARD_FOLDER, ids.rootFolderId);
    ids.outwardFolderId = await findOrCreateFolderByName(OUTWARD_FOLDER, ids.rootFolderId);

    // Summary sheet (single Google Sheet file named Summary)
    const existing = await listFilesInFolder(ids.rootFolderId, "application/vnd.google-apps.spreadsheet");
    const summary = existing.find(f => f.name === SUMMARY_SHEET_NAME);
    if (summary) {
        ids.summarySheetId = summary.id;
    } else {
        ids.summarySheetId = await uploadGoogleSheet(SUMMARY_SHEET_NAME, ids.rootFolderId, [
            ["brand", "configuration", "indate", "inqty", "outdate", "outqty", "remaining"]
        ].flat());
        // Note: header row inserted above
    }
    showMessage(setupStatus, "Ready.", "success");
}

// setupBtn.addEventListener("click", async () => {
//     try {
//         await ensureStructure();
//         await populateOutwardBrands();
//         await refreshAll();
//     } catch (e) {
//         console.error(e);
//         showMessage(setupStatus, e.message || String(e), "error");
//     }
// });

setupBtn.addEventListener("click", async () => {
    try {
        showMessage(setupStatus, "Creating folders and sheets...");
        await ensureStructure();
        await populateOutwardBrands();
        await refreshAll();
        showMessage(setupStatus, "Setup completed successfully ✅", "success");
    } catch (e) {
        console.error("Setup error details:", e);

        let msg = "Unknown error occurred";
        if (e.result && e.result.error && e.result.error.message) {
            msg = e.result.error.message;
        } else if (e.message) {
            msg = e.message;
        } else {
            msg = JSON.stringify(e);
        }

        showMessage(setupStatus, msg, "error");
        alert("Setup failed: " + msg);
    }
});


async function findOrCreateBrandSheet(brand, folderId) {
    const files = await listFilesInFolder(folderId, "application/vnd.google-apps.spreadsheet");
    const found = files.find(f => f.name.toLowerCase() === `${brand.toLowerCase()}`);
    if (found) return found.id;
    const headers = ["brand", "mtm", "configuration", "date", "qty", "bag", "nlc"];
    return await uploadGoogleSheet(brand, folderId, headers);
}

async function listBrandSheets(folderId) {
    const files = await listFilesInFolder(folderId, "application/vnd.google-apps.spreadsheet");
    return files.map(f => ({ id: f.id, name: f.name }));
}

// Populate outward brand dropdown based on inward brands present
async function populateOutwardBrands() {
    if (!ids.inwardFolderId) return;
    const brandSheets = await listBrandSheets(ids.inwardFolderId);
    const select = document.getElementById("outward-brand");
    const current = select.value;
    select.innerHTML = '<option value="">Select brand (from Inward)</option>';
    brandSheets
        .sort((a, b) => a.name.localeCompare(b.name))
        .forEach(b => {
            const opt = document.createElement("option");
            opt.value = b.name;
            opt.textContent = b.name;
            select.appendChild(opt);
        });
    if (brandSheets.some(b => b.name === current)) select.value = current;
}

// Inward submit
// inwardForm.addEventListener("submit", async (e) => {
//     e.preventDefault();
//     try {
//         if (!ids.inwardFolderId) await ensureStructure();
//         const brand = document.getElementById("inward-brand").value.trim();
//         const mtm = document.getElementById("inward-mtm").value.trim();
//         const configuration = document.getElementById("inward-config").value.trim();
//         const date = fmtDate(document.getElementById("inward-date").value);
//         const qty = Number(document.getElementById("inward-qty").value);
//         const bag = document.getElementById("inward-bag").value;
//         const nlc = document.getElementById("inward-nlc").value.trim();

//         const sheetId = await findOrCreateBrandSheet(brand, ids.inwardFolderId);
//         await appendRow(sheetId, [brand, mtm, configuration, date, qty, bag, nlc]);

//         await populateOutwardBrands();
//         await updateSummaryForBrand(brand);
//         await refreshInwardList(brand);
//         inwardForm.reset();
//     } catch (e) {
//         alert(e.message || String(e));
//     }
// });

inwardForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = inwardForm.querySelector('button[type="submit"]');
    setEnabled(submitBtn, false); // 🔒 Disable button immediately

    try {
        if (!ids.inwardFolderId) await ensureStructure();
        const brand = document.getElementById("inward-brand").value.trim();
        const mtm = document.getElementById("inward-mtm").value.trim();
        const configuration = document.getElementById("inward-config").value.trim();
        const date = fmtDate(document.getElementById("inward-date").value);
        const qty = Number(document.getElementById("inward-qty").value);
        const bag = document.getElementById("inward-bag").value;
        const nlc = document.getElementById("inward-nlc").value.trim();

        // Show temporary feedback to user
        showMessage(setupStatus, "Saving Inward entry...", "info");

        const sheetId = await findOrCreateBrandSheet(brand, ids.inwardFolderId);
        await appendRow(sheetId, [brand, mtm, configuration, date, qty, bag, nlc]);

        await populateOutwardBrands();
        await updateSummaryForBrand(brand);
        await refreshInwardList(brand);

        inwardForm.reset();
        document.getElementById("inward-date").value = new Date().toISOString().slice(0, 10);
        showMessage(setupStatus, "Inward entry saved successfully ✅", "success");
    } catch (e) {
        alert(e.message || String(e));
    } finally {
        // 🔓 Re-enable button after a short delay (to prevent rapid clicks)
        setTimeout(() => setEnabled(submitBtn, true), 1500);
    }
});


// Outward submit with validation
// outwardForm.addEventListener("submit", async (e) => {
//     e.preventDefault();
//     try {
//         if (!ids.outwardFolderId || !ids.inwardFolderId) await ensureStructure();
//         const brand = document.getElementById("outward-brand").value.trim();
//         const mtm = document.getElementById("outward-mtm").value.trim();
//         const configuration = document.getElementById("outward-config").value.trim();
//         const date = fmtDate(document.getElementById("outward-date").value);
//         const qty = Number(document.getElementById("outward-qty").value);
//         const bag = document.getElementById("outward-bag").value;
//         const nlc = document.getElementById("outward-nlc").value.trim();

//         // Validation: outward qty cannot exceed remaining quantity
//         const remaining = await getRemainingQtyForBrand(brand);
//         if (qty > remaining) {
//             throw new Error(`Outward qty (${qty}) cannot exceed remaining (${remaining}) for ${brand}.`);
//         }

//         const sheetId = await findOrCreateBrandSheet(brand, ids.outwardFolderId);
//         await appendRow(sheetId, [brand, mtm, configuration, date, qty, bag, nlc]);

//         await updateSummaryForBrand(brand);
//         await refreshOutwardList(brand);
//         outwardForm.reset();
//     } catch (e) {
//         alert(e.message || String(e));
//     }
// });

outwardForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = outwardForm.querySelector('button[type="submit"]');
    setEnabled(submitBtn, false); // 🔒 Disable button immediately

    try {
        if (!ids.outwardFolderId || !ids.inwardFolderId) await ensureStructure();
        const brand = document.getElementById("outward-brand").value.trim();
        const mtm = document.getElementById("outward-mtm").value.trim();
        const configuration = document.getElementById("outward-config").value.trim();
        const date = fmtDate(document.getElementById("outward-date").value);
        const qty = Number(document.getElementById("outward-qty").value);
        const bag = document.getElementById("outward-bag").value;
        const nlc = document.getElementById("outward-nlc").value.trim();

        // Temporary message while saving
        showMessage(setupStatus, "Saving Outward entry...", "info");

        // Validation: outward qty cannot exceed remaining quantity
        const remaining = await getRemainingQtyForBrand(brand);
        if (qty > remaining) {
            throw new Error(`Outward qty (${qty}) cannot exceed remaining (${remaining}) for ${brand}.`);
        }

        const sheetId = await findOrCreateBrandSheet(brand, ids.outwardFolderId);
        await appendRow(sheetId, [brand, mtm, configuration, date, qty, bag, nlc]);

        await updateSummaryForBrand(brand);
        await refreshOutwardList(brand);

        outwardForm.reset();
        document.getElementById("outward-date").value = new Date().toISOString().slice(0, 10);
        showMessage(setupStatus, "Outward entry saved successfully ✅", "success");
    } catch (e) {
        alert(e.message || String(e));
    } finally {
        // 🔓 Re-enable button after short delay
        setTimeout(() => setEnabled(submitBtn, true), 1500);
    }
});


async function getRemainingQtyForBrand(brand) {
    const inwardSheetId = await findOrCreateBrandSheet(brand, ids.inwardFolderId);
    const outwardSheetIdMaybe = (await listBrandSheets(ids.outwardFolderId)).find(b => b.name.toLowerCase() === brand.toLowerCase());
    const inwardRows = await readAllRows(inwardSheetId);
    const outRows = outwardSheetIdMaybe ? await readAllRows(outwardSheetIdMaybe.id) : [];

    const inwardQty = inwardRows.slice(1).reduce((sum, r) => sum + Number(r[4] || 0), 0);
    const outwardQty = (outRows.slice(1) || []).reduce((sum, r) => sum + Number(r[4] || 0), 0);
    return Math.max(0, inwardQty - outwardQty);
}

async function updateSummaryForBrand(brand) {
    // Recompute totals and append a new summary row entry (latest transaction snapshot)
    const inwardSheetId = await findOrCreateBrandSheet(brand, ids.inwardFolderId);
    const outwardSheetIdMaybe = (await listBrandSheets(ids.outwardFolderId)).find(b => b.name.toLowerCase() === brand.toLowerCase());
    const inwardRows = await readAllRows(inwardSheetId);
    const outRows = outwardSheetIdMaybe ? await readAllRows(outwardSheetIdMaybe.id) : [];

    const totalIn = inwardRows.slice(1).reduce((sum, r) => sum + Number(r[4] || 0), 0);
    const totalOut = (outRows.slice(1) || []).reduce((sum, r) => sum + Number(r[4] || 0), 0);
    const remaining = Math.max(0, totalIn - totalOut);

    // For summary, we will append a row reflecting the totals at this time; keeping history
    const lastIn = inwardRows[inwardRows.length - 1] || [];
    const lastOut = outRows[outRows.length - 1] || [];
    const configuration = (lastIn[2] || lastOut[2] || "");
    const indate = lastIn[3] || "";
    const outdate = lastOut[3] || "";
    const inqty = totalIn;
    const outqty = totalOut;
    await appendRow(ids.summarySheetId, [brand, configuration, indate, inqty, outdate, outqty, remaining]);
}

// Rendering lists with search
inwardSearch.addEventListener("input", () => renderTableFilter(inwardList, inwardSearch.value));
outwardSearch.addEventListener("input", () => renderTableFilter(outwardList, outwardSearch.value));

function renderTableFilter(container, query) {
    const table = container.querySelector("table");
    if (!table) return;
    const q = (query || "").toLowerCase();
    const rows = Array.from(table.querySelectorAll("tbody tr"));
    rows.forEach(row => {
        const text = row.textContent.toLowerCase();
        row.style.display = text.includes(q) ? "" : "none";
    });
}

refreshInwardBtn.addEventListener("click", async () => {
    await refreshInwardList();
});

refreshOutwardBtn.addEventListener("click", async () => {
    await refreshOutwardList();
});

refreshSummaryBtn.addEventListener("click", async () => {
    await refreshSummaryList();
});

async function refreshInwardList(targetBrand = null) {
    inwardList.innerHTML = "Loading...";
    const brands = await listBrandSheets(ids.inwardFolderId);
    const tables = [];
    for (const b of brands) {
        if (targetBrand && b.name.toLowerCase() !== targetBrand.toLowerCase()) continue;
        const rows = await readAllRows(b.id);
        tables.push(renderSheetTable(b.name, ["brand", "mtm", "configuration", "date", "qty", "bag", "nlc"], rows));
    }
    inwardList.innerHTML = tables.join("");
    renderTableFilter(inwardList, inwardSearch.value);
}

async function refreshOutwardList(targetBrand = null) {
    outwardList.innerHTML = "Loading...";
    const brands = await listBrandSheets(ids.outwardFolderId);
    const tables = [];
    for (const b of brands) {
        if (targetBrand && b.name.toLowerCase() !== targetBrand.toLowerCase()) continue;
        const rows = await readAllRows(b.id);
        tables.push(renderSheetTable(b.name, ["brand", "mtm", "configuration", "date", "qty", "bag", "nlc"], rows));
    }
    outwardList.innerHTML = tables.join("");
    renderTableFilter(outwardList, outwardSearch.value);
}

async function refreshSummaryList() {
    summaryList.innerHTML = "Loading...";
    const rows = await readAllRows(ids.summarySheetId);
    summaryList.innerHTML = renderSheetTable("Summary", ["brand", "configuration", "indate", "inqty", "outdate", "outqty", "remaining"], rows);
}

async function refreshAll() {
    await refreshInwardList();
    await refreshOutwardList();
    await refreshSummaryList();
}

function renderSheetTable(title, headers, rows) {
    const safeRows = rows && rows.length ? rows : [headers];
    const bodyRows = safeRows.slice(1).map(r => `<tr>${headers.map((_, i) => `<td>${escapeHtml(r[i] ?? "")}</td>`).join("")}</tr>`).join("");
    const thead = `<thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead>`;
    const tbody = `<tbody>${bodyRows}</tbody>`;
    return `<h3>${escapeHtml(title)}</h3><div class="note">${safeRows.length - 1} rows</div><table>${thead}${tbody}</table>`;
}

function escapeHtml(s) {
    return String(s)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

// Loaders for Google APIs
window.gapiLoaded = window.gapiLoaded || function () { };
window.googleLoaded = window.googleLoaded || function () { };


