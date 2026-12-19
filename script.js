import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore, collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc, updateDoc, runTransaction, writeBatch } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

// ==========================================
// 1. CONFIGURATION FIREBASE
// ==========================================
const firebaseConfig = {
    apiKey: "AIzaSyBN6FZF8IsUVxR9MZLFP14Rr-MAZ6hVvzQ",
    authDomain: "hairtisticbarber.firebaseapp.com",
    projectId: "hairtisticbarber",
    storageBucket: "hairtisticbarber.firebasestorage.app",
    messagingSenderId: "414584902601",
    appId: "1:414584902601:web:f21b9e62d1ea4d144c0e18",
    measurementId: "G-CFE4JXP1VD"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app); 

// Variables Globales
let salesData = [];
let stockData = [];
let panier = [];
let clientsData = [];
let expensesData = []; 
let clientsLoaded = false;
let salesLoaded = false;
let stockLoaded = false;

// ==========================================
// 2. SÉCURITÉ & AUTHENTIFICATION
// ==========================================

const currentPage = window.location.pathname;
const isLoginPage = /\/admin\/login/i.test(currentPage);
const isAdminPage = /\/admin\//i.test(currentPage) && !isLoginPage;

onAuthStateChanged(auth, (user) => {
    if (isAdminPage && !user) {
        window.location.href = "login.html";
    } else if (user && isLoginPage) {
        window.location.href = "Dashboard.html";
    } else if (user && isAdminPage) {
        startAdminListeners();
    }
});

window.logoutAdmin = () => {
    signOut(auth).then(() => {
        window.location.href = "login.html";
    });
};

// ==========================================
// 3. INTERFACE (icônes, fenêtres, messages)
// ==========================================
const ICONS = new URL('image/icons.svg', import.meta.url).href;
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="${ICONS}#${name}"></use></svg>`;
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => `${(n || 0).toLocaleString('fr-FR')}\u00a0F`;
const byId = (id) => document.getElementById(id);
const setText = (id, text) => { const el = byId(id); if (el) el.innerText = text; };
const emptyRow = (cols, text) => `<tr class="empty"><td colspan="${cols}">${text}</td></tr>`;

let lastFocused = null;

window.toggleModal = (id) => {
    const m = byId(id);
    if (!m) return;
    const opening = m.style.display !== "block";
    m.style.display = opening ? "block" : "none";
    document.body.classList.toggle('modal-open', opening);
    if (opening) {
        lastFocused = document.activeElement;
        const form = m.querySelector('form');
        if (form) formError(form, '');
        m.scrollTop = 0;
        m.querySelector('.modal-content')?.focus();
    } else {
        lastFocused?.focus?.();
    }
};

// Échap ferme la fenêtre. Un clic à côté aussi, sauf dans l'admin (pour ne pas perdre la saisie)
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const confirmBox = document.querySelector('.confirm');
    if (confirmBox) { confirmBox.remove(); return; }
    const open = [...document.querySelectorAll('.modal')].find(m => m.style.display === "block");
    if (open) window.toggleModal(open.id);
});
document.addEventListener('mousedown', (e) => {
    if (!isAdminPage && e.target.classList?.contains('modal')) window.toggleModal(e.target.id);
});

function setNow(dateId, timeId) {
    const now = new Date();
    const two = (n) => String(n).padStart(2, '0');
    byId(dateId).value = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
    byId(timeId).value = `${two(now.getHours())}:${two(now.getMinutes())}`;
}

function updateLiveDate() {
    setText('live-date', new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
}

function notify(message, type = 'ok') {
    document.querySelector('.toast')?.remove();
    const toast = document.createElement('div');
    toast.className = type === 'error' ? 'toast is-error' : 'toast';
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.innerHTML = `${type === 'error' ? icon('circle-alert') : icon('check')}<span>${esc(message)}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), type === 'error' ? 6000 : 3500);
}

function errorText(err) {
    if (err.code === 'permission-denied') return "Accès refusé. Reconnectez-vous, puis réessayez.";
    if (err.code === 'unavailable') return "Pas de connexion internet. Vérifiez le réseau, puis réessayez.";
    return err.message;
}

function formError(form, message) {
    let box = form.querySelector('.form-error');
    if (!message) { box?.remove(); return; }
    if (!box) {
        box = document.createElement('p');
        box.className = 'form-error';
        box.setAttribute('role', 'alert');
        form.querySelector('[type="submit"]').before(box);
    }
    box.innerText = message;
}

// Bloque le bouton pendant l'enregistrement (évite les doublons) et affiche les erreurs dans le formulaire
function onSubmit(formId, save) {
    const form = byId(formId);
    if (!form) return;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('[type="submit"]');
        if (btn.disabled) return;
        formError(form, '');
        btn.disabled = true;
        const slow = setTimeout(() => formError(form, "La connexion est lente. Gardez cette page ouverte, l'enregistrement est en cours."), 8000);
        let error = '';
        try { await save(form); } catch (err) { error = errorText(err); }
        clearTimeout(slow);
        formError(form, error);
        btn.disabled = false;
    });
}

window.showConfirmModal = (message, onConfirm, confirmLabel = "Supprimer") => {
    const overlay = document.createElement('div');
    overlay.className = 'modal confirm';
    overlay.style.display = 'block';
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Confirmation');
    overlay.innerHTML = `
        <div class="modal-content">
            <p>${esc(message)}</p>
            <div class="confirm-actions">
                <button type="button" class="btn btn-outline" id="btn-cancel">Annuler</button>
                <button type="button" class="btn ${confirmLabel === "Supprimer" ? 'btn-danger' : 'btn-primary'}" id="btn-confirm">${esc(confirmLabel)}</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    byId('btn-cancel').focus();
    byId('btn-cancel').onclick = () => overlay.remove();
    byId('btn-confirm').onclick = async () => {
        overlay.remove();
        try { await onConfirm(); } catch (err) { notify(errorText(err), 'error'); }
    };
};

// ==========================================
// 3 BIS. CODES CLIENTS (HB-0001, HB-0002, ...)
// ==========================================
const CLIENT_CODE_PREFIX = "HB-";
const formatClientCode = (n) => CLIENT_CODE_PREFIX + String(n).padStart(4, '0');

// Accepte "HB-0012", "hb12" ou "HB-0012 · Kossi" et renvoie 12 (0 si ce n'est pas un code)
const parseClientCode = (text) => {
    const m = /^\s*HB-?\s*(\d+)(?=\s|$)/i.exec(text || '');
    return m ? parseInt(m[1], 10) : 0;
};

// « unknown », « unkown », « inconnu »… ne sont pas de vrais clients : ce sont des clients de passage
const UNKNOWN_NAME = /^(client\s+)?(unknown?|unkn?own?|uknown|unknwon|inconnue?|passant|de passage)$/i;
const isUnknownName = (name) => UNKNOWN_NAME.test((name || '').trim());
const sameName = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

const clientLabel = (c) => c.code ? `${c.code} · ${c.nom}` : c.nom;
const codeBadge = (code) => code ? `<span class="client-code">${esc(code)}</span>` : '';

// On tient compte des ventes pour ne pas redonner le code d'un client supprimé
const nextClientNumber = () => {
    let max = 0;
    clientsData.forEach(c => { max = Math.max(max, parseClientCode(c.code)); });
    salesData.forEach(s => { max = Math.max(max, parseClientCode(s.clientCode)); });
    return max + 1;
};

// Le code sert d'identifiant du document : deux appareils ne peuvent pas créer le même
async function createClient(data) {
    data = { ...data, nom: data.nom.trim() };
    if (isUnknownName(data.nom)) throw new Error("Un client inconnu ne prend pas de code. Laissez le nom vide : la coupe sera notée « Client de passage ».");
    if (!clientsLoaded || !salesLoaded) throw new Error("Le répertoire est encore en cours de chargement, réessayez dans un instant.");
    for (let n = nextClientNumber(); ; n++) {
        const code = formatClientCode(n);
        const ref = doc(db, "clients", code);
        const created = await runTransaction(db, async (tx) => {
            if ((await tx.get(ref)).exists()) return false;
            tx.set(ref, { ...data, code, timestamp: new Date() });
            return true;
        });
        if (created) return code;
    }
}

// Retrouve le client à partir de ce qui est tapé (code ou nom)
function resolveClient(text) {
    const value = (text || '').trim();
    const num = parseClientCode(value);
    if (num) {
        const client = clientsData.find(c => parseClientCode(c.code) === num);
        return client ? { client } : { error: `Aucun client avec le code ${formatClientCode(num)}.` };
    }
    const matches = clientsData.filter(c => sameName(c.nom, value));
    if (matches.length > 1) {
        return { error: `Plusieurs clients s'appellent "${value}". Choisissez le bon avec son code : ${matches.map(c => c.code || 'sans code').join(', ')}.` };
    }
    return { client: matches[0] || null };
}

// Client d'une vente : par son code, sinon par son nom s'il n'y a pas d'homonyme
function clientOfSale(s) {
    if (s.clientCode) return clientsData.find(c => c.code === s.clientCode) || null;
    const matches = clientsData.filter(c => sameName(c.nom, s.client));
    return matches.length === 1 ? matches[0] : null;
}
const saleCode = (s) => s.clientCode || clientOfSale(s)?.code || '';

// Donne un code aux clients enregistrés avant cette fonctionnalité, du plus ancien au plus récent
window.assignMissingCodes = () => {
    const missing = clientsData.filter(c => !c.code).reverse();
    if (missing.length === 0 || !salesLoaded) return;
    window.showConfirmModal(`Donner un code aux clients qui n'en ont pas encore (${missing.length}) ?`, async () => {
        try {
            let n = nextClientNumber();
            for (let i = 0; i < missing.length; i += 400) {
                const batch = writeBatch(db);
                missing.slice(i, i + 400).forEach(c => batch.update(doc(db, "clients", c.id), { code: formatClientCode(n++) }));
                await batch.commit();
            }
            notify("Tous les clients ont maintenant un code");
        } catch (err) { notify(errorText(err), 'error'); }
    }, "Attribuer");
};

const unknownClients = () => clientsData.filter(c => isUnknownName(c.nom));

// Retire les fiches « unknown » et note leurs coupes en client de passage (montants et dates inchangés)
window.cleanUnknownClients = () => {
    const clients = unknownClients();
    if (clients.length === 0 || !salesLoaded) return;
    const codes = clients.map(c => c.code).filter(Boolean);
    const sales = salesData.filter(s => s.client !== "Client Passant" && (codes.includes(s.clientCode) || isUnknownName(s.client)));
    window.showConfirmModal(`Retirer ${clients.length} fiche(s) sans vrai nom (${codes.join(', ')}) ? Leurs ${sales.length} coupes restent dans la caisse, notées « Client de passage ».`, async () => {
        try {
            // Les coupes d'abord, les fiches en dernier : en cas de coupure, le bouton reste là pour recommencer
            const steps = [
                ...sales.map(s => (batch) => batch.update(doc(db, "sales", s.id), { client: "Client Passant", clientCode: null })),
                ...clients.map(c => (batch) => batch.delete(doc(db, "clients", c.id)))
            ];
            for (let i = 0; i < steps.length; i += 400) {
                const batch = writeBatch(db);
                steps.slice(i, i + 400).forEach(step => step(batch));
                await batch.commit();
            }
            notify("Clients inconnus retirés du répertoire");
        } catch (err) { notify(errorText(err), 'error'); }
    }, "Retirer");
};

// ==========================================
// 4. STATISTIQUES GLOBALES
// ==========================================
window.updateGlobalStats = () => {
    const totalCA = salesData.reduce((sum, s) => sum + s.price, 0);
    const totalExp = expensesData.reduce((sum, e) => sum + e.amount, 0);
    const net = totalCA - totalExp;
    setText('grand-total', money(totalCA));
    setText('total-expenses', money(totalExp));
    setText('net-profit', money(net));
    byId('net-profit')?.classList.toggle('is-negative', net < 0);
    setText('stat-clients-count', clientsData.length);
    setText('stat-products-count', stockData.length);
    setText('avg-client', money(salesData.length ? Math.round(totalCA / salesData.length) : 0));
};

// ==========================================
// 5. ENREGISTREMENT D'UNE COUPE
// ==========================================
async function saveSale(form) {
    const saleId = byId('edit-sale-id').value;
    const typedName = byId('client-name').value.trim();
    const typedClient = isUnknownName(typedName) ? '' : typedName;
    const found = typedClient ? resolveClient(typedClient) : { client: null };
    if (found.error) throw new Error(found.error);

    const rawDate = byId('date-input').value;
    const rawTime = byId('time-input').value;
    const [year, month, day] = rawDate.split('-');
    const sale = {
        client: found.client ? found.client.nom : (typedClient || "Client Passant"),
        clientCode: found.client?.code || null,
        service: byId('service-select').value,
        price: parseInt(byId('price-input').value),
        payment: byId('payment-method').value,
        status: "Payé",
        date: `${day}/${month}/${year}`,
        time: rawTime,
        timestamp: new Date(`${rawDate}T${rawTime}`)
    };

    if (saleId) await updateDoc(doc(db, "sales", saleId), sale);
    else await addDoc(collection(db, "sales"), sale);

    window.toggleModal('modal-coupe');
    form.reset();
    byId('edit-sale-id').value = '';
    notify(saleId ? "Coupe modifiée" : "Coupe enregistrée");
}

// ==========================================
// 6. TABLEAUX DE L'ADMIN
// ==========================================
const stockBadge = (qty) => qty <= 0 ? '<span class="badge badge-out">Rupture</span>'
    : qty < 5 ? '<span class="badge badge-low">Stock faible</span>'
    : '<span class="badge badge-ok">En stock</span>';

// Pagination : chaque liste garde sa page en cours, même quand la base se met à jour
const PAGE_SIZE = 10;
const listPages = {};
const listRenderers = {
    'full-sales-table': () => renderTables(),
    'stock-table': () => renderTables(),
    'clients-table': () => renderClientsTable(),
    'expenses-table': () => renderExpensesTable()
};

// Toujours 7 cases au plus : 1 … 4 5 6 … 12
function pageNumbers(current, total) {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    if (current <= 4) return [1, 2, 3, 4, 5, null, total];
    if (current >= total - 3) return [1, null, total - 4, total - 3, total - 2, total - 1, total];
    return [1, null, current - 1, current, current + 1, null, total];
}

function renderList(id, items, rowHtml, emptyHtml) {
    const tbody = byId(id);
    const total = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const page = listPages[id] = Math.min(Math.max(1, listPages[id] || 1), total);
    const start = (page - 1) * PAGE_SIZE;
    tbody.innerHTML = items.slice(start, start + PAGE_SIZE).map(rowHtml).join('') || emptyHtml;

    const table = tbody.closest('table');
    let nav = table.nextElementSibling;
    if (!nav) {
        nav = document.createElement('nav');
        nav.className = 'pager';
        nav.tabIndex = -1;
        nav.setAttribute('aria-label', 'Pages de la liste');
        table.after(nav);
    }
    nav.hidden = total === 1;
    const arrow = (target, name, label, off) =>
        `<button type="button" class="icon-btn" data-go="${name}" onclick="goToPage('${id}', ${target}, '${name}')" aria-label="${label}" ${off ? 'disabled' : ''}>${icon(name)}</button>`;
    nav.innerHTML = `
        <p>${start + 1} à ${Math.min(start + PAGE_SIZE, items.length)} sur ${items.length}</p>
        <div class="pager-nav">
            ${arrow(page - 1, 'chevron-left', 'Page précédente', page === 1)}
            <span class="pager-short">Page ${page} sur ${total}</span>
            ${pageNumbers(page, total).map(n => n === null ? '<span class="pager-gap">…</span>'
                : `<button type="button" class="pager-num" onclick="goToPage('${id}', ${n})" aria-label="Page ${n}" ${n === page ? 'aria-current="page"' : ''}>${n}</button>`).join('')}
            ${arrow(page + 1, 'chevron-right', 'Page suivante', page === total)}
        </div>`;
}

window.goToPage = (id, page, from) => {
    listPages[id] = page;
    listRenderers[id]();
    const panel = byId(id).closest('.panel');
    const nav = panel.querySelector('.pager');
    // Le bouton cliqué vient d'être redessiné : on lui rend le focus du clavier
    const next = nav.querySelector(from ? `[data-go="${from}"]:not(:disabled)` : '[aria-current]');
    (next || nav).focus({ preventScroll: true });
    if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start' });
};

const rowActions = (editFn, deleteFn, id, label) => `
    <button type="button" class="icon-btn edit" onclick="${editFn}('${id}')" aria-label="Modifier ${esc(label)}" title="Modifier">${icon('pencil')}</button>
    <button type="button" class="icon-btn delete" onclick="${deleteFn}('${id}')" aria-label="Supprimer ${esc(label)}" title="Supprimer">${icon('trash-2')}</button>`;

function saleCells(s) {
    const code = saleCode(s);
    const isKnown = s.clientCode || clientsData.some(c => sameName(c.nom, s.client));
    const addBtn = (clientsLoaded && !isKnown && !isUnknownName(s.client))
        ? `<button type="button" class="icon-btn" onclick="quickAddClientFromSale('${s.id}')" aria-label="Ajouter ${esc(s.client)} au répertoire" title="Ajouter au répertoire">${icon('user-plus')}</button>`
        : '';
    return {
        code: `<td class="${code ? '' : 'is-blank'}">${codeBadge(code)}</td>`,
        client: `<td class="c-main">${s.client === "Client Passant" ? 'Client de passage' : esc(s.client)}</td>`,
        service: `<td>${esc(s.service)}</td>`,
        amount: `<td class="c-amount">${money(s.price)}</td>`,
        actions: `<td class="c-actions">${addBtn}${rowActions('openEditSale', 'deleteSale', s.id, `la coupe de ${s.client}`)}</td>`
    };
}

const shownSales = () => window.filteredSales || salesData;

function saleRow(s) {
    const c = saleCells(s);
    return `<tr><td>${esc(s.date)}</td><td>${esc(s.time)}</td>${c.code}${c.client}${c.service}<td>${esc(s.payment)}</td>${c.amount}${c.actions}</tr>`;
}

function renderTables() {
    const homeTable = byId('home-sales-table');
    if (homeTable && salesLoaded) {
        homeTable.innerHTML = salesData.slice(0, 5).map(s => {
            const c = saleCells(s);
            return `<tr><td>${esc(s.date?.slice(0, 5))} à ${esc(s.time)}</td>${c.code}${c.client}${c.service}${c.amount}${c.actions}</tr>`;
        }).join('') || emptyRow(6, "Aucune coupe enregistrée. Commencez avec « Nouvelle coupe ».");
    }

    if (byId('full-sales-table') && salesLoaded) {
        renderList('full-sales-table', shownSales(), saleRow,
            emptyRow(8, salesData.length ? "Aucune vente ne correspond à cette recherche." : "Aucune vente enregistrée."));
    }

    if (byId('stock-table') && stockLoaded) {
        renderList('stock-table', stockData, p => `
            <tr>
                <td class="c-photo"><img src="${esc(p.image)}" alt=""></td>
                <td class="c-main">${esc(p.name)}</td>
                <td data-label="Quantité :">${p.quantity}</td>
                <td>${stockBadge(p.quantity)}</td>
                <td class="c-amount">${money(p.price)}</td>
                <td class="c-actions">${rowActions('openEditProduct', 'deleteProduct', p.id, p.name)}</td>
            </tr>`, emptyRow(6, "Aucun produit. Ajoutez le premier avec « Nouveau produit »."));
    }

    renderTopClients();
}

function renderTopClients() {
    const tbody = byId('top-clients-table');
    if (!tbody || !salesLoaded) return;

    const totals = {};
    salesData.forEach(s => {
        const known = clientOfSale(s);
        const name = known ? clientLabel(known) : (s.client || "Client Passant");
        // Les clients de passage ne comptent pas dans le classement
        if (name !== "Client Passant") totals[name] = (totals[name] || 0) + s.price;
    });

    tbody.innerHTML = Object.entries(totals).sort(([, a], [, b]) => b - a).slice(0, 5).map(([name, total], i) => `
        <tr><td class="c-rank">${i + 1}</td><td class="c-main">${esc(name)}</td><td class="c-amount">${money(total)}</td></tr>`
    ).join('') || emptyRow(3, "Le classement apparaîtra après les premières coupes.");
}

function applySalesFilter() {
    const search = byId('search-client').value.trim().toLowerCase();
    const payment = byId('filter-payment').value;
    window.filteredSales = salesData.filter(s =>
        (s.client.toLowerCase().includes(search) || saleCode(s).toLowerCase().includes(search)) &&
        (payment === 'all' || s.payment === payment)
    );
    renderTables();
}

window.filterSales = () => {
    listPages['full-sales-table'] = 1;
    applySalesFilter();
};

window.exportToExcel = () => {
    if (typeof XLSX === 'undefined') { notify("L'export n'est pas encore prêt. Réessayez dans un instant.", 'error'); return; }
    // Copie du tableau avec toutes les pages, sans la colonne des boutons
    const table = (byId('full-sales-table') || byId('home-sales-table')).closest("table").cloneNode(true);
    if (byId('full-sales-table')) table.querySelector('tbody').innerHTML = shownSales().map(saleRow).join('');
    table.querySelectorAll('.c-actions').forEach(cell => cell.remove());
    XLSX.writeFile(XLSX.utils.table_to_book(table, { sheet: "Ventes", raw: true }), `Rapport_Ventes_${new Date().toLocaleDateString('fr-FR').replaceAll('/', '-')}.xlsx`);
};

window.deleteSale = (id) => window.showConfirmModal("Supprimer cette vente ? Cette action est définitive.", () => deleteDoc(doc(db, "sales", id)));
window.deleteProduct = (id) => window.showConfirmModal("Supprimer ce produit ? Il disparaîtra aussi de la boutique.", () => deleteDoc(doc(db, "stock", id)));

const isoDate = (date) => (date || '').split('/').reverse().join('-');

window.openNewSale = () => {
    byId('sale-form').reset();
    byId('edit-sale-id').value = '';
    setText('modal-coupe-titre', "Nouvelle coupe");
    setNow('date-input', 'time-input');
    window.toggleModal('modal-coupe');
};

window.openEditSale = (id) => {
    const s = salesData.find(x => x.id === id);
    if (!s) return;
    const known = clientOfSale(s);
    byId('edit-sale-id').value = s.id;
    byId('client-name').value = known ? clientLabel(known) : (s.client === "Client Passant" ? "" : s.client);
    byId('service-select').value = s.service;
    byId('price-input').value = s.price;
    byId('payment-method').value = s.payment;
    byId('date-input').value = isoDate(s.date);
    byId('time-input').value = s.time;
    setText('modal-coupe-titre', "Modifier la coupe");
    window.toggleModal('modal-coupe');
};

window.openNewProduct = () => {
    byId('product-form').reset();
    byId('edit-prod-id').value = '';
    setText('modal-produit-titre', "Nouveau produit");
    setText('prod-image-hint', '');
    window.toggleModal('modal-produit');
};

window.openEditProduct = (id) => {
    const p = stockData.find(x => x.id === id);
    if (!p) return;
    byId('product-form').reset();
    byId('edit-prod-id').value = p.id;
    byId('prod-name').value = p.name;
    byId('prod-desc').value = p.description || '';
    byId('prod-price').value = p.price;
    byId('prod-qty').value = p.quantity;
    setText('modal-produit-titre', "Modifier le produit");
    setText('prod-image-hint', "(laissez vide pour garder la photo actuelle)");
    window.toggleModal('modal-produit');
};

// Réduit la photo : Firestore refuse les fiches de plus de 1 Mo, or une photo de téléphone en fait plusieurs
async function readImage(file) {
    let bitmap;
    try { bitmap = await createImageBitmap(file); }
    catch { throw new Error("Cette photo n'a pas pu être lue. Essayez avec une image JPG ou PNG."); }
    const scale = Math.min(1, 1000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
}

async function saveProduct(form) {
    const prodId = byId('edit-prod-id').value;
    const file = byId('prod-image').files[0];
    if (!file && !prodId) throw new Error("Ajoutez une photo du produit.");

    const product = {
        name: byId('prod-name').value,
        description: byId('prod-desc').value,
        price: parseInt(byId('prod-price').value),
        quantity: parseInt(byId('prod-qty').value),
        timestamp: new Date()
    };
    if (file) product.image = await readImage(file);

    if (prodId) await updateDoc(doc(db, "stock", prodId), product);
    else await addDoc(collection(db, "stock"), product);

    window.toggleModal('modal-produit');
    form.reset();
    byId('edit-prod-id').value = '';
    notify(prodId ? "Produit modifié" : "Produit enregistré");
}

async function saveNewClient(form) {
    const code = await createClient({
        nom: byId('new-client-name').value,
        sexe: byId('new-client-sex').value,
        numero: byId('new-client-phone').value,
        quartier: byId('new-client-loc').value
    });
    window.toggleModal('modal-add-client');
    form.reset();
    window.goToPage('clients-table', 1);
    notify(`Client enregistré avec le code ${code}`);
}

async function saveEditedClient() {
    await updateDoc(doc(db, "clients", byId('edit-client-id').value), {
        nom: byId('edit-client-name').value,
        sexe: byId('edit-client-sex').value,
        numero: byId('edit-client-phone').value || 'À compléter',
        quartier: byId('edit-client-loc').value || 'À compléter'
    });
    window.toggleModal('modal-edit-client');
    notify("Client modifié");
}

async function saveExpense(form) {
    const expId = byId('edit-exp-id').value;
    const rawDate = byId('exp-date').value;
    const rawTime = byId('exp-time').value;
    const [year, month, day] = rawDate.split('-');
    const expense = {
        description: byId('exp-desc').value,
        category: byId('exp-category').value,
        amount: parseInt(byId('exp-amount').value),
        date: `${day}/${month}/${year}`,
        time: rawTime,
        timestamp: new Date(`${rawDate}T${rawTime}`)
    };

    if (expId) await updateDoc(doc(db, "expenses", expId), expense);
    else await addDoc(collection(db, "expenses"), expense);

    window.toggleModal('modal-depense');
    form.reset();
    byId('edit-exp-id').value = '';
    if (!expId) window.goToPage('expenses-table', 1);
    notify(expId ? "Dépense modifiée" : "Dépense enregistrée");
}

// ==========================================
// 7. DÉMARRAGE & ÉCOUTE DE LA BASE
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    updateLiveDate();

    onSubmit('login-form', async () => {
        try {
            await signInWithEmailAndPassword(auth, byId('admin-email').value, byId('admin-password').value);
        } catch (err) {
            throw new Error(err.code === 'auth/network-request-failed'
                ? "Pas de connexion internet. Vérifiez le réseau, puis réessayez."
                : "E-mail ou mot de passe incorrect.");
        }
        window.location.href = "Dashboard.html";
    });
    onSubmit('sale-form', saveSale);
    onSubmit('product-form', saveProduct);
    onSubmit('client-add-form', saveNewClient);
    onSubmit('client-edit-form', saveEditedClient);
    onSubmit('expense-form', saveExpense);
    onSubmit('order-form', finaliserCommande);
    renderPanier();

    onSnapshot(collection(db, "stock"), (snap) => {
        stockData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        stockLoaded = true;
        renderTables();
        renderClientProducts();
        setText('low-stock-count', stockData.filter(p => p.quantity < 5).length);
        window.updateGlobalStats();
    });
});

// Données privées : chargées uniquement dans l'admin, une fois connecté
let adminListenersStarted = false;
function startAdminListeners() {
    if (adminListenersStarted) return;
    adminListenersStarted = true;

    onSnapshot(query(collection(db, "sales"), orderBy("timestamp", "desc")), (snap) => {
        salesData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        salesLoaded = true;
        if (window.filteredSales) applySalesFilter();
        else renderTables();
        window.updateGlobalStats();

        const today = new Date().toLocaleDateString('fr-FR');
        const todaySales = salesData.filter(s => s.date === today);
        setText('total-revenue', money(todaySales.reduce((sum, s) => sum + s.price, 0)));
        setText('total-clients', todaySales.length);
        updateCharts();
    });

    onSnapshot(query(collection(db, "clients"), orderBy("timestamp", "desc")), (snap) => {
        clientsData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        clientsLoaded = true;
        // Relance la recherche en cours pour ne pas afficher d'anciennes infos
        if (window.filteredClientsData) applyClientsFilter();
        else renderClientsTable();
        // Les ventes affichent le code du client : on les met à jour aussi
        renderTables();

        const datalist = byId('clients-datalist');
        if (datalist) datalist.innerHTML = clientsData.map(c => `<option value="${esc(clientLabel(c))}">`).join('');
        window.updateGlobalStats();
    });

    onSnapshot(collection(db, "expenses"), (snap) => {
        expensesData = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderExpensesTable();
        window.updateGlobalStats();
    });
}

// ==========================================
// 8. BOUTIQUE & PANIER (SITE CLIENT)
// ==========================================
function renderClientProducts() {
    const grid = byId('product-list-client');
    if (!grid) return;
    grid.innerHTML = stockData.map(p => `
        <button type="button" class="product-card" onclick="ouvrirDetailProduit('${p.id}')">
            <span class="product-photo"><img src="${esc(p.image)}" alt="" loading="lazy"></span>
            <span class="product-info">
                <span class="product-name">${esc(p.name)}</span>
                <span class="product-desc">${esc(p.description)}</span>
                <span class="product-price">${money(p.price)}</span>
                <span class="product-more btn btn-primary">Voir le produit</span>
            </span>
        </button>`).join('') || `<p class="product-empty">Aucun produit en vente pour le moment.</p>`;
}

window.ouvrirDetailProduit = (id) => {
    const p = stockData.find(x => x.id === id);
    if (!p) return;
    byId('detail-content').innerHTML = `
        <div class="sheet">
            <img src="${esc(p.image)}" alt="${esc(p.name)}">
            <div class="sheet-body">
                <h2>${esc(p.name)}</h2>
                <p>${esc(p.description)}</p>
                <div class="sheet-price">${money(p.price)}</div>
                <div class="stepper">
                    <button type="button" onclick="changerQuantite(-1)" aria-label="Diminuer la quantité">${icon('minus')}</button>
                    <input type="number" id="qte-achat" value="1" min="1" max="${Math.max(1, p.quantity)}" inputmode="numeric" aria-label="Quantité" onchange="changerQuantite(0)">
                    <button type="button" onclick="changerQuantite(1)" aria-label="Augmenter la quantité">${icon('plus')}</button>
                </div>
                <button type="button" class="btn btn-primary btn-full" onclick="ajouterAuPanier('${p.id}')">Ajouter au panier</button>
            </div>
        </div>`;
    window.toggleModal('modal-produit-detail');
};

window.changerQuantite = (delta) => {
    const input = byId('qte-achat');
    const value = (parseInt(input.value) || 1) + delta;
    input.value = Math.min(Math.max(1, value), parseInt(input.max));
};

window.ajouterAuPanier = (id) => {
    const p = stockData.find(x => x.id === id);
    if (!p) return;
    window.changerQuantite(0);
    const qte = parseInt(byId('qte-achat').value);
    const existing = panier.find(item => item.id === id);
    if (existing) existing.qte += qte;
    else panier.push({ ...p, qte });

    window.toggleModal('modal-produit-detail');
    renderPanier();
    notify(`${p.name} ajouté au panier`);
};

window.retirerDuPanier = (index) => {
    panier.splice(index, 1);
    renderPanier();
};

function renderPanier() {
    const list = byId('cart-items-list');
    if (!list) return;

    list.innerHTML = panier.map((item, index) => `
        <div class="cart-item">
            <img src="${esc(item.image)}" alt="">
            <div><strong>${esc(item.name)}</strong><span>${item.qte} × ${money(item.price)}</span></div>
            <button type="button" class="icon-btn" onclick="retirerDuPanier(${index})" aria-label="Retirer ${esc(item.name)} du panier">${icon('trash-2')}</button>
        </div>`).join('') || `<p class="cart-empty">Votre panier est vide. Choisissez un produit dans la boutique pour commencer.</p>`;

    byId('order-form').hidden = panier.length === 0;
    setText('cart-total-price', money(panier.reduce((sum, item) => sum + item.price * item.qte, 0)));
    const count = byId('cart-count');
    count.innerText = panier.reduce((sum, item) => sum + item.qte, 0);
    count.toggleAttribute('data-empty', panier.length === 0);
}

function finaliserCommande(form) {
    const nom = byId('client-nom').value.trim();
    const tel = byId('client-tel').value.trim();
    const loc = byId('client-loc').value.trim();
    if (!nom || !tel || !loc) throw new Error("Indiquez votre nom, votre téléphone et votre quartier.");

    const total = panier.reduce((sum, item) => sum + item.price * item.qte, 0);
    const message = [
        `*Nouvelle commande Hairtistic*`,
        ``,
        `*Client :* ${nom}`,
        `*Téléphone :* ${tel}`,
        `*Quartier :* ${loc}`,
        ``,
        `*Commande :*`,
        ...panier.map(item => `- ${item.qte} x ${item.name} (${money(item.price * item.qte)})`),
        ``,
        `*Total à payer : ${money(total)}*`
    ].join('\n');

    window.open(`https://wa.me/22893701943?text=${encodeURIComponent(message)}`, "_blank");

    panier = [];
    form.reset();
    renderPanier();
    window.toggleModal('modal-panier');
    notify("Envoyez le message dans WhatsApp pour confirmer la commande");
}

// ==========================================
// 9. ACCÈS ADMIN & GRAPHIQUES
// ==========================================
window.handleSecretClick = () => {
    window.location.href = "admin/login.html";
};

const GOLD = '#c5a059';
let servicesChart = null;

// Courbe du revenu jour par jour ; renvoie le total de la période
function drawRevenue(canvas, dayCount) {
    const totals = {};
    salesData.forEach(s => { totals[s.date] = (totals[s.date] || 0) + (s.price || 0); });

    const isLong = dayCount > 7;
    const days = Array.from({ length: dayCount }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (dayCount - 1 - i));
        return {
            label: d.toLocaleDateString('fr-FR', isLong ? { day: 'numeric', month: 'short' } : { weekday: 'short', day: 'numeric' }),
            title: d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
            total: totals[d.toLocaleDateString('fr-FR')] || 0
        };
    });

    Chart.getChart(canvas)?.destroy();
    new Chart(canvas, {
        type: 'line',
        data: {
            labels: days.map(d => d.label),
            datasets: [{
                data: days.map(d => d.total), borderColor: GOLD, borderWidth: 2, fill: true, backgroundColor: 'rgba(197, 160, 89, 0.08)',
                // « monotone » : la courbe est douce sans jamais passer sous zéro
                cubicInterpolationMode: 'monotone', borderJoinStyle: 'round',
                pointRadius: isLong ? 0 : 4, pointHoverRadius: 6, pointBackgroundColor: GOLD, pointBorderColor: '#1e1e22', pointBorderWidth: 2, pointHoverBackgroundColor: GOLD, pointHoverBorderColor: '#1e1e22', clip: 8
            }]
        },
        options: {
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                x: { grid: { display: false }, border: { display: false }, ticks: { maxRotation: 0, autoSkipPadding: 24 } },
                y: { beginAtZero: true, suggestedMax: 1000, grid: { color: 'rgba(255, 255, 255, 0.08)', drawTicks: false }, border: { display: false }, ticks: { maxTicksLimit: 5, padding: 8, callback: (v) => v.toLocaleString('fr-FR') } }
            },
            plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { title: (items) => days[items[0].dataIndex].title, label: (c) => money(c.parsed.y) } } }
        }
    });
    return days.reduce((sum, d) => sum + d.total, 0);
}

function updateCharts() {
    if (typeof Chart === 'undefined') return;
    Chart.defaults.font.family = "Archivo, sans-serif";
    Chart.defaults.animation = false;
    Chart.defaults.font.size = 13;
    Chart.defaults.color = '#a1a1aa';

    const homeChart = byId('home-chart');
    if (homeChart) setText('month-revenue', money(drawRevenue(homeChart, 30)));

    const ctxRev = byId('revenueChart');
    const ctxServ = byId('servicesChart');
    if (!ctxRev || !ctxServ) return;
    drawRevenue(ctxRev, 7);

    // Une barre par prestation, les moins demandées regroupées dans « Autres »
    const counts = {};
    salesData.forEach(s => {
        const name = (s.service || "Autre").trim();
        counts[name] = (counts[name] || 0) + 1;
    });
    const ranked = Object.entries(counts).sort(([, a], [, b]) => b - a);
    const services = ranked.length > 8
        ? [...ranked.slice(0, 7), ["Autres", ranked.slice(7).reduce((sum, [, n]) => sum + n, 0)]]
        : ranked;

    servicesChart?.destroy();
    servicesChart = new Chart(ctxServ, {
        type: 'bar',
        data: {
            labels: services.map(([name, n]) => `${name} (${n})`),
            datasets: [{ data: services.map(([, n]) => n), backgroundColor: GOLD, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 18 }]
        },
        options: {
            indexAxis: 'y',
            maintainAspectRatio: false,
            scales: {
                x: { display: false, beginAtZero: true },
                y: { grid: { display: false }, border: { display: false }, ticks: { color: '#f4f4f5' } }
            },
            plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { title: () => '', label: (c) => `${services[c.dataIndex][0]} : ${c.parsed.x} coupe${c.parsed.x > 1 ? 's' : ''}` } } }
        }
    });
}

// ==========================================
// 10. RÉPERTOIRE CLIENTS
// ==========================================
const isFilled = (value) => value && value !== 'À compléter';
const MISSING = '<span class="is-missing">À compléter</span>';

function renderClientsTable() {
    if (!byId('clients-table')) return;

    const missingCount = clientsData.filter(c => !c.code).length;
    const assignBtn = byId('btn-assign-codes');
    if (assignBtn) {
        assignBtn.style.display = missingCount ? '' : 'none';
        assignBtn.innerText = `Attribuer les codes (${missingCount})`;
    }

    const unknownCount = unknownClients().length;
    const cleanBtn = byId('btn-clean-unknown');
    if (cleanBtn) {
        cleanBtn.style.display = unknownCount ? '' : 'none';
        cleanBtn.innerText = `Retirer les inconnus (${unknownCount})`;
    }

    renderList('clients-table', window.filteredClientsData || clientsData, c => {
        const phone = isFilled(c.numero)
            ? `<td><a href="tel:${esc(String(c.numero).replace(/[^\d+]/g, ''))}">${esc(c.numero)}</a></td>`
            : `<td data-label="Téléphone :">${MISSING}</td>`;
        const area = isFilled(c.quartier) ? `<td>${esc(c.quartier)}</td>` : `<td data-label="Quartier :">${MISSING}</td>`;
        return `
            <tr>
                <td class="${c.code ? '' : 'is-blank'}">${codeBadge(c.code)}</td>
                <td class="c-main">${esc(c.nom)}</td>
                <td>${esc(c.sexe)}</td>
                ${phone}${area}
                <td class="c-actions">${rowActions('openEditClient', 'deleteClient', c.id, c.nom)}</td>
            </tr>`;
    }, emptyRow(6, clientsData.length ? "Aucun client ne correspond à cette recherche." : "Aucun client. Ajoutez le premier avec « Nouveau client »."));
}

window.deleteClient = (id) => window.showConfirmModal("Supprimer ce client du répertoire ?", () => deleteDoc(doc(db, "clients", id)));

window.openEditClient = (id) => {
    const client = clientsData.find(c => c.id === id);
    if (!client) return;
    byId('edit-client-id').value = client.id;
    byId('edit-client-name').value = client.nom;
    setText('edit-client-code', client.code || '');
    byId('edit-client-sex').value = client.sexe || 'Non précisé';
    byId('edit-client-phone').value = isFilled(client.numero) ? client.numero : '';
    byId('edit-client-loc').value = isFilled(client.quartier) ? client.quartier : '';
    window.toggleModal('modal-edit-client');
};

function applyClientsFilter() {
    const search = byId('search-client-db').value.trim().toLowerCase();
    window.filteredClientsData = clientsData.filter(c =>
        [c.nom, c.code, c.numero, c.quartier].some(v => String(v || '').toLowerCase().includes(search))
    );
    renderClientsTable();
}

window.filterClients = () => {
    listPages['clients-table'] = 1;
    applyClientsFilter();
};

// ==========================================
// 11. DÉPENSES & AJOUT RAPIDE D'UN CLIENT
// ==========================================
function renderExpensesTable() {
    if (!byId('expenses-table')) return;

    const sorted = [...expensesData].sort((a, b) => (b.timestamp?.seconds || 0) - (a.timestamp?.seconds || 0));
    renderList('expenses-table', sorted, e => `
        <tr>
            <td>${esc(e.date)}</td>
            <td>${esc(e.time)}</td>
            <td class="c-main">${esc(e.description)}</td>
            <td><span class="badge">${esc(e.category)}</span></td>
            <td class="c-amount">${money(e.amount)}</td>
            <td class="c-actions">${rowActions('openEditExpense', 'deleteExpense', e.id, e.description)}</td>
        </tr>`, emptyRow(6, "Aucune dépense enregistrée. Commencez avec « Nouvelle dépense »."));
}

window.deleteExpense = (id) => window.showConfirmModal("Supprimer cette dépense ? Cette action est définitive.", () => deleteDoc(doc(db, "expenses", id)));

window.openNewExpense = () => {
    byId('expense-form').reset();
    byId('edit-exp-id').value = '';
    setText('modal-depense-titre', "Nouvelle dépense");
    setNow('exp-date', 'exp-time');
    window.toggleModal('modal-depense');
};

window.openEditExpense = (id) => {
    const e = expensesData.find(x => x.id === id);
    if (!e) return;
    byId('edit-exp-id').value = e.id;
    byId('exp-desc').value = e.description;
    byId('exp-category').value = e.category;
    byId('exp-amount').value = e.amount;
    byId('exp-date').value = isoDate(e.date);
    byId('exp-time').value = e.time;
    setText('modal-depense-titre', "Modifier la dépense");
    window.toggleModal('modal-depense');
};

// Crée une fiche avec seulement le nom, à compléter plus tard
async function addClientByName(nom) {
    if (clientsData.some(c => sameName(c.nom, nom))) throw new Error("Ce client est déjà dans le répertoire.");
    return createClient({ nom, sexe: "Non précisé", numero: "À compléter", quartier: "À compléter" });
}

window.quickAddClient = async () => {
    const form = byId('sale-form');
    const nom = byId('client-name').value.trim();
    formError(form, '');
    try {
        if (!nom) throw new Error("Écrivez d'abord le nom du client.");
        if (parseClientCode(nom)) throw new Error(resolveClient(nom).error || "Ce client est déjà dans le répertoire.");
        const code = await addClientByName(nom);
        byId('client-name').value = `${code} · ${nom}`;
        notify(`${nom} ajouté au répertoire avec le code ${code}`);
    } catch (err) { formError(form, errorText(err)); }
};

window.quickAddClientFromSale = async (saleId) => {
    const nom = salesData.find(s => s.id === saleId)?.client;
    if (!nom) return;
    try {
        const code = await addClientByName(nom);
        notify(`${nom} ajouté au répertoire avec le code ${code}`);
    } catch (err) { notify(errorText(err), 'error'); }
};
