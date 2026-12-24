(() => {
  const CFG = window.APP_CONFIG;
  const $ = (id) => document.getElementById(id);

  const FALLBACK_CAR_SVG = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 220">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0%" stop-color="#64748b"/><stop offset="100%" stop-color="#1e293b"/>' +
    '</linearGradient></defs>' +
    '<ellipse cx="300" cy="182" rx="230" ry="18" fill="rgba(0,0,0,0.45)"/>' +
    '<path d="M85 135 L110 90 Q150 48 245 48 L360 48 Q425 48 475 88 L525 102 Q545 108 545 132 L540 154 Q535 162 515 162 L92 162 Q75 162 78 145 Z" fill="url(#g)" stroke="#94a3b8" stroke-width="2"/>' +
    '<path d="M165 88 Q200 60 250 60 L355 60 Q405 60 435 88 Z" fill="#0f172a" opacity="0.85"/>' +
    '<circle cx="170" cy="160" r="34" fill="#090d16" stroke="#94a3b8" stroke-width="5"/>' +
    '<circle cx="170" cy="160" r="14" fill="#334155"/>' +
    '<circle cx="440" cy="160" r="34" fill="#090d16" stroke="#94a3b8" stroke-width="5"/>' +
    '<circle cx="440" cy="160" r="14" fill="#334155"/>' +
    '<rect x="505" y="108" width="28" height="8" rx="4" fill="#34d399"/>' +
    '</svg>'
  );

  // --- LOCAL TIME HELPERS (Safe across midnight UTC+7) ---
  const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const currentMonthISO = () => todayISO().slice(0, 7);
  const escapeHtml = (s) => String(s || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  // --- TOAST & MODAL HELPERS ---
  function toast(msg, type = "ok") {
    const stack = $("toastStack");
    if (!stack) return;
    const el = document.createElement("div");
    el.className = `toast ${type === "warn" ? "warn" : type === "err" ? "err" : ""}`;
    el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transition = "opacity 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3200);
  }

  function askChoice(title, message, options) {
    return new Promise((resolve) => {
      const modal = $("choiceModal");
      $("choiceModalTitle").textContent = title;
      $("choiceModalMsg").textContent = message;
      const box = $("choiceModalButtons");
      box.innerHTML = "";
      options.forEach((opt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `btn ${opt.cls || "btn-ghost"}`;
        btn.textContent = opt.label;
        btn.addEventListener("click", () => {
          modal.classList.add("hidden");
          resolve(opt.value);
        });
        box.appendChild(btn);
      });
      modal.classList.remove("hidden");
    });
  }

  async function askConfirm(title, message, okLabel = "ยืนยัน", danger = false) {
    const res = await askChoice(title, message, [
      { label: okLabel, value: true, cls: danger ? "btn-danger" : "btn-primary" },
      { label: "ยกเลิก", value: false, cls: "btn-ghost" }
    ]);
    return !!res;
  }

  // --- INDEXEDDB OFFLINE QUEUE & PER-USER WALLPAPER CACHE (v9.0) ---
  const IDB_NAME = "q05_offline_db_v9";
  const IDB_STORE = "sync_queue";
  const IDB_WP_STORE = "wallpaper_cache";

  function openQueueDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("No IndexedDB"));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "qid" });
        }
        if (!db.objectStoreNames.contains(IDB_WP_STORE)) {
          db.createObjectStore(IDB_WP_STORE, { keyPath: "wkey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveCachedWallpaper(wkey, dataUrl) {
    try {
      const db = await openQueueDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_WP_STORE, "readwrite");
        tx.objectStore(IDB_WP_STORE).put({ wkey, dataUrl, savedAt: Date.now() });
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
    } catch (_) {}
  }

  async function getCachedWallpaper(wkey) {
    try {
      const db = await openQueueDb();
      return await new Promise((res, rej) => {
        const tx = db.transaction(IDB_WP_STORE, "readonly");
        const req = tx.objectStore(IDB_WP_STORE).get(wkey);
        req.onsuccess = () => res(req.result ? req.result.dataUrl : "");
        req.onerror = () => rej(req.error);
      });
    } catch (_) {
      return "";
    }
  }

  async function deleteCachedWallpaper(wkeyPrefix) {
    try {
      const db = await openQueueDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_WP_STORE, "readwrite");
        const store = tx.objectStore(IDB_WP_STORE);
        const req = store.getAllKeys();
        req.onsuccess = () => {
          (req.result || []).forEach((k) => {
            if (String(k).startsWith(wkeyPrefix)) store.delete(k);
          });
        };
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
    } catch (_) {}
  }

  async function enqueueOfflineTask(task) {
    try {
      const db = await openQueueDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put({ qid: "q_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), createdAt: Date.now(), ...task });
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
      await refreshQueueStatus();
    } catch (_) {}
  }

  async function getOfflineTasks() {
    try {
      const db = await openQueueDb();
      return await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () => res(req.result || []);
        req.onerror = () => rej(req.error);
      });
    } catch (_) {
      return [];
    }
  }

  async function removeOfflineTask(qid) {
    try {
      const db = await openQueueDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(qid);
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
      });
    } catch (_) {}
  }

  // --- STATE & SCOPED STORAGE NAMESPACE (v9.1.1 Hotfix: Zero Circular Recursion & TDZ-Safe) ---
  let state = null;

  const prefKey = (k, uidOverride) => {
    const uid = uidOverride || (state && state.user && state.user.uid ? state.user.uid : "demo_local");
    return `q05_${uid}_pref_${k}`;
  };

  const defaultCarProfile = () => ({
    name: CFG.CAR.name || "Changan NEVO Q05",
    plate: "",
    color: CFG.CAR.color || "Metallic Grey",
    batteryKwh: Number(CFG.CAR.batteryKwh) || 51.9,
    obcKw: Number(CFG.CAR.obcKw) || 7.0,
    vin: "",
    engineNo: ""
  });

  const defaultSettings = (uid = "demo_local") => ({
    theme: localStorage.getItem(prefKey("theme", uid)) || localStorage.getItem("q05_theme") || "nevo-dark",
    billAllocMode: localStorage.getItem(prefKey("bill_alloc", uid)) || "avg",
    touOnRate: Number(localStorage.getItem(prefKey("tou_on", uid))) || CFG.CAR.touOnPeakRate,
    touOffRate: Number(localStorage.getItem(prefKey("tou_off", uid))) || CFG.CAR.touOffPeakRate,
    homeBaseUnits: Number(localStorage.getItem(prefKey("base_units", uid))) || CFG.HOME_BASE_UNITS,
    homeBaseBill: Number(localStorage.getItem(prefKey("base_bill", uid))) || CFG.HOME_BASE_BILL,
    acEff13a: Number(localStorage.getItem(prefKey("eff_13a", uid))) || 85,
    acEff7kw: Number(localStorage.getItem(prefKey("eff_7kw", uid))) || 90,
    iceKmPerL: Number(localStorage.getItem(prefKey("ice_kml", uid))) || CFG.ICE_KM_PER_LITER,
    fallbackFuel: Number(localStorage.getItem(prefKey("fallback_fuel", uid))) || CFG.DEFAULT_FUEL_G95,
    billDay: Number(localStorage.getItem(prefKey("bill_day", uid))) || CFG.DEFAULT_BILL_DAY,
    nextServiceKm: Number(localStorage.getItem(prefKey("next_svc", uid))) || CFG.DEFAULT_NEXT_SERVICE_KM,
    deliveryDate: localStorage.getItem(prefKey("delivery_date", uid)) || "",
    taxExpire: localStorage.getItem(prefKey("tax_expire", uid)) || "",
    purchasePrice: Number(localStorage.getItem(prefKey("purchase_price", uid))) || CFG.CAR.purchasePrice || 600000,
    annualDeprecPct: Number(localStorage.getItem(prefKey("deprec_pct", uid))) || CFG.CAR.annualDeprecPct || 12,
    carProfile: JSON.parse(localStorage.getItem(prefKey("car_profile", uid)) || "null") || defaultCarProfile(),
    wallpaper: JSON.parse(localStorage.getItem(prefKey("wallpaper_cfg", uid)) || "null") || { fileId: "", dim: 65, blur: 6, updatedAt: "" },
    providerRates: JSON.parse(localStorage.getItem(prefKey("provider_rates", uid)) || "{}"),
    qaChecks: JSON.parse(localStorage.getItem(prefKey("qa_checks", uid)) || "{}"),
    loan: JSON.parse(localStorage.getItem(prefKey("loan_cfg", uid)) || "null") || { ...CFG.DEFAULT_LOAN }
  });

  state = {
    isDemo: true,
    user: null,
    db: null,
    fbConnected: false,
    flushingQueue: false,
    currentTab: "home",
    chargeMode: "home",
    touPeriod: "normal",
    chargeFilter: "all",
    billMode: "verified",
    tcoIncludeLoan: false,
    trendChartMode: "rate",
    waitingWorker: null,
    fuelPrice: defaultSettings().fallbackFuel,
    fuelUpdatedAt: "",
    fuelSource: "fallback",
    fuelIsLive: false,
    charges: [],
    bills: [],
    loans: [],
    maints: [],
    dashHistory: [],
    batt12vLogs: [],
    fbListeners: [],
    editingChargeIdx: -1,
    editingBillMonth: null,
    editingLoanIdx: -1,
    editingMaintIdx: -1,
    editingDashIdx: -1,
    pendingMilestoneKm: null,
    lastPrimaryValue: 0,
    lastBillPreview: null,
    dash: {
      odo: Number(localStorage.getItem("q05_demo_local_pref_dash_odo")) || 0,
      kwh100: Number(localStorage.getItem("q05_demo_local_pref_ev_100")) || CFG.EV_KWH_PER_100KM,
      updatedAt: localStorage.getItem("q05_demo_local_pref_dash_at") || ""
    },
    settings: defaultSettings("demo_local")
  };

  const storageKey = (node) => {
    const uid = state.user && state.user.uid ? state.user.uid : "demo_local";
    return `q05_${uid}_${node}`;
  };

  function readLocalNode(node) {
    const scoped = localStorage.getItem(storageKey(node));
    if (scoped !== null) return JSON.parse(scoped);
    return [];
  }

  function getActiveCar() {
    const base = defaultCarProfile();
    const prof = (state && state.settings && state.settings.carProfile) ? state.settings.carProfile : {};
    return {
      name: prof.name || base.name,
      plate: prof.plate || "",
      color: prof.color || base.color,
      batteryKwh: Number(prof.batteryKwh) > 0 ? Number(prof.batteryKwh) : base.batteryKwh,
      obcKw: Number(prof.obcKw) > 0 ? Number(prof.obcKw) : base.obcKw,
      vin: prof.vin || "",
      engineNo: prof.engineNo || ""
    };
  }

  function renderCarProfileUI() {
    const c = getActiveCar();
    $("carTitle").textContent = c.name;
    const subParts = [c.plate || "ยังไม่ระบุทะเบียน", c.color, `OBC ${c.obcKw}kW`].filter(Boolean);
    $("carSub").textContent = subParts.join(" • ");
    if ($("heroBatteryBadge")) $("heroBatteryBadge").textContent = `${c.batteryKwh} kWh`;
    $("infoPlate").textContent = c.plate || "-";
    $("infoVin").textContent = c.vin || "-";
    $("infoEngine").textContent = c.engineNo || "-";
  }

  function writeLocalNode(node, list) {
    localStorage.setItem(storageKey(node), JSON.stringify(list));
  }

  function clearUserLocalCache(uid) {
    const prefix = `q05_${uid}_`;
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(prefix)) {
        localStorage.removeItem(k);
      }
    });
  }

  // --- INIT ---
  function init() {
    applyTheme(state.settings.theme);
    populateStatic();
    bindEvents();
    initFirebase();
    calcCharge();
    calcTrip();
    renderAll();
    refreshQueueStatus();
    window.addEventListener("online", () => {
      updateSyncIndicator();
      flushOfflineQueue();
    });
    window.addEventListener("offline", updateSyncIndicator);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").then((reg) => {
        if (reg.waiting) showUpdateBanner(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          if (!nw) return;
          nw.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) {
              showUpdateBanner(nw);
            }
          });
        });
      }).catch(() => {});
      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        location.reload();
      });
    }
  }

  function applyTheme(themeId) {
    state.settings.theme = themeId || "nevo-dark";
    document.documentElement.setAttribute("data-theme", state.settings.theme);
    localStorage.setItem(prefKey("theme"), state.settings.theme);
    document.querySelectorAll(".theme-chip").forEach((el) => {
      el.classList.toggle("active", el.dataset.themeId === state.settings.theme);
    });
  }

  function populateStatic() {
    renderCarProfileUI();
    $("diagVerBadge").textContent = `v${CFG.VERSION}`;

    const today = todayISO();
    $("dashDate").value = today;
    $("chargeDate").value = today;
    $("billMonth").value = currentMonthISO();
    $("billDate").value = today;
    $("loanPayDate").value = today;

    const homeChargers = CFG.PROVIDERS.filter((p) => p.isHome);
    $("homeChargerSelect").innerHTML = homeChargers.map((p) => `<option value="${p.id}">${p.name}</option>`).join("");

    const dcProviders = CFG.PROVIDERS.filter((p) => !p.isHome);
    $("providerSelect").innerHTML = dcProviders.map((p) => `<option value="${p.id}">${p.name}</option>`).join("");
    if (dcProviders.length) applyDcProvider(dcProviders[0]);

    $("maintCategory").innerHTML = CFG.MAINT_CATEGORIES.map((m) => `<option value="${m.id}">${m.label}</option>`).join("");

    $("themeGrid").innerHTML = CFG.THEMES.map((t) => `
      <button type="button" class="theme-chip ${t.id === state.settings.theme ? "active" : ""}" data-theme-id="${t.id}">
        <span class="theme-dot" style="background:${t.swatch}"></span>
        <span>${t.name.split(" ")[0]}</span>
      </button>
    `).join("");

    renderQaChecklist();

    const img = $("carImg");
    img.onerror = () => { img.src = FALLBACK_CAR_SVG; };

    syncDashInputs();
    syncSettingsInputs();
    syncBillOdoDefaults(true);
    syncLoanDefaults();
  }

  function renderQaChecklist() {
    const checks = state.settings.qaChecks || {};
    $("qaChecklistBox").innerHTML = (CFG.QA_CHECKLIST || []).map((q) => `
      <label class="chk-row" style="margin:6px 0;">
        <input type="checkbox" data-qa-id="${q.id}" ${checks[q.id] ? "checked" : ""} />
        <span>${escapeHtml(q.label)}</span>
      </label>
    `).join("");
  }

  function isUserEditingBillOdo() {
    const active = document.activeElement;
    return active === $("billOdoStart") || active === $("billOdoEnd") || active === $("billBaht") || active === $("billUnits");
  }

  function syncDashInputs() {
    if (state.dash.odo > 0 && state.editingDashIdx < 0 && document.activeElement !== $("dashOdo")) {
      $("dashOdo").value = state.dash.odo;
    }
    if (state.editingDashIdx < 0 && document.activeElement !== $("dashKwh100")) {
      $("dashKwh100").value = state.dash.kwh100 || CFG.EV_KWH_PER_100KM;
    }
    $("dashUpdatedBadge").textContent = state.dash.updatedAt ? state.dash.updatedAt.slice(0, 10) : "ยังไม่อัปเดต";
    checkDashSanity();
  }

  function checkDashSanity() {
    const k = Number($("dashKwh100").value) || 0;
    const box = $("dashSanityWarn");
    if (k > 0 && (k < 8.5 || k > 25.0)) {
      box.classList.remove("hidden");
      box.textContent = k < 8.5
        ? `⚠ ค่า ${k} kWh/100km ต่ำผิดปกติ (< 8.5) — ตรวจสอบว่าเป็นค่าเฉลี่ยสะสม (Accumulated) ไม่ใช่ Trip ขาลงเขานะครับ`
        : `⚠ ค่า ${k} kWh/100km ค่อนข้างสูงกว่าปกติ (> 25.0) — ตรวจสอบหน่วยบนหน้าปัดอีกครั้งนะครับ`;
    } else {
      box.classList.add("hidden");
    }
  }

  function syncSettingsInputs() {
    const s = state.settings;
    $("setBillAllocMode").value = s.billAllocMode || "avg";
    $("setTouOnRate").value = s.touOnRate || CFG.CAR.touOnPeakRate;
    $("setTouOffRate").value = s.touOffRate || CFG.CAR.touOffPeakRate;
    $("setHomeBaseUnits").value = s.homeBaseUnits || CFG.HOME_BASE_UNITS;
    $("setHomeBaseBill").value = s.homeBaseBill || CFG.HOME_BASE_BILL;
    $("setAcEff13a").value = s.acEff13a || 85;
    $("setAcEff7kw").value = s.acEff7kw || 90;
    $("setIceKmPerL").value = s.iceKmPerL || CFG.ICE_KM_PER_LITER;
    $("setFallbackFuel").value = s.fallbackFuel || CFG.DEFAULT_FUEL_G95;
    $("setBillDay").value = s.billDay || CFG.DEFAULT_BILL_DAY;
    $("setNextServiceKm").value = s.nextServiceKm || CFG.DEFAULT_NEXT_SERVICE_KM;
    $("setDeliveryDate").value = s.deliveryDate || CFG.CAR.deliveryDate;
    $("setTaxExpire").value = s.taxExpire || "";
    $("setPurchasePrice").value = s.purchasePrice || CFG.CAR.purchasePrice || 600000;
    $("setDeprecPct").value = s.annualDeprecPct || CFG.CAR.annualDeprecPct || 12;
    const wp = s.wallpaper || { dim: 65, blur: 6 };
    $("setBgDim").value = wp.dim ?? 65;
    $("setBgBlur").value = wp.blur ?? 6;
    $("bgDimLbl").textContent = `${wp.dim ?? 65}%`;
    $("bgBlurLbl").textContent = `${wp.blur ?? 6}px`;

    const cp = getActiveCar();
    $("setCarName").value = cp.name || "";
    $("setCarPlate").value = cp.plate || "";
    $("setCarColor").value = cp.color || "";
    $("setCarBattery").value = cp.batteryKwh || 51.9;
    $("setCarObc").value = cp.obcKw || 7.0;
    $("setCarVin").value = cp.vin || "";
    $("setCarEngine").value = cp.engineNo || "";

    $("setLoanBank").value = s.loan.bank || "";
    $("setLoanContract").value = s.loan.contractNo || "";
    $("setLoanMonthly").value = s.loan.monthlyBaht || 8000;
    $("setLoanTotalMonths").value = s.loan.totalMonths || 84;
    $("setLoanDueDay").value = s.loan.dueDay || 5;

    const modeMap = {
      avg: "โหมดคิดค่าไฟปัจจุบัน: เฉลี่ยทั้งบิล (เปลี่ยนได้ใน ⚙️ ตั้งค่า)",
      marginal: "โหมดคิดค่าไฟปัจจุบัน: ส่วนเพิ่มขั้นบน (หากไม่กรอกเรทขั้นบนจะใช้เรทเฉลี่ยแทน)",
      tou: `โหมดคิดค่าไฟปัจจุบัน: มิเตอร์ TOU (On ${Number(s.touOnRate || 5.8).toFixed(2)} / Off ${Number(s.touOffRate || 2.63).toFixed(2)} ฿)`
    };
    $("billAllocHint").textContent = modeMap[s.billAllocMode] || modeMap.avg;
  }

  function getNextLoanNo() {
    if (!state.loans.length) return 1;
    return Math.max(...state.loans.map((l) => Number(l.no) || 0)) + 1;
  }

  function syncLoanDefaults() {
    if (state.editingLoanIdx >= 0) return;
    if (document.activeElement !== $("loanNo")) $("loanNo").value = getNextLoanNo();
    if (document.activeElement !== $("loanAmount")) $("loanAmount").value = state.settings.loan.monthlyBaht || 8000;
  }

  function getPrevBillForDate(billDateStr) {
    if (!billDateStr) return null;
    const prev = state.bills
      .filter((b) => b.billDate && b.billDate < billDateStr && b.month !== state.editingBillMonth)
      .sort((a, b) => b.billDate.localeCompare(a.billDate));
    return prev.length ? prev[0] : null;
  }

  function syncBillOdoDefaults(force = false) {
    if (state.editingBillMonth) return;
    if (!force && isUserEditingBillOdo()) return;
    const billDateStr = $("billDate").value;
    const prevBill = getPrevBillForDate(billDateStr);
    const startOdo = prevBill && Number(prevBill.odo) > 0 ? Number(prevBill.odo) : 0;
    $("billOdoStart").value = startOdo;

    const latestOdo = getLatestOdo();
    const snapBefore = state.dashHistory
      .filter((d) => d.date && d.date <= billDateStr && Number(d.odo) > 0)
      .sort((a, b) => b.date.localeCompare(a.date));
    const endOdo = snapBefore.length ? Number(snapBefore[0].odo) : latestOdo;
    if (endOdo > 0) $("billOdoEnd").value = endOdo;
  }

  // --- IMAGE COMPRESSION (20MB + HEIC GUARD) & ZERO-SECRET GAS CALLS (v9.0) ---
  function validateFileSize(file) {
    const maxMb = CFG.MAX_UPLOAD_MB || 20;
    if (file && file.size > maxMb * 1024 * 1024) {
      throw new Error(`ไฟล์ "${file.name}" มีขนาด ${(file.size / 1048576).toFixed(1)} MB ซึ่งเกินเพดาน ${maxMb} MB`);
    }
  }

  function compressImageOrBase64(file, maxSide = 1600, quality = 0.82) {
    return new Promise((resolve, reject) => {
      try {
        validateFileSize(file);
      } catch (szErr) {
        return reject(szErr);
      }
      const isHeic = /\.(heic|heif)$/i.test(file.name || "") || /image\/(heic|heif)/i.test(file.type || "");
      const isImg = (file.type && file.type.startsWith("image/") && file.type !== "image/gif") || isHeic;

      if (!isImg) {
        const r = new FileReader();
        r.onload = () => resolve({ base64: r.result.split(",")[1], dataUrl: r.result, mimeType: file.type || "application/octet-stream", fileName: file.name });
        r.onerror = reject;
        r.readAsDataURL(file);
        return;
      }
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => {
          if (isHeic && file.size > 6 * 1024 * 1024) {
            reject(new Error("เบราว์เซอร์นี้ถอดรหัสไฟล์ .HEIC ขนาดใหญ่ไม่ได้ กรุณาถ่ายจากปุ่มกล้องในแอปหรือเลือกเป็น JPEG/PNG"));
            return;
          }
          resolve({ base64: reader.result.split(",")[1], dataUrl: reader.result, mimeType: file.type || "image/heic", fileName: file.name });
        };
        img.onload = () => {
          let { width, height } = img;
          if (width > maxSide || height > maxSide) {
            if (width >= height) {
              height = Math.round((height * maxSide) / width);
              width = maxSide;
            } else {
              width = Math.round((width * maxSide) / height);
              height = maxSide;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          const cleanName = (file.name || "image").replace(/\.[a-zA-Z0-9]+$/, "") + ".jpg";
          resolve({ base64: dataUrl.split(",")[1], dataUrl, mimeType: "image/jpeg", fileName: cleanName });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function getFirebaseIdToken(forceRefresh = false) {
    if (!state.isDemo && window.firebase && firebase.auth().currentUser) {
      try {
        return await firebase.auth().currentUser.getIdToken(forceRefresh);
      } catch (_) {}
    }
    return "";
  }

  async function callGasApi(payload, retried = false) {
    if (!CFG.GAS_URL) throw new Error("ไม่ได้ตั้งค่า GAS_URL");
    const idToken = await getFirebaseIdToken(retried);
    if (!idToken) {
      throw new Error("ต้องเข้าสู่ระบบบัญชีจริงก่อนเชื่อมต่อ Google Drive (Strict ID Token)");
    }
    const res = await fetch(CFG.GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        idToken,
        ...payload
      })
    });
    const json = await res.json();
    if (json.status !== "success") {
      const msg = String(json.message || "GAS Error");
      if (!retried && (msg.includes("expired") || msg.includes("Invalid") || msg.includes("Unauthorized"))) {
        return callGasApi(payload, true);
      }
      throw new Error(msg);
    }
    return json;
  }

  // Upload helper with Retry / Queue Offline / Save without file / Cancel
  async function uploadAttachmentWithPrompt(file, category, prefix, targetCollection, recordId) {
    if (!file) return { ok: true, fileUrl: "", fileId: "", queued: false };
    if (state.isDemo) {
      toast("โหมด Local ไม่ได้อัปโหลดไฟล์ขึ้น Google Drive", "warn");
      return { ok: true, fileUrl: "", fileId: "", queued: false };
    }

    let prepared;
    try {
      prepared = await compressImageOrBase64(file);
    } catch (prepErr) {
      toast(prepErr.message, "err");
      return { ok: false };
    }
    const finalName = `${prefix}_${Date.now()}_${prepared.fileName}`;

    while (true) {
      if (!navigator.onLine) {
        const choice = await askChoice(
          "ขณะนี้ออฟไลน์อยู่",
          "ต้องการพักไฟล์ไว้ในคิวออฟไลน์ (อัปโหลดให้อัตโนมัติเมื่อมีเน็ต) หรือบันทึกโดยไม่แนบไฟล์ครับ?",
          [
            { label: "📥 พักไฟล์ไว้ในคิวออฟไลน์", value: "queue", cls: "btn-primary" },
            { label: "บันทึกข้อมูลโดยไม่แนบไฟล์", value: "skip", cls: "btn-ghost" },
            { label: "ยกเลิก", value: "cancel", cls: "btn-danger" }
          ]
        );
        if (choice === "queue") {
          await enqueueOfflineTask({
            type: "drive_upload",
            targetCollection,
            recordId,
            category,
            fileName: finalName,
            mimeType: prepared.mimeType,
            base64: prepared.base64
          });
          return { ok: true, fileUrl: "", fileId: "", queued: true };
        }
        if (choice === "skip") return { ok: true, fileUrl: "", fileId: "", queued: false };
        return { ok: false };
      }

      try {
        const json = await callGasApi({
          action: "upload",
          category,
          fileName: finalName,
          mimeType: prepared.mimeType,
          base64: prepared.base64
        });
        return { ok: true, fileUrl: json.viewUrl || "", fileId: json.fileId || "", queued: false };
      } catch (err) {
        const choice = await askChoice(
          "อัปโหลดไฟล์เข้า Drive ไม่สำเร็จ",
          `สาเหตุ: ${err.message}\nคุณต้องการดำเนินการอย่างไรต่อ?`,
          [
            { label: "🔄 ลองอัปโหลดอีกครั้ง", value: "retry", cls: "btn-primary" },
            { label: "📥 เก็บเข้าคิวอัปโหลดทีหลัง", value: "queue", cls: "btn-ghost" },
            { label: "บันทึกข้อมูลโดยไม่แนบไฟล์", value: "skip", cls: "btn-ghost" },
            { label: "ยกเลิกการบันทึก", value: "cancel", cls: "btn-danger" }
          ]
        );
        if (choice === "retry") continue;
        if (choice === "queue") {
          await enqueueOfflineTask({
            type: "drive_upload",
            targetCollection,
            recordId,
            category,
            fileName: finalName,
            mimeType: prepared.mimeType,
            base64: prepared.base64
          });
          return { ok: true, fileUrl: "", fileId: "", queued: true };
        }
        if (choice === "skip") return { ok: true, fileUrl: "", fileId: "", queued: false };
        return { ok: false };
      }
    }
  }

  async function maybeTrashDriveFile(fileId, label = "ไฟล์แนบ") {
    if (!fileId || state.isDemo || !navigator.onLine) return;
    const yes = await askConfirm("ลบไฟล์ใน Google Drive ด้วยไหม?", `รายการนี้มี${label}ใน Google Drive ต้องการย้ายไฟล์ไปที่ถังขยะของ Drive ด้วยหรือไม่?`, "ลบไฟล์ใน Drive ด้วย", true);
    if (!yes) return;
    try {
      await callGasApi({ action: "deleteFile", fileId });
      toast("ย้ายไฟล์แนบใน Drive ไปถังขยะแล้ว");
    } catch (err) {
      toast("ลบไฟล์ใน Drive ไม่สำเร็จ (อาจยังไม่ได้อัปเดต Code.gs v8)", "warn");
    }
  }

  // --- KEYED FIREBASE CRUD & OFFLINE QUEUE FLUSH ---
  function listToKeyedObj(list, keyField = "id") {
    const out = {};
    list.forEach((item) => {
      if (!item) return;
      const k = String(item[keyField] || ("id_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5))).replace(/[.#$/[\]]/g, "_");
      out[k] = { ...item, [keyField]: item[keyField] || k };
    });
    return out;
  }

  async function upsertRecord(node, list, item, keyField = "id") {
    item.updatedAt = new Date().toISOString();
    writeLocalNode(node, list);
    if (state.isDemo || !state.db || !state.user) return;
    const key = String(item[keyField]).replace(/[.#$/[\]]/g, "_");
    const path = `users/${state.user.uid}/${node}/${key}`;
    if (!navigator.onLine) {
      await enqueueOfflineTask({ type: "fb_set", path, node, keyVal: item[keyField], value: item });
      return;
    }
    try {
      await state.db.ref(path).set(item);
    } catch (_) {
      await enqueueOfflineTask({ type: "fb_set", path, node, keyVal: item[keyField], value: item });
    }
  }

  async function removeRecord(node, list, keyVal) {
    writeLocalNode(node, list);
    if (state.isDemo || !state.db || !state.user) return;
    const key = String(keyVal).replace(/[.#$/[\]]/g, "_");
    const path = `users/${state.user.uid}/${node}/${key}`;
    if (!navigator.onLine) {
      await enqueueOfflineTask({ type: "fb_remove", path, node, keyVal });
      return;
    }
    try {
      await state.db.ref(path).remove();
    } catch (_) {
      await enqueueOfflineTask({ type: "fb_remove", path, node, keyVal });
    }
  }

  // Migrate legacy numeric-indexed Firebase array & overlay pending offline queue using updatedAt conflict resolution
  async function parseSnapWithConflictMerge(node, snap, currentLocalList, keyField = "id") {
    const val = snap.val();
    const remoteItems = val
      ? Object.values(val).filter(Boolean).map((it, i) => ({
          ...it,
          [keyField]: it[keyField] || `${node.slice(0, 3)}_legacy_${i}`
        }))
      : [];

    if (Array.isArray(val) && !state.isDemo && state.db && state.user && navigator.onLine) {
      state.db.ref(`users/${state.user.uid}/${node}`).set(listToKeyedObj(remoteItems, keyField)).catch(() => {});
    }

    const map = new Map();
    remoteItems.forEach((it) => map.set(String(it[keyField]), it));

    // Overlay un-flushed offline tasks & newer local timestamps to eliminate startup race condition flicker
    const tasks = await getOfflineTasks();
    const uidPrefix = state.user ? `users/${state.user.uid}/${node}/` : "";
    tasks.forEach((t) => {
      if (!uidPrefix || !String(t.path || "").startsWith(uidPrefix)) return;
      const k = String(t.keyVal ?? String(t.path).slice(uidPrefix.length));
      if (t.type === "fb_remove") {
        map.delete(k);
      } else if (t.type === "fb_set" && t.value) {
        const existing = map.get(k);
        if (!existing || String(t.value.updatedAt || "") >= String(existing.updatedAt || "")) {
          map.set(k, t.value);
        }
      }
    });

    if (state.flushingQueue && Array.isArray(currentLocalList)) {
      currentLocalList.forEach((loc) => {
        if (!loc || !loc[keyField]) return;
        const k = String(loc[keyField]);
        const rem = map.get(k);
        if (rem && loc.updatedAt && (!rem.updatedAt || loc.updatedAt > rem.updatedAt)) {
          map.set(k, loc);
        }
      });
    }

    return Array.from(map.values());
  }

  async function refreshQueueStatus() {
    const tasks = await getOfflineTasks();
    const banner = $("offlineQueueBanner");
    if (tasks.length > 0) {
      banner.classList.remove("hidden");
      $("offlineQueueText").textContent = `📥 มีรายการ/ไฟล์รอซิงก์ ${tasks.length} รายการ`;
    } else {
      banner.classList.add("hidden");
    }
    if ($("diagQueueStatus")) $("diagQueueStatus").textContent = `${tasks.length} รายการ`;
    updateSyncIndicator(tasks.length);
  }

  function updateSyncIndicator(queueCount = 0) {
    const dot = $("syncDot");
    if (!dot) return;
    const online = navigator.onLine && (state.isDemo || state.fbConnected);
    dot.classList.toggle("offline", !online);
    dot.classList.toggle("queue", online && queueCount > 0);
    if ($("diagFirebaseStatus")) {
      $("diagFirebaseStatus").textContent = state.isDemo
        ? "🔒 โหมด Local (เก็บเฉพาะในเบราว์เซอร์เครื่องนี้)"
        : (online ? "🟢 ออนไลน์ (Firebase Connected)" : "🟠 ออฟไลน์ / รอสัญญาณ");
    }
  }

  async function flushOfflineQueue() {
    if (state.flushingQueue || !navigator.onLine || state.isDemo || !state.db || !state.user) return;
    const tasks = await getOfflineTasks();
    if (!tasks.length) return;
    state.flushingQueue = true;
    let done = 0;

    for (const t of tasks.sort((a, b) => a.createdAt - b.createdAt)) {
      try {
        if (t.type === "fb_set") {
          const snap = await state.db.ref(t.path).once("value");
          const rem = snap.val();
          if (!rem || !rem.updatedAt || !t.value.updatedAt || t.value.updatedAt >= rem.updatedAt) {
            await state.db.ref(t.path).set(t.value);
          }
          await removeOfflineTask(t.qid);
          done += 1;
        } else if (t.type === "fb_remove") {
          await state.db.ref(t.path).remove();
          await removeOfflineTask(t.qid);
          done += 1;
        } else if (t.type === "drive_upload") {
          const json = await callGasApi({
            action: "upload",
            category: t.category,
            fileName: t.fileName,
            mimeType: t.mimeType,
            base64: t.base64
          });
          const key = String(t.recordId).replace(/[.#$/[\]]/g, "_");
          const fieldUrl = t.targetCollection === "loans" ? "slipUrl" : "fileUrl";
          const fieldId = t.targetCollection === "loans" ? "slipFileId" : "fileId";
          await state.db.ref(`users/${state.user.uid}/${t.targetCollection}/${key}`).update({
            [fieldUrl]: json.viewUrl || "",
            [fieldId]: json.fileId || ""
          });
          await removeOfflineTask(t.qid);
          done += 1;
        }
      } catch (_) {
        break;
      }
    }

    state.flushingQueue = false;
    await refreshQueueStatus();
    if (done > 0) toast(`ซิงก์คิวออฟไลน์สำเร็จ ${done} รายการ`);
  }

  // --- EVENTS BINDING ---
  function bindEvents() {
    $("loginTabGoogle").addEventListener("click", () => switchLoginTab("google"));
    $("loginTabEmail").addEventListener("click", () => switchLoginTab("email"));
    $("btnGoogleLogin").addEventListener("click", loginGoogle);
    $("btnEmailSignIn").addEventListener("click", loginEmail);
    $("btnEmailSignUp").addEventListener("click", signUpEmail);
    $("btnDemoLogin").addEventListener("click", enterDemoMode);
    $("btnLogout").addEventListener("click", logout);

    $("btnOpenSettings").addEventListener("click", () => switchTab("settings"));
    $("btnOpenTrip").addEventListener("click", () => {
      calcTrip();
      $("tripModal").classList.remove("hidden");
    });
    $("btnCloseTrip").addEventListener("click", () => $("tripModal").classList.add("hidden"));
    $("tripModal").addEventListener("click", (e) => {
      if (e.target === $("tripModal")) $("tripModal").classList.add("hidden");
    });
    ["tripDist", "tripSoc", "tripSpeed"].forEach((id) => $(id).addEventListener("input", calcTrip));

    $("btnFlushQueue").addEventListener("click", flushOfflineQueue);

    $("btnPrivacy").addEventListener("click", () => {
      document.querySelectorAll(".privacy").forEach((el) => el.classList.toggle("blur"));
    });

    $("btnTcoToggleLoan").addEventListener("click", () => {
      state.tcoIncludeLoan = !state.tcoIncludeLoan;
      $("btnTcoToggleLoan").textContent = state.tcoIncludeLoan ? "รวมค่างวดแล้ว" : "ไม่รวมค่างวด";
      renderTcoCard();
    });

    $("btnSaveDashStats").addEventListener("click", saveDashStats);
    $("dashKwh100").addEventListener("input", checkDashSanity);

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });

    if ($("btnNavQuickAdd")) {
      $("btnNavQuickAdd").addEventListener("click", () => {
        $("quickAddSheet").classList.remove("hidden");
      });
    }
    if ($("btnCloseQuickSheet")) {
      $("btnCloseQuickSheet").addEventListener("click", () => $("quickAddSheet").classList.add("hidden"));
    }
    if ($("quickAddSheet")) {
      $("quickAddSheet").addEventListener("click", (e) => {
        if (e.target === $("quickAddSheet")) $("quickAddSheet").classList.add("hidden");
      });
    }
    if ($("sheetBtnAc")) {
      $("sheetBtnAc").addEventListener("click", () => {
        $("quickAddSheet").classList.add("hidden");
        resetChargeForm();
        setChargeMode("home");
        switchTab("charge");
      });
    }
    if ($("sheetBtnDc")) {
      $("sheetBtnDc").addEventListener("click", () => {
        $("quickAddSheet").classList.add("hidden");
        resetChargeForm();
        setChargeMode("dc");
        switchTab("charge");
      });
    }
    if ($("sheetBtnOdo")) {
      $("sheetBtnOdo").addEventListener("click", () => {
        $("quickAddSheet").classList.add("hidden");
        switchTab("home");
        setTimeout(() => {
          $("dashOdo").focus();
          $("dashOdo").scrollIntoView({ behavior: "smooth", block: "center" });
        }, 180);
      });
    }
    if ($("btnReloadUpdate")) {
      $("btnReloadUpdate").addEventListener("click", () => {
        if (state.waitingWorker) {
          state.waitingWorker.postMessage({ type: "SKIP_WAITING" });
        } else {
          location.reload();
        }
      });
    }
    if ($("trendChartModeSeg")) {
      $("trendChartModeSeg").addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cmode]");
        if (!btn) return;
        state.trendChartMode = btn.dataset.cmode;
        document.querySelectorAll("#trendChartModeSeg .chart-mode-btn").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderInteractiveTrendChart();
      });
    }
    ["mvRealHomeKwh", "mvBillRateRef"].forEach((id) => {
      if ($(id)) {
        $(id).addEventListener("input", () => {
          if (id === "mvRealHomeKwh") {
            localStorage.setItem(prefKey("mv_real_home"), $(id).value || "");
          }
          renderMeterVarianceCard();
        });
      }
    });
    if ($("chkExcludeBadDiff")) {
      $("chkExcludeBadDiff").addEventListener("change", renderVendorAnalytics);
    }

    document.querySelectorAll(".shortcut-card").forEach((card) => {
      card.addEventListener("click", () => {
        if (card.dataset.mode) setChargeMode(card.dataset.mode);
        switchTab(card.dataset.goto);
      });
    });

    document.querySelectorAll(".help-btn").forEach((b) => {
      b.addEventListener("click", (e) => {
        e.preventDefault();
        askChoice("คำอธิบาย", b.dataset.help, [{ label: "เข้าใจแล้ว", value: true, cls: "btn-primary" }]);
      });
    });

    // Settings
    $("themeGrid").addEventListener("click", (e) => {
      const chip = e.target.closest(".theme-chip");
      if (!chip) return;
      applyTheme(chip.dataset.themeId);
      saveSettingsToCloud();
    });

    $("qaChecklistBox").addEventListener("change", (e) => {
      const cb = e.target.closest("[data-qa-id]");
      if (!cb) return;
      state.settings.qaChecks = state.settings.qaChecks || {};
      state.settings.qaChecks[cb.dataset.qaId] = cb.checked;
      localStorage.setItem(prefKey("qa_checks"), JSON.stringify(state.settings.qaChecks));
      saveSettingsToCloud();
    });

    $("btnSaveGeneralSettings").addEventListener("click", () => {
      const s = state.settings;
      s.billAllocMode = $("setBillAllocMode").value || "avg";
      s.touOnRate = Math.max(0.5, Number($("setTouOnRate").value) || CFG.CAR.touOnPeakRate);
      s.touOffRate = Math.max(0.5, Number($("setTouOffRate").value) || CFG.CAR.touOffPeakRate);
      s.homeBaseUnits = Math.max(0, Number($("setHomeBaseUnits").value) || 200);
      s.homeBaseBill = Math.max(0, Number($("setHomeBaseBill").value) || 900);
      s.acEff13a = Math.min(100, Math.max(60, Number($("setAcEff13a").value) || 85));
      s.acEff7kw = Math.min(100, Math.max(60, Number($("setAcEff7kw").value) || 90));
      s.iceKmPerL = Math.max(1, Number($("setIceKmPerL").value) || 12);
      s.fallbackFuel = Math.max(1, Number($("setFallbackFuel").value) || 35.5);
      s.billDay = Math.min(28, Math.max(1, Number($("setBillDay").value) || 18));
      s.nextServiceKm = Math.max(0, Number($("setNextServiceKm").value) || 15000);
      s.deliveryDate = $("setDeliveryDate").value || CFG.CAR.deliveryDate;
      s.taxExpire = $("setTaxExpire").value || "";
      s.purchasePrice = Math.max(100000, Number($("setPurchasePrice").value) || CFG.CAR.purchasePrice || 600000);
      s.annualDeprecPct = Math.min(35, Math.max(2, Number($("setDeprecPct").value) || CFG.CAR.annualDeprecPct || 12));

      persistSettingsLocal(s);
      if (!state.fuelIsLive) state.fuelPrice = s.fallbackFuel;
      syncSettingsInputs();
      saveSettingsToCloud();
      calcCharge();
      renderAll();
      toast("บันทึกการตั้งค่าบิล & แจ้งเตือนเรียบร้อย");
    });

    $("btnSaveLoanSettings").addEventListener("click", () => {
      state.settings.loan = {
        bank: $("setLoanBank").value.trim(),
        contractNo: $("setLoanContract").value.trim(),
        monthlyBaht: Number($("setLoanMonthly").value) || 8000,
        totalMonths: Number($("setLoanTotalMonths").value) || 84,
        dueDay: Math.min(28, Math.max(1, Number($("setLoanDueDay").value) || 5))
      };
      localStorage.setItem(prefKey("loan_cfg"), JSON.stringify(state.settings.loan));
      syncLoanDefaults();
      saveSettingsToCloud();
      renderAll();
      toast("บันทึกสัญญาไฟแนนซ์เรียบร้อยแล้ว");
    });

    $("btnRefreshFuelNow").addEventListener("click", () => refreshFuelFromGas(true));
    $("btnTestDriveNow").addEventListener("click", testGoogleDriveConnection);

    // Custom Per-User Wallpaper Events
    $("setBgDim").addEventListener("input", () => {
      const dim = Number($("setBgDim").value) || 65;
      $("bgDimLbl").textContent = `${dim}%`;
      document.documentElement.style.setProperty("--user-bg-dim", (dim / 100).toFixed(2));
    });
    $("setBgDim").addEventListener("change", () => {
      state.settings.wallpaper = state.settings.wallpaper || { fileId: "", dim: 65, blur: 6 };
      state.settings.wallpaper.dim = Number($("setBgDim").value) || 65;
      persistSettingsLocal(state.settings);
      saveSettingsToCloud();
    });
    $("setBgBlur").addEventListener("input", () => {
      const blur = Number($("setBgBlur").value) || 0;
      $("bgBlurLbl").textContent = `${blur}px`;
      document.documentElement.style.setProperty("--user-bg-blur", `${blur}px`);
    });
    $("setBgBlur").addEventListener("change", () => {
      state.settings.wallpaper = state.settings.wallpaper || { fileId: "", dim: 65, blur: 6 };
      state.settings.wallpaper.blur = Number($("setBgBlur").value) || 0;
      persistSettingsLocal(state.settings);
      saveSettingsToCloud();
    });
    $("btnUploadWallpaper").addEventListener("click", uploadUserWallpaper);
    $("btnRemoveWallpaper").addEventListener("click", removeUserWallpaper);

    // Charge
    $("segHome").addEventListener("click", () => setChargeMode("home"));
    $("segDc").addEventListener("click", () => setChargeMode("dc"));
    $("btnCancelChargeEdit").addEventListener("click", resetChargeForm);

    $("touPeriodSeg").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tou]");
      if (!btn) return;
      setTouPeriod(btn.dataset.tou);
    });

    document.querySelectorAll(".chip-btn").forEach((chip) => {
      chip.addEventListener("click", () => {
        const val = Number(chip.dataset.target);
        $("socEnd").value = val;
        $("socEndRange").value = val;
        $("dcSocVerified").checked = true;
    if ($("dcNoIdleAc")) $("dcNoIdleAc").checked = true;
        calcCharge();
      });
    });

    $("socEndRange").addEventListener("input", (e) => {
      $("socEnd").value = e.target.value;
      $("dcSocVerified").checked = true;
      calcCharge();
    });
    $("socEnd").addEventListener("input", (e) => {
      $("socEndRange").value = Math.min(100, Math.max(5, Number(e.target.value) || 80));
      $("dcSocVerified").checked = true;
      calcCharge();
    });
    $("socStart").addEventListener("input", () => {
      $("dcSocVerified").checked = true;
      calcCharge();
    });

    ["homeChargerSelect", "acActualKwh", "unitRate", "effPct", "chargeKw", "discountBaht", "dcActualKwh", "dcActualCost", "dcSocVerified", "dcNoIdleAc", "touSplitOnHrs", "touSplitOffHrs"].forEach((id) => {
      $(id).addEventListener("input", calcCharge);
      $(id).addEventListener("change", calcCharge);
    });

    $("providerSelect").addEventListener("change", (e) => {
      const p = CFG.PROVIDERS.find((x) => x.id === e.target.value);
      if (p) applyDcProvider(p);
    });

    $("btnCopyBudget").addEventListener("click", () => {
      navigator.clipboard.writeText(String(state.lastPrimaryValue));
      toast(`คัดลอก ${state.lastPrimaryValue} แล้ว`);
    });
    $("btnSaveCharge").addEventListener("click", saveCharge);

    $("chargeFilterRow").addEventListener("click", (e) => {
      const chip = e.target.closest(".filter-chip");
      if (!chip) return;
      state.chargeFilter = chip.dataset.filter;
      document.querySelectorAll("#chargeFilterRow .filter-chip").forEach((c) => c.classList.toggle("active", c === chip));
      renderChargeHistory();
    });

    // Bill
    $("billModeVerified").addEventListener("click", () => setBillMode("verified"));
    $("billModeEstimated").addEventListener("click", () => setBillMode("estimated"));
    $("btnCancelBillEdit").addEventListener("click", resetBillForm);

    $("billDate").addEventListener("change", () => {
      if (!state.editingBillMonth) syncBillOdoDefaults(true);
      calcReverseBill();
    });

    ["billMonth", "billBaht", "billUnits", "billOdoStart", "billOdoEnd", "backfillMethod", "billEstDcKwh", "billEstDcCost", "billFt", "billTopRate", "billTouOnUnits", "billTouOffUnits"].forEach((id) => {
      $(id)?.addEventListener("input", calcReverseBill);
      $(id)?.addEventListener("change", calcReverseBill);
    });

    $("btnSaveBill").addEventListener("click", saveBill);
    $("btnShareSummary").addEventListener("click", shareBillSummary);
    $("btnAddCalendar").addEventListener("click", downloadBillCalendarIcs);
    $("btnExportCsv").addEventListener("click", exportCSV);

    // Loan
    $("btnSaveLoan").addEventListener("click", saveLoanPayment);
    $("btnCancelLoanEdit").addEventListener("click", resetLoanForm);

    // Maintenance & PDF Report
    $("btnSaveMaint").addEventListener("click", saveMaintenance);
    $("btnCancelMaintEdit").addEventListener("click", resetMaintForm);
    $("btnPrintPdf").addEventListener("click", printCleanReport);

    // Car Vault & Backup
    $("btnCopyVin").addEventListener("click", () => {
      const vin = getActiveCar().vin;
      if (!vin) return toast("ยังไม่ได้ตั้งค่าหมายเลขตัวถัง (VIN) ในโปรไฟล์รถ", "warn");
      navigator.clipboard.writeText(vin);
      toast("คัดลอกหมายเลขตัวถัง (VIN) แล้ว");
    });

    $("btnSaveCarProfile").addEventListener("click", () => {
      state.settings.carProfile = {
        name: $("setCarName").value.trim() || CFG.CAR.name,
        plate: $("setCarPlate").value.trim(),
        color: $("setCarColor").value.trim() || CFG.CAR.color,
        batteryKwh: Math.min(200, Math.max(10, Number($("setCarBattery").value) || 51.9)),
        obcKw: Math.min(22, Math.max(1, Number($("setCarObc").value) || 7.0)),
        vin: $("setCarVin").value.trim(),
        engineNo: $("setCarEngine").value.trim()
      };
      persistSettingsLocal(state.settings);
      saveSettingsToCloud();
      renderCarProfileUI();
      calcCharge();
      calcTrip();
      renderAll();
      toast("บันทึกโปรไฟล์รถเรียบร้อยแล้ว");
    });

    $("btnLoadSampleData").addEventListener("click", loadSampleDemoData);
    $("btnClearLocalData").addEventListener("click", clearLocalDemoData);
    $("btnSave12v").addEventListener("click", save12v);
    $("btnBackupJson").addEventListener("click", () => backupJson(false));
    $("restoreJsonInput").addEventListener("change", restoreJson);
  }

  function persistSettingsLocal(s) {
    localStorage.setItem(prefKey("theme"), s.theme || "nevo-dark");
    localStorage.setItem(prefKey("bill_alloc"), s.billAllocMode || "avg");
    localStorage.setItem(prefKey("tou_on"), String(s.touOnRate || CFG.CAR.touOnPeakRate));
    localStorage.setItem(prefKey("tou_off"), String(s.touOffRate || CFG.CAR.touOffPeakRate));
    localStorage.setItem(prefKey("base_units"), String(s.homeBaseUnits || CFG.HOME_BASE_UNITS));
    localStorage.setItem(prefKey("base_bill"), String(s.homeBaseBill || CFG.HOME_BASE_BILL));
    localStorage.setItem(prefKey("eff_13a"), String(s.acEff13a || 85));
    localStorage.setItem(prefKey("eff_7kw"), String(s.acEff7kw || 90));
    localStorage.setItem(prefKey("ice_kml"), String(s.iceKmPerL || CFG.ICE_KM_PER_LITER));
    localStorage.setItem(prefKey("fallback_fuel"), String(s.fallbackFuel || CFG.DEFAULT_FUEL_G95));
    localStorage.setItem(prefKey("bill_day"), String(s.billDay || CFG.DEFAULT_BILL_DAY));
    localStorage.setItem(prefKey("next_svc"), String(s.nextServiceKm || CFG.DEFAULT_NEXT_SERVICE_KM));
    localStorage.setItem(prefKey("delivery_date"), s.deliveryDate || "");
    localStorage.setItem(prefKey("tax_expire"), s.taxExpire || "");
    localStorage.setItem(prefKey("purchase_price"), String(s.purchasePrice || CFG.CAR.purchasePrice || 600000));
    localStorage.setItem(prefKey("deprec_pct"), String(s.annualDeprecPct || CFG.CAR.annualDeprecPct || 12));
    localStorage.setItem(prefKey("car_profile"), JSON.stringify(s.carProfile || defaultCarProfile()));
    localStorage.setItem(prefKey("wallpaper_cfg"), JSON.stringify(s.wallpaper || { fileId: "", dim: 65, blur: 6 }));
    localStorage.setItem(prefKey("provider_rates"), JSON.stringify(s.providerRates || {}));
    localStorage.setItem(prefKey("qa_checks"), JSON.stringify(s.qaChecks || {}));
    localStorage.setItem(prefKey("loan_cfg"), JSON.stringify(s.loan || CFG.DEFAULT_LOAN));
  }

  // --- DASHBOARD ODO & kWh/100km SNAPSHOTS ---
  async function saveDashStats() {
    const date = $("dashDate").value || todayISO();
    const odo = Number($("dashOdo").value) || 0;
    const kwh100 = Number($("dashKwh100").value) || CFG.EV_KWH_PER_100KM;
    const note = $("dashNote").value.trim();
    if (odo <= 0) return toast("กรุณากรอกเลขไมล์ปัจจุบัน (กม.)", "warn");

    const prevMax = getLatestOdo();
    if (state.editingDashIdx < 0 && prevMax > 0 && odo < prevMax && date >= (state.dash.updatedAt || "")) {
      const ok = await askConfirm("เลขไมล์น้อยกว่าค่าล่าสุด", `เลขไมล์ที่กรอก (${odo.toLocaleString()} กม.) น้อยกว่าเลขไมล์ล่าสุดในระบบ (${prevMax.toLocaleString()} กม.) ต้องการบันทึกต่อหรือไม่?`, "บันทึกต่อ");
      if (!ok) return;
    }

    const item = {
      id: state.editingDashIdx >= 0 ? state.dashHistory[state.editingDashIdx].id : ("dash_" + Date.now()),
      date,
      odo,
      kwh100,
      note
    };

    if (state.editingDashIdx >= 0) {
      state.dashHistory[state.editingDashIdx] = item;
      state.editingDashIdx = -1;
      $("btnSaveDashStats").textContent = "อัปเดตข้อมูลหน้าปัด";
    } else {
      state.dashHistory.push(item);
    }

    state.dashHistory.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.odo - a.odo));
    const latest = state.dashHistory[0];
    state.dash = { odo: latest.odo, kwh100: latest.kwh100, updatedAt: latest.date };

    localStorage.setItem(prefKey("dash_odo"), String(state.dash.odo));
    localStorage.setItem(prefKey("ev_100"), String(state.dash.kwh100));
    localStorage.setItem(prefKey("dash_at"), state.dash.updatedAt);

    await upsertRecord("dashHistory", state.dashHistory, item);
    if (!state.isDemo && state.db && state.user && navigator.onLine) {
      state.db.ref(`users/${state.user.uid}/dash`).set(state.dash).catch(() => {});
    }

    $("dashNote").value = "";
    $("dashDate").value = todayISO();
    syncDashInputs();
    syncBillOdoDefaults();
    renderAll();
    toast("บันทึกข้อมูลหน้าปัดรถเรียบร้อย");
  }

  function editDash(idx) {
    const d = state.dashHistory[idx];
    if (!d) return;
    state.editingDashIdx = idx;
    $("dashDate").value = d.date;
    $("dashOdo").value = d.odo;
    $("dashKwh100").value = d.kwh100;
    $("dashNote").value = d.note || "";
    $("btnSaveDashStats").textContent = "บันทึกการแก้ไขหน้าปัด";
    checkDashSanity();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteDash(idx) {
    const d = state.dashHistory[idx];
    if (!d) return;
    if (!(await askConfirm("ลบประวัติหน้าปัด", `ลบบันทึกหน้าปัดวันที่ ${d.date} (${Number(d.odo).toLocaleString()} กม.) ใช่ไหมครับ?`, "ลบรายการ", true))) return;
    state.dashHistory.splice(idx, 1);
    await removeRecord("dashHistory", state.dashHistory, d.id);
    if (state.dashHistory.length) {
      state.dashHistory.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.odo - a.odo));
      const latest = state.dashHistory[0];
      state.dash = { odo: latest.odo, kwh100: latest.kwh100, updatedAt: latest.date };
      if (!state.isDemo && state.db && state.user && navigator.onLine) state.db.ref(`users/${state.user.uid}/dash`).set(state.dash).catch(() => {});
    }
    syncDashInputs();
    renderAll();
    toast("ลบประวัติหน้าปัดแล้ว");
  }

  function renderDashHistory() {
    $("dashHistoryCount").textContent = state.dashHistory.length;
    $("dashHistoryList").innerHTML = state.dashHistory.length
      ? state.dashHistory.slice(0, 12).map((d, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong class="num">${Number(d.odo).toLocaleString()} กม. • ${d.kwh100} kWh/100km</strong>
              <div class="list-sub num">${d.date}${d.note ? ` • ${escapeHtml(d.note)}` : ""}</div>
            </div>
            <div class="item-actions">
              <button type="button" class="act-btn" data-edit-dash="${idx}" title="แก้ไข">✏️</button>
              <button type="button" class="act-btn del" data-del-dash="${idx}" title="ลบ">🗑️</button>
            </div>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีประวัติบันทึกหน้าปัด</div>`;

    document.querySelectorAll("[data-edit-dash]").forEach((b) => b.addEventListener("click", () => editDash(Number(b.dataset.editDash))));
    document.querySelectorAll("[data-del-dash]").forEach((b) => b.addEventListener("click", () => deleteDash(Number(b.dataset.delDash))));
  }

  // --- LOGIN / FIREBASE / LOGOUT ISOLATION ---
  function switchLoginTab(mode) {
    const isGoogle = mode === "google";
    $("loginTabGoogle").classList.toggle("active", isGoogle);
    $("loginTabEmail").classList.toggle("active", !isGoogle);
    $("googleLoginPane").classList.toggle("hidden", !isGoogle);
    $("emailLoginPane").classList.toggle("hidden", isGoogle);
  }

  function detachFirebaseListeners() {
    state.fbListeners.forEach(({ ref, fn }) => {
      try { ref.off("value", fn); } catch (_) {}
    });
    state.fbListeners = [];
  }

  function attachListener(ref, fn) {
    ref.on("value", fn);
    state.fbListeners.push({ ref, fn });
  }

  function initFirebase() {
    if (!window.firebase || !CFG.FIREBASE.apiKey) return;
    firebase.initializeApp(CFG.FIREBASE);
    state.db = firebase.database();

    attachListener(state.db.ref(".info/connected"), (snap) => {
      state.fbConnected = !!snap.val();
      updateSyncIndicator();
      if (state.fbConnected) flushOfflineQueue();
    });

    firebase.auth().getRedirectResult().catch(() => {});
    firebase.auth().onAuthStateChanged((user) => {
      if (user) {
        state.user = user;
        state.isDemo = false;
        state.settings = defaultSettings(user.uid);
        state.dash = {
          odo: Number(localStorage.getItem(prefKey("dash_odo", user.uid))) || 0,
          kwh100: Number(localStorage.getItem(prefKey("ev_100", user.uid))) || CFG.EV_KWH_PER_100KM,
          updatedAt: localStorage.getItem(prefKey("dash_at", user.uid)) || ""
        };
        applyTheme(state.settings.theme);
        syncSettingsInputs();
        renderCarProfileUI();
        showApp(user.email ? user.email.split("@")[0].toUpperCase() : "CLOUD");
        loadData();
        loadFuelPrice();
        flushOfflineQueue();
      }
    });
  }

  async function loginGoogle() {
    if (!window.firebase || !firebase.apps.length) return toast("ไม่พบการตั้งค่า Firebase", "err");
    const provider = new firebase.auth.GoogleAuthProvider();
    try {
      await firebase.auth().signInWithPopup(provider);
    } catch (err) {
      if (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment") {
        firebase.auth().signInWithRedirect(provider);
      } else {
        toast("ล็อกอิน Google ไม่สำเร็จ แนะนำใช้แท็บ อีเมล/รหัสผ่าน บน iPhone PWA", "err");
      }
    }
  }

  async function loginEmail() {
    const email = $("authEmail").value.trim();
    const pass = $("authPassword").value;
    if (!email || !pass) return toast("กรุณากรอกอีเมลและรหัสผ่าน", "warn");
    try {
      await firebase.auth().signInWithEmailAndPassword(email, pass);
    } catch (err) {
      toast("เข้าสู่ระบบไม่สำเร็จ: " + err.message, "err");
    }
  }

  async function signUpEmail() {
    const email = $("authEmail").value.trim();
    const pass = $("authPassword").value;
    if (!email || pass.length < 6) return toast("กรุณากรอกอีเมลและรหัสผ่านอย่างน้อย 6 ตัวอักษร", "warn");
    try {
      await firebase.auth().createUserWithEmailAndPassword(email, pass);
    } catch (err) {
      toast("สมัครสมาชิกไม่สำเร็จ: " + err.message, "err");
    }
  }

  function enterDemoMode() {
    state.isDemo = true;
    state.user = { uid: "demo_local", email: "" };
    state.settings = defaultSettings("demo_local");
    state.dash = {
      odo: Number(localStorage.getItem(prefKey("dash_odo", "demo_local"))) || 0,
      kwh100: Number(localStorage.getItem(prefKey("ev_100", "demo_local"))) || CFG.EV_KWH_PER_100KM,
      updatedAt: localStorage.getItem(prefKey("dash_at", "demo_local")) || ""
    };
    applyTheme(state.settings.theme);
    syncSettingsInputs();
    renderCarProfileUI();
    showApp("LOCAL");
    loadData();
    // ดึงราคาน้ำมันสดมาแสดงในโหมด Local ด้วย (อ่านอย่างเดียว ไม่เขียนขึ้นเซิร์ฟเวอร์)
    if (navigator.onLine) refreshFuelFromGas(false);
  }

  function showApp(badge) {
    $("loginScreen").classList.add("hidden");
    $("mainApp").classList.remove("hidden");
    $("modeBadge").textContent = badge;
    $("localDemoBar").classList.toggle("hidden", !state.isDemo);
    if ($("diagDriveRow")) $("diagDriveRow").classList.toggle("hidden", state.isDemo);
    if ($("btnTestDriveNow")) $("btnTestDriveNow").classList.toggle("hidden", state.isDemo);
    updateSyncIndicator();
    calcCharge();
    renderAll();
  }

  // --- SAMPLE DATA GENERATOR & RESET FOR PUBLIC LOCAL MODE ---
  async function loadSampleDemoData() {
    if (!state.isDemo) return;
    if (state.charges.length + state.bills.length > 0) {
      const ok = await askConfirm("โหลดข้อมูลตัวอย่าง", "ต้องการแทนที่ข้อมูลในโหมดทดลองปัจจุบันด้วยชุดข้อมูลตัวอย่างสำหรับการสาธิตใช่ไหมครับ?", "โหลดข้อมูลตัวอย่าง");
      if (!ok) return;
    }

    const d = new Date();
    const ym0 = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const d1 = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const ym1 = `${d1.getFullYear()}-${String(d1.getMonth() + 1).padStart(2, "0")}`;
    const d2 = new Date(d.getFullYear(), d.getMonth() - 2, 1);
    const ym2 = `${d2.getFullYear()}-${String(d2.getMonth() + 1).padStart(2, "0")}`;

    state.settings.carProfile = {
      name: "Changan NEVO Q05 (Sample)",
      plate: "1กข 9999",
      color: "Metallic Grey",
      batteryKwh: 51.9,
      obcKw: 7.0,
      vin: "SAMPLE000NEVOQ05",
      engineNo: "SAMPLE-MOTOR-01"
    };
    state.settings.deliveryDate = `${ym2}-01`;
    state.settings.purchasePrice = 600000;
    state.settings.annualDeprecPct = 12;
    state.settings.nextServiceKm = 15000;
    state.settings.loan = {
      bank: "Sample Leasing",
      contractNo: "DEMO-001",
      monthlyBaht: 8000,
      totalMonths: 84,
      dueDay: 5
    };
    persistSettingsLocal(state.settings);

    state.dashHistory = [
      { id: "d_s3", date: `${ym0}-18`, odo: 5420, kwh100: 14.8, note: "ข้อมูลตัวอย่างล่าสุด" },
      { id: "d_s2", date: `${ym1}-18`, odo: 3650, kwh100: 15.0, note: "รอบเดือนก่อน" },
      { id: "d_s1", date: `${ym2}-18`, odo: 1820, kwh100: 15.2, note: "เดือนแรก" }
    ];
    state.dash = { odo: 5420, kwh100: 14.8, updatedAt: `${ym0}-18` };
    localStorage.setItem(prefKey("dash_odo"), "5420");
    localStorage.setItem(prefKey("ev_100"), "14.8");
    localStorage.setItem(prefKey("dash_at"), `${ym0}-18`);

    state.charges = [
      { id: "c_s5", date: `${ym0}-16T12:00:00.000Z`, dateStr: `${ym0}-16`, touPeriod: "offpeak", providerId: "home_7kw", provider: "บ้าน • Wallbox 7kW", isHome: true, socStart: 25, socEnd: 90, socVerified: true, netKwh: 33.74, meterKwh: 37.48, eff: 0.9, cost: 0, rate: 0, isActual: false, note: "ชาร์จกลางคืน" },
      { id: "c_s4", date: `${ym0}-11T12:00:00.000Z`, dateStr: `${ym0}-11`, touPeriod: "normal", providerId: "pluz", provider: "EV Station PluZ", isHome: false, socStart: 20, socEnd: 85, socVerified: true, noIdleAc: true, netKwh: 33.74, meterKwh: 36.1, eff: 0.935, cost: 260, rate: 7.2, isActual: true, note: "ออกทริปต่างจังหวัด" },
      { id: "c_s3", date: `${ym0}-06T12:00:00.000Z`, dateStr: `${ym0}-06`, touPeriod: "normal", providerId: "home_13a", provider: "บ้าน • Portable 13A", isHome: true, socStart: 30, socEnd: 85, socVerified: true, netKwh: 28.55, meterKwh: 33.58, eff: 0.85, cost: 0, rate: 0, isActual: false, note: "ชาร์จบ้าน" },
      { id: "c_s2", date: `${ym0}-02T12:00:00.000Z`, dateStr: `${ym0}-02`, touPeriod: "normal", providerId: "pea", provider: "PEA VOLTA", isHome: false, socStart: 18, socEnd: 82, socVerified: true, noIdleAc: true, netKwh: 33.22, meterKwh: 35.5, eff: 0.936, cost: 245, rate: 6.9, isActual: true, note: "แวะปั๊มระหว่างทาง" },
      { id: "c_s1", date: `${ym1}-25T12:00:00.000Z`, dateStr: `${ym1}-25`, touPeriod: "normal", providerId: "home_7kw", provider: "บ้าน • Wallbox 7kW", isHome: true, socStart: 15, socEnd: 100, socVerified: true, netKwh: 44.12, meterKwh: 49.02, eff: 0.9, cost: 0, rate: 0, isActual: true, note: "ชาร์จเต็มก่อนเดินทาง" }
    ];

    state.bills = [
      { month: ym2, billDate: `${ym2}-18`, billBaht: 1380, billUnits: 325, odoStart: 0, odo: 1820, cycleDist: 1820, acUnits: 125, dcUnits: 0, dcCost: 0, avgRate: 4.25, appliedRate: 4.25, allocMode: "avg", carAcCost: 531.25, homeCost: 848.75, totalEvCost: 531.25, savedBaht: 4850, realEff: 88, mode: "estimated", stale: false },
      { month: ym1, billDate: `${ym1}-18`, billBaht: 1460, billUnits: 340, odoStart: 1820, odo: 3650, cycleDist: 1830, acUnits: 138, dcUnits: 32, dcCost: 230, avgRate: 4.29, appliedRate: 4.29, allocMode: "avg", carAcCost: 592.02, homeCost: 867.98, totalEvCost: 822.02, savedBaht: 4590, realEff: 89, mode: "verified", stale: false },
      { month: ym0, billDate: `${ym0}-18`, billBaht: 1420, billUnits: 330, odoStart: 3650, odo: 5420, cycleDist: 1770, acUnits: 120.08, dcUnits: 71.6, dcCost: 505, avgRate: 4.30, appliedRate: 4.30, allocMode: "avg", carAcCost: 516.34, homeCost: 903.66, totalEvCost: 1021.34, savedBaht: 4215, realEff: 91, mode: "verified", stale: false }
    ];

    state.loans = [
      { id: "l_s1", no: 1, payDate: `${ym2}-05`, amount: 8000, note: "งวดตัวอย่าง 1", slipUrl: "" },
      { id: "l_s2", no: 2, payDate: `${ym1}-05`, amount: 8000, note: "งวดตัวอย่าง 2", slipUrl: "" },
      { id: "l_s3", no: 3, payDate: `${ym0}-05`, amount: 8000, note: "งวดตัวอย่าง 3", slipUrl: "" }
    ];

    state.maints = [
      { id: "m_s1", date: `${ym0}-10T09:00:00.000Z`, categoryId: "Maintenance", category: "เช็กระยะ / ซ่อมบำรุง", cost: 758, odo: 5100, note: "เช็กระยะ 5,000 กม. • กรองแอร์ + ตรวจเช็กความปลอดภัย", milestoneKm: 5000 }
    ];

    state.batt12vLogs = [
      { id: "b12_s1", date: `${ym0}-18`, voltage: 12.65 }
    ];

    writeLocalNode("dashHistory", state.dashHistory);
    writeLocalNode("charges", state.charges);
    writeLocalNode("bills", state.bills);
    writeLocalNode("loans", state.loans);
    writeLocalNode("maintenance", state.maints);
    writeLocalNode("batt12v", state.batt12vLogs);

    syncSettingsInputs();
    syncDashInputs();
    syncLoanDefaults();
    syncBillOdoDefaults(true);
    renderCarProfileUI();
    renderAll();
    toast("โหลดข้อมูลตัวอย่างครบทุกโมดูลแล้ว ลองกดดูแต่ละแท็บได้เลย!");
  }

  async function clearLocalDemoData() {
    if (!state.isDemo) return;
    const ok = await askConfirm("ล้างข้อมูลโหมด Local ทั้งหมด", "ต้องการล้างข้อมูลตัวอย่างและค่าตั้งต้นในโหมด Local บนเครื่องนี้ให้เป็นศูนย์ทั้งหมดใช่ไหมครับ?", "ล้างเป็นศูนย์", true);
    if (!ok) return;

    clearUserLocalCache("demo_local");
    await deleteCachedWallpaper("wp_demo_local_");

    state.charges = [];
    state.bills = [];
    state.loans = [];
    state.maints = [];
    state.dashHistory = [];
    state.batt12vLogs = [];
    state.dash = { odo: 0, kwh100: CFG.EV_KWH_PER_100KM, updatedAt: "" };
    state.settings = defaultSettings("demo_local");

    $("dashOdo").value = "";
    $("dashKwh100").value = CFG.EV_KWH_PER_100KM;
    applyTheme(state.settings.theme);
    applyWallpaperVisuals("");
    syncSettingsInputs();
    syncDashInputs();
    syncLoanDefaults();
    resetBillForm();
    renderCarProfileUI();
    renderAll();
    toast("ล้างข้อมูลโหมด Local เป็นศูนย์เรียบร้อย พร้อมเริ่มจดรถของคุณเองได้เลย");
  }

  async function logout() {
    const ok = await askConfirm("ออกจากระบบ", "ต้องการออกจากระบบและล้างแคชของบัญชีนี้ในเครื่องใช่ไหมครับ? (ข้อมูลบน Firebase ยังอยู่ครบถ้วน)", "ออกจากระบบ");
    if (!ok) return;
    detachFirebaseListeners();
    if (!state.isDemo && state.user && state.user.uid) {
      clearUserLocalCache(state.user.uid);
      await deleteCachedWallpaper(`wp_${state.user.uid}_`);
    }
    applyWallpaperVisuals("");
    if (!state.isDemo && window.firebase && firebase.apps.length) {
      await firebase.auth().signOut().catch(() => {});
    }
    location.reload();
  }

  function switchTab(id) {
    state.currentTab = id;
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === id));
    $("btnOpenSettings").classList.toggle("active", id === "settings");
    const el = $(`tab-${id}`);
    if (el) el.classList.add("active");
    if (id === "maint" && !$("maintOdo").value && state.editingMaintIdx < 0) {
      const odo = getLatestOdo();
      if (odo > 0) $("maintOdo").value = String(odo);
    }
    if (id === "bill" && !state.editingBillMonth) {
      syncBillOdoDefaults();
      calcReverseBill();
    }
    if (id === "settings") {
      refreshQueueStatus();
      updateDiagnosticsUI();
    }
    renderReminders();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // --- CHARGE CALCULATOR (AC & DC + TOU + Remembered Provider Rates + SOH) ---
  function setChargeMode(mode) {
    state.chargeMode = mode;
    $("segHome").classList.toggle("active", mode === "home");
    $("segDc").classList.toggle("active", mode === "dc");
    $("acFields").classList.toggle("hidden", mode !== "home");
    $("dcFields").classList.toggle("hidden", mode === "home");
    applyRateForCurrentSelection();
    calcCharge();
  }

  function getSplitTouWeights() {
    const onHrs = Math.max(0, Number($("touSplitOnHrs")?.value) || 0);
    const offHrs = Math.max(0, Number($("touSplitOffHrs")?.value) || 0);
    const sum = onHrs + offHrs;
    return {
      onHrs,
      offHrs,
      onW: sum > 0 ? onHrs / sum : 0.3,
      offW: sum > 0 ? offHrs / sum : 0.7
    };
  }

  function setTouPeriod(period) {
    state.touPeriod = period || "normal";
    document.querySelectorAll("#touPeriodSeg .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tou === state.touPeriod);
    });
    $("touSplitBox").classList.toggle("hidden", state.touPeriod !== "split");
    applyRateForCurrentSelection();
    calcCharge();
  }

  function getRememberedProviderRate(providerId, period) {
    const map = state.settings.providerRates || {};
    const entry = map[providerId];
    if (!entry) return null;
    if (typeof entry === "number") return period === "normal" ? entry : null;
    return entry[period] || null;
  }

  function rememberProviderRate(providerId, period, rate) {
    if (!providerId || !(rate > 0)) return;
    state.settings.providerRates = state.settings.providerRates || {};
    if (typeof state.settings.providerRates[providerId] !== "object") {
      state.settings.providerRates[providerId] = {};
    }
    state.settings.providerRates[providerId][period || "normal"] = Number(rate.toFixed(2));
    localStorage.setItem(prefKey("provider_rates"), JSON.stringify(state.settings.providerRates));
    saveSettingsToCloud();
  }

  function applyDcProvider(p) {
    if (state.touPeriod === "split") {
      const w = getSplitTouWeights();
      const blended = w.onW * p.rate + w.offW * (p.offPeak || p.rate);
      $("unitRate").value = blended.toFixed(2);
    } else {
      const remembered = getRememberedProviderRate(p.id, state.touPeriod);
      if (remembered) {
        $("unitRate").value = remembered;
      } else if (state.touPeriod === "offpeak" && p.offPeak) {
        $("unitRate").value = p.offPeak;
      } else {
        $("unitRate").value = p.rate;
      }
    }
    $("effPct").value = Math.round(p.eff * 100);
    $("chargeKw").value = p.kw;
    calcCharge();
  }

  function applyRateForCurrentSelection() {
    if (state.chargeMode === "dc") {
      const p = CFG.PROVIDERS.find((x) => x.id === $("providerSelect").value);
      if (p) applyDcProvider(p);
    }
  }

  // Matches Settings allocation mode (avg vs marginal vs tou + split hours)
  function getLatestHomeRate(touPeriod = "normal", splitObj = null) {
    const onR = Number(state.settings.touOnRate) || CFG.CAR.touOnPeakRate;
    const offR = Number(state.settings.touOffRate) || CFG.CAR.touOffPeakRate;
    if (touPeriod === "split") {
      const w = splitObj || getSplitTouWeights();
      const sum = (Number(w.onHrs) || 0) + (Number(w.offHrs) || 0);
      const onW = sum > 0 ? Number(w.onHrs) / sum : 0.3;
      return onW * onR + (1 - onW) * offR;
    }
    if (state.settings.billAllocMode === "tou" || touPeriod === "onpeak" || touPeriod === "offpeak") {
      if (touPeriod === "onpeak") return onR;
      if (touPeriod === "offpeak") return offR;
    }
    const sortedBills = state.bills
      .filter((b) => (b.appliedRate > 0 || b.avgRate > 0))
      .sort((a, b) => (b.month || "").localeCompare(a.month || ""));
    if (sortedBills.length) {
      const latest = sortedBills[0];
      if (state.settings.billAllocMode === "marginal" && Number(latest.topRate) > 0) {
        return Number(latest.topRate);
      }
      return Number(latest.appliedRate || latest.avgRate);
    }
    return CFG.CAR.homeDefaultRate;
  }

  function getAcEfficiency(providerId) {
    if (providerId === "home_7kw") return (state.settings.acEff7kw || 90) / 100;
    return (state.settings.acEff13a || 85) / 100;
  }

  function calcCharge() {
    const start = Math.min(100, Math.max(0, Number($("socStart").value) || 0));
    const end = Math.min(100, Math.max(0, Number($("socEnd").value) || 0));
    const diff = Math.max(0, end - start);

    $("gaugeStartLbl").textContent = `${start}%`;
    $("gaugeEndLbl").textContent = `${end}%`;
    $("gaugeFill").style.left = `${start}%`;
    $("gaugeFill").style.width = `${diff}%`;

    document.querySelectorAll(".chip-btn").forEach((c) => {
      c.classList.toggle("active", Number(c.dataset.target) === end);
    });

    const netKwh = getActiveCar().batteryKwh * (diff / 100);
    const homeRateRef = getLatestHomeRate(state.touPeriod);

    if (state.chargeMode === "home") {
      const homeId = $("homeChargerSelect").value || "home_13a";
      const p = CFG.PROVIDERS.find((x) => x.id === homeId) || CFG.PROVIDERS[0];
      const eff = getAcEfficiency(homeId);
      const actKwh = Number($("acActualKwh").value) || 0;
      const meterKwh = actKwh > 0 ? actKwh : netKwh / eff;
      const estCost = meterKwh * homeRateRef;
      // คำนวณเวลาตามเกณฑ์ BMS แอป Changan (netKwh ÷ AC line kW เช่น 13A×228V ≈ 2.965 kW → 56%→100% = 7 ชม. 42 นาที)
      const effectiveNet = netKwh > 0 ? netKwh : (meterKwh * eff);
      const appMins = Math.round((effectiveNet / p.kw) * 60);
      // เผื่อเวลาปลั๊กจริงกรณีไฟบ้านดรอปช่วงหัวค่ำ + เกลี่ยเซลล์ LFP ช่วง 98–100% (~8% + 15 นาทีถ้าชาร์จเต็ม 100%)
      const realBufferMins = appMins > 0 ? Math.round(appMins * 1.07 + (end >= 99 ? 15 : 0)) : 0;
      state.lastPrimaryValue = Number(meterKwh.toFixed(2));
      $("readoutLabel").textContent = actKwh > 0
        ? "หน่วยไฟจริง (มิเตอร์/ปลั๊ก)"
        : `หน่วยไฟบ้าน (Eff ${Math.round(eff * 100)}%)`;
      $("resPrimary").textContent = `${meterKwh.toFixed(2)} kWh`;
      $("resMeta").innerHTML = `เข้าแบต ${netKwh.toFixed(2)} kWh • ≈ ${Math.round(estCost)} ฿ (${homeRateRef.toFixed(2)}/น.)<br/>แอปรถ ≈ ${Math.floor(appMins / 60)} ชม. ${appMins % 60} นาที<br/>ตัดเต็มจริง ≈ ${Math.floor(realBufferMins / 60)} ชม. ${realBufferMins % 60} นาที`;
      $("dcCompareHint").classList.add("hidden");
    } else {
      const rate = Number($("unitRate").value) || 7.5;
      const eff = (Number($("effPct").value) || 93) / 100;
      const kw = Number($("chargeKw").value) || 45;
      const disc = Number($("discountBaht").value) || 0;
      const actKwh = Number($("dcActualKwh").value) || 0;
      const actCost = Number($("dcActualCost").value) || 0;
      const socVerified = $("dcSocVerified").checked;

      const meterKwh = actKwh > 0 ? actKwh : (netKwh / eff);
      const calcCost = Math.ceil(Math.max(0, meterKwh * rate - disc));
      const finalCost = actCost > 0 ? actCost : calcCost;
      const effRate = meterKwh > 0 ? finalCost / meterKwh : rate;
      const realEff = (actKwh > 0 && netKwh > 0 && socVerified) ? Math.min(100, Math.round((netKwh / actKwh) * 100)) : null;
      const mins = Math.round((meterKwh / kw) * 60);
      state.lastPrimaryValue = Number(finalCost.toFixed(2));

      $("readoutLabel").textContent = actCost > 0 ? "ยอดจ่ายจริงตามสลิป" : "งบประมาณที่แนะนำ";
      $("resPrimary").textContent = `${Number(finalCost).toLocaleString()} ฿`;
      $("resMeta").innerHTML = `${meterKwh.toFixed(2)} kWh (${effRate.toFixed(2)} ฿/น.)<br/>${realEff ? `Eff จริง ${realEff}% • ` : ""}≈ ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;

      const homeNormalRate = getLatestHomeRate("normal");
      const effNet = (actKwh > 0 && !socVerified) ? (actKwh * eff) : netKwh;
      const homeEquivKwh = effNet / getAcEfficiency("home_13a");
      const homeEquivCost = homeEquivKwh * homeNormalRate;
      const delta = finalCost - homeEquivCost;
      const hint = $("dcCompareHint");
      hint.classList.remove("hidden");
      hint.textContent = delta >= 0
        ? `เทียบชาร์จบ้าน AC (${homeNormalRate.toFixed(2)} ฿/น.): ≈ ${Math.round(homeEquivCost)} ฿ (แพงกว่าบ้าน +${Math.round(delta)} ฿)`
        : `เทียบชาร์จบ้าน AC: ถูกกว่าบ้าน ${Math.round(Math.abs(delta))} ฿`;
    }
  }

  function findImpactedSavedBill(chargeItem) {
    const effDate = getEffectiveChargeDateStr(chargeItem);
    const sorted = state.bills.slice().sort((a, b) => (a.billDate || "").localeCompare(b.billDate || ""));
    for (let i = 0; i < sorted.length; i++) {
      const b = sorted[i];
      if (!b.billDate) continue;
      const prevDate = i > 0 ? sorted[i - 1].billDate : "";
      if (effDate > prevDate && effDate <= b.billDate) {
        return b;
      }
    }
    return null;
  }

  async function flagBillStaleIfImpacted(chargeItem) {
    const impacted = findImpactedSavedBill(chargeItem);
    if (!impacted || impacted.mode === "estimated") return;
    impacted.stale = true;
    await upsertRecord("bills", state.bills, impacted, "month");
    toast(`รายการชาร์จอยู่ในรอบบิล ${impacted.month} ที่บันทึกไปแล้ว แนะนำกดคำนวณบิลนั้นใหม่ครับ`, "warn");
  }

  async function saveCharge() {
    const start = Math.min(100, Math.max(0, Number($("socStart").value) || 0));
    const end = Math.min(100, Math.max(0, Number($("socEnd").value) || 0));
    const diff = Math.max(0, end - start);
    const dateVal = $("chargeDate").value || todayISO();
    const note = $("chargeNote").value.trim();
    const shiftNextCycle = $("chargeShiftNextCycle").checked;

    const actAc = Number($("acActualKwh").value) || 0;
    const actDcKwh = Number($("dcActualKwh").value) || 0;
    const actDcCost = Number($("dcActualCost").value) || 0;

    if (diff <= 0 && actAc <= 0 && actDcKwh <= 0) {
      return toast("กรุณาระบุ % แบตเริ่ม-จบ หรือหน่วยไฟจริง (kWh)", "warn");
    }

    const rawNetKwh = getActiveCar().batteryKwh * (diff / 100);
    const prevItem = state.editingChargeIdx >= 0 ? state.charges[state.editingChargeIdx] : null;
    const itemDate = dateVal === todayISO() && !prevItem ? new Date().toISOString() : (dateVal + "T12:00:00.000Z");

    let item;
    if (state.chargeMode === "home") {
      const homeId = $("homeChargerSelect").value || "home_13a";
      const p = CFG.PROVIDERS.find((x) => x.id === homeId) || CFG.PROVIDERS[0];
      const eff = getAcEfficiency(homeId);
      const meterKwh = actAc > 0 ? actAc : rawNetKwh / eff;
      const socVerified = diff > 0;
      const netKwh = socVerified ? rawNetKwh : (meterKwh * eff);
      item = {
        id: prevItem ? prevItem.id : ("chg_" + Date.now()),
        date: itemDate,
        dateStr: dateVal,
        shiftNextCycle,
        touPeriod: state.touPeriod,
        splitOnHrs: state.touPeriod === "split" ? getSplitTouWeights().onHrs : 0,
        splitOffHrs: state.touPeriod === "split" ? getSplitTouWeights().offHrs : 0,
        providerId: homeId,
        provider: p.name,
        isHome: true,
        socStart: socVerified ? start : 0,
        socEnd: socVerified ? end : 0,
        socVerified,
        netKwh: Number(netKwh.toFixed(2)),
        meterKwh: Number(meterKwh.toFixed(2)),
        eff: Number((socVerified && meterKwh > 0 ? Math.min(1, netKwh / meterKwh) : eff).toFixed(3)),
        cost: 0,
        rate: 0,
        isActual: actAc > 0,
        note
      };
    } else {
      const dcId = $("providerSelect").value;
      const p = CFG.PROVIDERS.find((x) => x.id === dcId);
      const rate = Number($("unitRate").value) || 7.5;
      const eff = (Number($("effPct").value) || 93) / 100;
      const disc = Number($("discountBaht").value) || 0;
      const socVerified = $("dcSocVerified").checked && diff > 0;
      const meterKwh = actDcKwh > 0 ? actDcKwh : (rawNetKwh / eff);
      const netKwh = socVerified ? rawNetKwh : (meterKwh * eff);
      const calcCost = Math.ceil(Math.max(0, meterKwh * rate - disc));
      const finalCost = actDcCost > 0 ? actDcCost : calcCost;
      const effRate = meterKwh > 0 ? finalCost / meterKwh : rate;

      rememberProviderRate(dcId, state.touPeriod, effRate);

      item = {
        id: prevItem ? prevItem.id : ("chg_" + Date.now()),
        date: itemDate,
        dateStr: dateVal,
        shiftNextCycle,
        touPeriod: state.touPeriod,
        splitOnHrs: state.touPeriod === "split" ? getSplitTouWeights().onHrs : 0,
        splitOffHrs: state.touPeriod === "split" ? getSplitTouWeights().offHrs : 0,
        providerId: dcId,
        provider: p ? p.name : "DC Charger",
        isHome: false,
        socStart: socVerified ? start : 0,
        socEnd: socVerified ? end : 0,
        socVerified,
        noIdleAc: $("dcNoIdleAc").checked,
        netKwh: Number(netKwh.toFixed(2)),
        meterKwh: Number(meterKwh.toFixed(2)),
        eff: Number((socVerified && meterKwh > 0 ? Math.min(1, netKwh / meterKwh) : eff).toFixed(3)),
        cost: Number(finalCost.toFixed(2)),
        rate: Number(effRate.toFixed(2)),
        isActual: actDcKwh > 0 || actDcCost > 0,
        note
      };
    }

    if (state.editingChargeIdx >= 0) state.charges[state.editingChargeIdx] = item;
    else state.charges.push(item);

    state.charges.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    await upsertRecord("charges", state.charges, item);
    await flagBillStaleIfImpacted(item);
    resetChargeForm();
    renderAll();
    toast("บันทึกประวัติการชาร์จเรียบร้อย");
  }

  function editCharge(idx) {
    const c = state.charges[idx];
    if (!c) return;
    state.editingChargeIdx = idx;
    $("chargeFormTitle").textContent = "แก้ไขรายการชาร์จ";
    $("btnCancelChargeEdit").classList.remove("hidden");
    if (c.touPeriod === "split") {
      $("touSplitOnHrs").value = c.splitOnHrs ?? 2;
      $("touSplitOffHrs").value = c.splitOffHrs ?? 5;
    }
    setTouPeriod(c.touPeriod || "normal");
    setChargeMode(c.isHome ? "home" : "dc");
    $("chargeDate").value = c.dateStr || (c.date || todayISO()).slice(0, 10);
    $("chargeNote").value = c.note || "";
    $("chargeShiftNextCycle").checked = !!c.shiftNextCycle;
    $("socStart").value = c.socStart ?? 25;
    $("socEnd").value = c.socEnd ?? 80;
    $("socEndRange").value = Math.min(100, Math.max(5, Number(c.socEnd) || 80));

    if (c.isHome) {
      const matchedHome = CFG.PROVIDERS.find((p) => p.isHome && (p.id === c.providerId || p.name === c.provider));
      $("homeChargerSelect").value = matchedHome ? matchedHome.id : "home_13a";
      $("acActualKwh").value = c.isActual ? c.meterKwh : "";
    } else {
      const matchedDc = CFG.PROVIDERS.find((p) => !p.isHome && (p.id === c.providerId || p.name === c.provider));
      if (matchedDc) $("providerSelect").value = matchedDc.id;
      $("unitRate").value = c.rate || 7.5;
      $("effPct").value = c.eff ? Math.round(c.eff * 100) : 93;
      $("dcActualKwh").value = c.isActual ? c.meterKwh : "";
      $("dcActualCost").value = c.isActual ? c.cost : "";
      $("dcSocVerified").checked = c.socVerified !== false;
      $("dcNoIdleAc").checked = c.noIdleAc !== false;
    }

    calcCharge();
    switchTab("charge");
  }

  function resetChargeForm() {
    state.editingChargeIdx = -1;
    $("chargeFormTitle").textContent = "บันทึกการชาร์จ";
    $("btnCancelChargeEdit").classList.add("hidden");
    $("chargeDate").value = todayISO();
    $("chargeNote").value = "";
    $("chargeShiftNextCycle").checked = false;
    $("acActualKwh").value = "";
    $("dcActualKwh").value = "";
    $("dcActualCost").value = "";
    $("dcSocVerified").checked = true;
    $("discountBaht").value = 0;
    setTouPeriod("normal");
    calcCharge();
  }

  async function deleteCharge(idx) {
    const t = state.charges[idx];
    if (!t) return;
    if (!(await askConfirm("ลบประวัติการชาร์จ", `ลบรายการ "${t.provider}" (${t.meterKwh} kWh) ใช่ไหมครับ?`, "ลบรายการ", true))) return;
    state.charges.splice(idx, 1);
    await removeRecord("charges", state.charges, t.id);
    await flagBillStaleIfImpacted(t);
    renderAll();
    toast("ลบรายการชาร์จแล้ว");
  }

  function renderAcDcSummary() {
    const acList = state.charges.filter((c) => c.isHome);
    const dcList = state.charges.filter((c) => !c.isHome);
    const acKwh = acList.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcKwh = dcList.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcCost = dcList.reduce((s, c) => s + (Number(c.cost) || 0), 0);
    const total = acKwh + dcKwh;

    const acPct = total > 0 ? Math.round((acKwh / total) * 100) : 0;
    const dcPct = total > 0 ? 100 - acPct : 0;

    $("chgCountBadge").textContent = `${state.charges.length} ครั้ง`;
    $("mixAcBar").style.width = `${total > 0 ? acPct : 100}%`;
    $("mixDcBar").style.width = `${dcPct}%`;
    $("mixAcLegend").textContent = `AC บ้าน: ${acKwh.toFixed(1)} kWh (${acPct}%)`;
    $("mixDcLegend").textContent = `DC ตู้: ${dcKwh.toFixed(1)} kWh (${dcPct}%)`;

    const acRate = getLatestHomeRate("normal");
    const dcRate = dcKwh > 0 ? dcCost / dcKwh : 0;
    $("statAcRate").textContent = `${acRate.toFixed(2)} ฿/kWh`;
    $("statDcRate").textContent = dcKwh > 0 ? `${dcRate.toFixed(2)} ฿/kWh` : "- ฿/kWh";
    $("statDcTotalCost").textContent = `${Math.round(dcCost).toLocaleString()} ฿`;

    // Real DC efficiency ONLY from verified-SOC actual receipt sessions
    const dcReal = dcList.filter((c) => c.isActual && c.socVerified !== false && (Number(c.socEnd) - Number(c.socStart)) >= 10 && c.netKwh > 0 && c.meterKwh > 0);
    let realDcEffRatio = 0.93;
    if (dcReal.length) {
      const sumNet = dcReal.reduce((s, c) => s + Number(c.netKwh), 0);
      const sumMeter = dcReal.reduce((s, c) => s + Number(c.meterKwh), 0);
      realDcEffRatio = Math.min(1, sumNet / sumMeter);
      $("statDcRealEff").textContent = `${Math.round(realDcEffRatio * 100)}% (${dcReal.length} สลิป)`;
    } else {
      $("statDcRealEff").textContent = "รอสลิป DC ที่ยืนยัน %";
    }

    // Battery Health (Est. SOH) from verified actual charges with delta SOC >= 30%
    const sohSamples = state.charges.filter((c) => c.isActual && c.socVerified !== false && (c.isHome || c.noIdleAc !== false) && (Number(c.socEnd) - Number(c.socStart)) >= 30 && c.meterKwh > 0);
    if (sohSamples.length >= 2) {
      const caps = sohSamples.map((c) => {
        const deltaFrac = (Number(c.socEnd) - Number(c.socStart)) / 100;
        const estLossFactor = c.isHome ? getAcEfficiency(c.providerId) : 0.93;
        return (Number(c.meterKwh) * estLossFactor) / deltaFrac;
      }).filter((cap) => cap > 35 && cap < 62);
      if (caps.length >= 2) {
        const avgCap = caps.reduce((a, b) => a + b, 0) / caps.length;
        const sohPct = Math.min(100, Math.max(70, Math.round((avgCap / getActiveCar().batteryKwh) * 100)));
        $("statSohEst").textContent = `~${sohPct}% (~${avgCap.toFixed(1)} kWh • ${caps.length} รอบ)`;
      } else {
        $("statSohEst").textContent = "รอข้อมูลสลิปเพิ่ม";
      }
    } else {
      $("statSohEst").textContent = `รอสลิปชาร์จจริง ≥30% (มี ${sohSamples.length}/2)`;
    }

    $("homeAcDcSplit").textContent = total > 0 ? `${acPct}% / ${dcPct}%` : "0% / 0%";
    $("homeTotalKwh").textContent = `${total.toFixed(1)} kWh`;
  }

  // --- BILLING, SAME-DAY CUTOFF, FROZEN SNAPSHOTS & 3-WAY CHECK ---
  function setBillMode(mode) {
    state.billMode = mode;
    $("billModeVerified").classList.toggle("active", mode === "verified");
    $("billModeEstimated").classList.toggle("active", mode === "estimated");
    $("backfillBox").classList.toggle("hidden", mode !== "estimated");
    calcReverseBill();
  }

  function getLatestOdo() {
    const billOdos = state.bills.map((b) => Number(b.odo) || 0);
    const mntOdos = state.maints.map((m) => Number(m.odo) || 0);
    const dashOdos = state.dashHistory.map((d) => Number(d.odo) || 0);
    return Math.max(0, Number(state.dash.odo) || 0, ...billOdos, ...mntOdos, ...dashOdos);
  }

  // Supports shiftNextCycle for charging done on meter-reading day after meter was read
  function getEffectiveChargeDateStr(c) {
    const raw = c.dateStr || (c.date || "").slice(0, 10);
    if (!raw || !c.shiftNextCycle) return raw;
    const dt = new Date(raw + "T12:00:00");
    dt.setDate(dt.getDate() + 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function getChargesForBillCycle(billDateStr) {
    if (!billDateStr) return state.charges;
    const prevBillDates = state.bills
      .map((b) => b.billDate)
      .filter((d) => d && d < billDateStr)
      .sort()
      .reverse();
    const startStr = prevBillDates.length ? prevBillDates[0] : "";
    return state.charges.filter((c) => {
      const effStr = getEffectiveChargeDateStr(c);
      return effStr > startStr && effStr <= billDateStr;
    });
  }

  function isLegacySuspiciousBill(b) {
    if (!b) return false;
    const noEnergy = (Number(b.acUnits) || 0) === 0 && (Number(b.dcUnits) || 0) === 0 && (Number(b.carAcCost) || 0) === 0;
    const hasDist = (Number(b.cycleDist) || 0) > 0;
    const missingMode = !b.mode && (Number(b.billBaht) || 0) > 0;
    return noEnergy && (hasDist || missingMode);
  }

  // Finds dashHistory kWh/100km snapshot nearest to targetDateStr when historical bill lacks evKwh100Snap
  function findNearestDashKwh100(targetDateStr) {
    if (!targetDateStr || !state.dashHistory.length) {
      return Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    }
    const targetMs = new Date(targetDateStr + "T12:00:00").getTime();
    let best = null;
    let bestDiff = Infinity;
    state.dashHistory.forEach((d) => {
      if (!d.date || !(Number(d.kwh100) > 0)) return;
      const diff = Math.abs(new Date(d.date + "T12:00:00").getTime() - targetMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = Number(d.kwh100);
      }
    });
    return best || Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
  }

  function getBillContextAssumptions() {
    const billDateStr = $("billDate").value || todayISO();
    if (state.editingBillMonth) {
      const existing = state.bills.find((b) => b.month === state.editingBillMonth);
      if (existing) {
        return {
          evKwh100: Number(existing.evKwh100Snap) || findNearestDashKwh100(existing.billDate || billDateStr),
          iceKmPerL: Number(existing.iceKmPerLSnap) || state.settings.iceKmPerL || 12,
          fuelPrice: Number(existing.fuelPriceSnap) || state.fuelPrice
        };
      }
    }
    return {
      evKwh100: findNearestDashKwh100(billDateStr),
      iceKmPerL: state.settings.iceKmPerL || 12,
      fuelPrice: state.fuelPrice
    };
  }

  function calcReverseBill() {
    const billDateStr = $("billDate").value;
    const cycleCharges = getChargesForBillCycle(billDateStr);
    const loggedAcItems = cycleCharges.filter((c) => c.isHome);
    const loggedDcItems = cycleCharges.filter((c) => !c.isHome);
    const loggedAcUnits = loggedAcItems.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const loggedDcUnits = loggedDcItems.reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const loggedDcCost = loggedDcItems.reduce((s, c) => s + (Number(c.cost) || 0), 0);

    const ctx = getBillContextAssumptions();
    const iceKmPerL = ctx.iceKmPerL;
    const evKwh100 = ctx.evKwh100;
    const refFuel = ctx.fuelPrice;
    const baseUnits = state.settings.homeBaseUnits || 200;
    const baseBill = state.settings.homeBaseBill || 900;
    const evKmPerKwh = 100 / evKwh100;
    const defaultAcEff = getAcEfficiency("home_13a");
    const icePerKm = refFuel / iceKmPerL;

    $("baseUnitsLabel").textContent = `เทียบฐานบ้านปกติ (${baseUnits.toLocaleString()} kWh)`;
    $("baseBillLabel").textContent = `เทียบฐานบิลเดิม (${baseBill.toLocaleString()} ฿)`;
    $("iceCompareLabel").textContent = `รถน้ำมัน (${iceKmPerL} กม./L • ${refFuel.toFixed(2)}฿)`;
    $("iceCostPerKm").textContent = `${icePerKm.toFixed(2)} ฿/กม.`;
    $("iceKmPerBaht").textContent = `≈ ${(1 / icePerKm).toFixed(2)} กม. ต่อ 1 บาท`;

    const latestOdo = getLatestOdo();
    const odoStart = Number($("billOdoStart").value) || 0;
    const odoEnd = Number($("billOdoEnd").value) || 0;
    const odoInvalid = odoEnd > 0 && odoEnd < odoStart;
    const hasOdoDelta = odoEnd > odoStart;
    const realDist = hasOdoDelta ? (odoEnd - odoStart) : 0;

    $("billDashRef").textContent = `${latestOdo > 0 ? latestOdo.toLocaleString() : "-"} กม. • ${evKwh100} kWh/100km`;

    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;
    const topRate = Number($("billTopRate").value) || 0;
    const ftVal = Number($("billFt").value) || 0;
    const touOnUnits = Number($("billTouOnUnits").value) || 0;
    const touOffUnits = Number($("billTouOffUnits").value) || 0;

    const estDcKwh = Number($("billEstDcKwh").value) || 0;
    const estDcCost = Number($("billEstDcCost").value) || 0;

    const isEstimated = state.billMode === "estimated";
    const effDcUnits = isEstimated ? (estDcKwh > 0 ? estDcKwh : loggedDcUnits) : loggedDcUnits;
    const effDcCost = isEstimated ? (estDcCost > 0 ? estDcCost : loggedDcCost) : loggedDcCost;

    let acUnits = loggedAcUnits;
    if (isEstimated) {
      const method = $("backfillMethod").value;
      if (method === "base_units" && billUnits > 0) {
        acUnits = Math.max(0, billUnits - baseUnits);
      } else if (realDist > 0) {
        const netNeeded = (realDist / 100) * evKwh100;
        const acNetNeeded = Math.max(0, netNeeded - effDcUnits * 0.93);
        acUnits = acNetNeeded / defaultAcEff;
      } else if (billUnits > 0) {
        acUnits = Math.max(0, billUnits - baseUnits);
      }
      if (billUnits > 0) acUnits = Math.min(billUnits, acUnits);
    }

    // Data Guardrails Box
    const guardErrors = [];
    if (odoInvalid) {
      guardErrors.push(`ไมล์จบรอบ (${odoEnd.toLocaleString()}) น้อยกว่าไมล์เริ่มรอบ (${odoStart.toLocaleString()})`);
    }
    const acExceedsBill = !isEstimated && billUnits > 0 && acUnits > billUnits;
    if (acExceedsBill) {
      guardErrors.push(`หน่วยชาร์จ AC ที่จดไว้ (${acUnits.toFixed(1)} kWh) สูงกว่าหน่วยรวมทั้งบิล (${billUnits.toFixed(1)} kWh) — ตรวจสอบวันตัดรอบบิล หรือติ๊ก "นับเข้ารอบบิลถัดไป" ในรายการชาร์จวันจดมิเตอร์`);
    }
    const guardBox = $("billGuardrailWarn");
    if (guardErrors.length) {
      guardBox.classList.remove("hidden");
      guardBox.innerHTML = guardErrors.map((g) => `⛔ ${escapeHtml(g)}`).join("<br/>");
    } else {
      guardBox.classList.add("hidden");
    }

    const distFromLogs = (loggedAcUnits + loggedDcUnits) * evKmPerKwh;
    const effDist = hasOdoDelta ? realDist : 0;
    if (hasOdoDelta) {
      $("cycleDistKm").textContent = `${realDist.toLocaleString()} กม. (ไมล์จริง)`;
    } else if (distFromLogs > 0) {
      $("cycleDistKm").textContent = `ยังไม่กรอกช่วงไมล์ (อิงชาร์จ ~${Math.round(distFromLogs)} กม.)`;
    } else {
      $("cycleDistKm").textContent = "ยังไม่มีข้อมูลระยะทาง";
    }

    $("sumAcUnits").textContent = `${acUnits.toFixed(2)} kWh ${isEstimated ? "(ประมาณ)" : `(${loggedAcItems.length} ครั้ง)`}`;
    $("sumDcUnits").textContent = `${effDcUnits.toFixed(2)} kWh (${effDcCost.toLocaleString()} ฿)`;

    const avgBillRate = (billBaht > 0 && billUnits > 0) ? (billBaht / billUnits) : 0;
    const allocMode = state.settings.billAllocMode;
    let appliedAcRate = avgBillRate > 0 ? avgBillRate : CFG.CAR.homeDefaultRate;
    let rateModeLabel = "เฉลี่ย";

    if (allocMode === "marginal" && topRate > 0) {
      appliedAcRate = topRate;
      rateModeLabel = "ขั้นบน";
    } else if (allocMode === "tou" || (touOnUnits + touOffUnits) > 0) {
      const onR = Number(state.settings.touOnRate) || CFG.CAR.touOnPeakRate;
      const offR = Number(state.settings.touOffRate) || CFG.CAR.touOffPeakRate;
      if (!isEstimated && loggedAcItems.length > 0) {
        let sumCost = 0;
        let sumK = 0;
        loggedAcItems.forEach((c) => {
          const k = Number(c.meterKwh) || 0;
          sumK += k;
          if (c.touPeriod === "onpeak") sumCost += k * onR;
          else if (c.touPeriod === "split") sumCost += k * getLatestHomeRate("split", { onHrs: c.splitOnHrs, offHrs: c.splitOffHrs });
          else sumCost += k * offR;
        });
        appliedAcRate = sumK > 0 ? (sumCost / sumK) : offR;
      } else if ((touOnUnits + touOffUnits) > 0) {
        appliedAcRate = (touOnUnits * onR + touOffUnits * offR) / (touOnUnits + touOffUnits);
      } else {
        appliedAcRate = offR;
      }
      rateModeLabel = "TOU";
    }

    const carAcCost = billBaht > 0 && billUnits > 0 ? Math.min(billBaht, acUnits * appliedAcRate) : acUnits * appliedAcRate;
    const totalEvCost = carAcCost + effDcCost;
    const homeCost = billBaht > 0 ? Math.max(0, billBaht - carAcCost) : 0;

    if (billBaht > 0 && billUnits > 0) {
      const evPct = Math.min(100, Math.round((acUnits / billUnits) * 100));
      $("splitEv").style.width = `${evPct}%`;
      $("splitHome").style.width = `${100 - evPct}%`;
      $("legendEv").textContent = `รถ EV AC (บิลบ้าน): ${evPct}%`;
      $("legendHome").textContent = `บ้าน: ${100 - evPct}%`;

      $("avgBillRate").textContent = `${appliedAcRate.toFixed(2)} ฿/kWh (${rateModeLabel})`;
      $("revCarCost").textContent = `${carAcCost.toFixed(2)} ฿`;
      $("revDcCost").textContent = `${effDcCost.toFixed(2)} ฿`;
      $("revTotalEvCost").textContent = `${totalEvCost.toFixed(2)} ฿`;
      $("revHomeCost").textContent = `${homeCost.toFixed(2)} ฿`;

      const unitDiff = (billUnits - acUnits) - baseUnits;
      $("diffFromBaseUnits").textContent = `${unitDiff >= 0 ? "+" : ""}${unitDiff.toFixed(0)} kWh`;
      const bahtDiff = billBaht - baseBill;
      $("diffFromBase").textContent = `${bahtDiff >= 0 ? "+" : ""}${bahtDiff.toFixed(2)} ฿`;
    } else {
      $("splitEv").style.width = "0%";
      $("splitHome").style.width = "100%";
      $("legendEv").textContent = "รถ EV AC (บิลบ้าน): 0%";
      $("legendHome").textContent = "บ้าน: 100%";
      $("avgBillRate").textContent = `รอกรอกบิล (อิง ${appliedAcRate.toFixed(2)} ฿/น.)`;
      $("revCarCost").textContent = `${carAcCost.toFixed(2)} ฿ (ประมาณ)`;
      $("revDcCost").textContent = `${effDcCost.toFixed(2)} ฿`;
      $("revTotalEvCost").textContent = `${totalEvCost.toFixed(2)} ฿`;
      $("revHomeCost").textContent = "0.00 ฿";
      $("diffFromBaseUnits").textContent = "-";
      $("diffFromBase").textContent = "-";
    }

    const dcNote = $("dcBillCompareNote");
    if (effDcUnits > 0 && effDcCost > 0) {
      const dcAvgRate = effDcCost / effDcUnits;
      const equivHomeKwh = effDcUnits * (0.93 / defaultAcEff);
      const equivHomeCost = equivHomeKwh * appliedAcRate;
      const extraCost = effDcCost - equivHomeCost;
      dcNote.classList.remove("hidden");
      dcNote.innerHTML = `<strong>เทียบ AC vs DC รอบนี้:</strong> ตู้ DC เฉลี่ย <b>${dcAvgRate.toFixed(2)} ฿/kWh</b> vs บ้าน <b>${appliedAcRate.toFixed(2)} ฿/kWh</b> (รวมส่วนต่าง Loss AC ${Math.round(defaultAcEff * 100)}%) → ${extraCost >= 0 ? `แพงกว่าชาร์จบ้าน ~<b>${Math.round(extraCost).toLocaleString()} ฿</b>` : `ถูกกว่าชาร์จบ้าน ~<b>${Math.round(Math.abs(extraCost)).toLocaleString()} ฿</b>`}`;
    } else {
      dcNote.classList.add("hidden");
    }

    const paidKwh = acUnits + effDcUnits;
    const distForCalc = hasOdoDelta ? realDist : distFromLogs;
    const evPerKm = distForCalc > 0 && totalEvCost > 0
      ? totalEvCost / distForCalc
      : (appliedAcRate * evKwh100) / 100;
    $("evCostPerKm").textContent = `${evPerKm.toFixed(2)} ฿/กม.`;
    $("evKmPerBaht").textContent = evPerKm > 0 ? `≈ ${(1 / evPerKm).toFixed(2)} กม. ต่อ 1 บาท` : "≈ -";

    // 3-Way Reconciliation
    const loggedTotal = loggedAcUnits + loggedDcUnits;
    const dashNetKwh = hasOdoDelta ? (realDist / 100) * evKwh100 : 0;
    $("reconPaid").textContent = paidKwh.toFixed(1);
    $("reconLogged").textContent = loggedTotal.toFixed(1);
    $("reconDash").textContent = dashNetKwh > 0 ? dashNetKwh.toFixed(1) : "-";

    const badge = $("reconBadge");
    const explain = $("reconExplain");
    if (isEstimated) {
      badge.className = "tag tag-bad";
      badge.textContent = "🔴 ประมาณการ";
      explain.textContent = "บิลนี้ใช้โหมดประมาณการย้อนหลัง ระบบจะติดป้าย [ประมาณการ] ในกราฟและไม่นำมาคำนวณค่า Efficiency จริงสะสม";
      $("realEffPct").textContent = "-";
    } else if (billBaht > 0 && billUnits > 0 && hasOdoDelta && paidKwh > 0) {
      const effReal = Math.min(100, Math.round((dashNetKwh / paidKwh) * 100));
      $("realEffPct").textContent = `${effReal}%`;
      const gapPct = paidKwh > 0 ? Math.abs(paidKwh - loggedTotal) / paidKwh : 0;
      if (!acExceedsBill && effReal >= 70 && effReal <= 98 && gapPct <= 0.15) {
        badge.className = "tag tag-ok";
        badge.textContent = "🟢 แม่นยำ";
        explain.textContent = "ข้อมูลการจดชาร์จ AC/DC บิลไฟ และเลขไมล์สอดคล้องกันดีมากครับ";
      } else {
        badge.className = "tag tag-warn";
        badge.textContent = "🟡 ควรตรวจเช็ก";
        explain.textContent = acExceedsBill
          ? "หน่วย AC ที่จดเกินหน่วยรวมทั้งบิล กรุณาตรวจสอบวันตัดรอบบิล"
          : (effReal < 70 || effReal > 98
            ? `ประสิทธิภาพจริง (${effReal}%) อยู่นอกช่วงปกติ 70–98% อาจจดการชาร์จไม่ครบ หรือค่า kWh/100km หน้าปัดเป็นค่า Trip สั้นๆ`
            : "หน่วยจากบิลกับที่จดไว้ต่างกันเกิน 15% ลองเช็กว่าลืมบันทึกชาร์จรอบใดหรือไม่");
      }
    } else {
      badge.className = "tag tag-warn";
      badge.textContent = "รอข้อมูลครบ";
      explain.textContent = "กรอกยอดบิล หน่วยรวม และช่วงเลขไมล์เริ่ม–จบ เพื่อให้ระบบกระทบยอดพลังงาน 3 ทางอัตโนมัติครับ";
      $("realEffPct").textContent = "-";
    }

    const verEffs = state.bills.filter((b) => b.mode === "verified" && !b.stale && b.realEff > 0 && b.realEff <= 100);
    $("avgRealEffPct").textContent = verEffs.length
      ? `${Math.round(verEffs.reduce((s, b) => s + Number(b.realEff), 0) / verEffs.length)}% (${verEffs.length} รอบ)`
      : "-";

    state.lastBillPreview = {
      acUnits: Number(acUnits.toFixed(2)),
      dcUnits: Number(effDcUnits.toFixed(2)),
      dcCost: Number(effDcCost.toFixed(2)),
      avgBillRate: Number(avgBillRate.toFixed(2)),
      appliedAcRate: Number(appliedAcRate.toFixed(2)),
      carAcCost: Number(carAcCost.toFixed(2)),
      homeCost: Number(homeCost.toFixed(2)),
      totalEvCost: Number(totalEvCost.toFixed(2)),
      effDist,
      odoStart,
      odoEnd,
      odoInvalid,
      acExceedsBill,
      hasOdoDelta,
      ftVal,
      topRate,
      touOnUnits,
      touOffUnits,
      evKwh100Snap: evKwh100,
      iceKmPerLSnap: iceKmPerL,
      fuelPriceSnap: refFuel,
      dashNetKwh,
      paidKwh,
      realEff: hasOdoDelta && paidKwh > 0 ? Math.min(100, Math.round((dashNetKwh / paidKwh) * 100)) : 0,
      savedBaht: hasOdoDelta ? Math.max(0, Math.round((effDist * icePerKm) - totalEvCost)) : 0
    };
  }

  async function saveBill() {
    calcReverseBill();
    const month = $("billMonth").value;
    const billDate = $("billDate").value;
    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;
    if (!month || !billDate || billBaht <= 0 || billUnits <= 0) {
      return toast("กรุณากรอกรอบบิล วันที่บิลออก ยอดเงิน และหน่วยรวมให้ครบ", "warn");
    }

    const p = state.lastBillPreview;
    if (p.odoInvalid) {
      return toast("ไม่สามารถบันทึกได้: ไมล์จบรอบน้อยกว่าไมล์เริ่มรอบ", "err");
    }
    if (p.acExceedsBill) {
      const proceed = await askConfirm(
        "หน่วยชาร์จ AC เกินหน่วยรวมทั้งบิล",
        `หน่วย AC ที่จดไว้ (${p.acUnits} kWh) สูงกว่าหน่วยรวมในบิล (${billUnits} kWh) หากบันทึกต่อ ค่าไฟบ้านสุทธิจะกลายเป็น 0 บาท ต้องการบันทึกต่อหรือไม่?`,
        "ยืนยันบันทึกต่อ",
        true
      );
      if (!proceed) return;
    }

    // Duplicate bill month guard (when not editing that month)
    const existing = state.bills.find((b) => b.month === month);
    if (existing && state.editingBillMonth !== month) {
      const overwrite = await askConfirm("มีบิลรอบเดือนนี้อยู่แล้ว", `รอบบิลเดือน ${month} เคยบันทึกไว้แล้ว ต้องการเขียนทับข้อมูลเดิมหรือไม่?`, "เขียนทับ");
      if (!overwrite) return;
    }

    const btn = $("btnSaveBill");
    const origTxt = btn.textContent;
    btn.disabled = true;
    btn.textContent = "กำลังบันทึก...";

    try {
      let fileUrl = existing ? (existing.fileUrl || "") : "";
      let fileId = existing ? (existing.fileId || "") : "";
      const fileInput = $("billFile");
      if (fileInput.files.length > 0) {
        btn.textContent = "กำลังย่อรูป & อัปโหลดบิล...";
        const up = await uploadAttachmentWithPrompt(fileInput.files[0], "Electricity_Bills", `elec_bill_${month}`, "bills", month);
        if (!up.ok) return;
        if (up.fileUrl) { fileUrl = up.fileUrl; fileId = up.fileId; }
      }

      const mode = state.billMode;
      const isEst = mode === "estimated";
      const cycleDist = p.hasOdoDelta ? p.effDist : Math.round((p.acUnits + p.dcUnits) * (100 / p.evKwh100Snap));
      const iceCost = (cycleDist / p.iceKmPerLSnap) * p.fuelPriceSnap;
      const savedBaht = Math.max(0, Math.round(iceCost - p.totalEvCost));

      const record = {
        month,
        billDate,
        billBaht,
        billUnits,
        odoStart: p.odoStart,
        odo: p.odoEnd || p.odoStart,
        cycleDist,
        acUnits: p.acUnits,
        dcUnits: p.dcUnits,
        dcCost: p.dcCost,
        avgRate: p.avgBillRate,
        appliedRate: p.appliedAcRate,
        allocMode: state.settings.billAllocMode,
        ft: p.ftVal || 0,
        topRate: p.topRate || 0,
        touOnUnits: p.touOnUnits || 0,
        touOffUnits: p.touOffUnits || 0,
        evKwh100Snap: p.evKwh100Snap,
        iceKmPerLSnap: p.iceKmPerLSnap,
        fuelPriceSnap: p.fuelPriceSnap,
        carAcCost: p.carAcCost,
        homeCost: p.homeCost,
        totalEvCost: p.totalEvCost,
        savedBaht,
        realEff: isEst ? 0 : p.realEff,
        mode,
        stale: false,
        fileUrl,
        fileId,
        backfillMethod: isEst ? $("backfillMethod").value : "",
        createdAt: existing && existing.createdAt ? existing.createdAt : new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const oldMonth = state.editingBillMonth;
      if (oldMonth && oldMonth !== month) {
        state.bills = state.bills.filter((b) => b.month !== oldMonth);
        await removeRecord("bills", state.bills, oldMonth);
      }

      const idx = state.bills.findIndex((b) => b.month === month);
      if (idx >= 0) state.bills[idx] = record;
      else state.bills.push(record);
      state.bills.sort((a, b) => a.month.localeCompare(b.month));

      await upsertRecord("bills", state.bills, record, "month");
      resetBillForm();
      renderAll();
      toast(`บันทึกบิลเดือน ${month} เรียบร้อย`);
    } finally {
      btn.disabled = false;
      btn.textContent = origTxt;
    }
  }

  function editBill(month) {
    const b = state.bills.find((x) => x.month === month);
    if (!b) return;
    state.editingBillMonth = month;
    $("billFormTitle").textContent = `แก้ไขบิล ${month}`;
    $("btnCancelBillEdit").classList.remove("hidden");
    $("billMonth").value = b.month;
    $("billDate").value = b.billDate || todayISO();
    $("billBaht").value = b.billBaht || "";
    $("billUnits").value = b.billUnits || "";
    $("billOdoStart").value = b.odoStart ?? Math.max(0, (Number(b.odo) || 0) - (Number(b.cycleDist) || 0));
    $("billOdoEnd").value = b.odo || "";
    $("billFt").value = b.ft || "";
    $("billTopRate").value = b.topRate || "";
    $("billTouOnUnits").value = b.touOnUnits || "";
    $("billTouOffUnits").value = b.touOffUnits || "";
    $("billEstDcKwh").value = b.dcUnits || 0;
    $("billEstDcCost").value = b.dcCost || 0;
    if (b.backfillMethod) $("backfillMethod").value = b.backfillMethod;

    const targetMode = (b.mode === "estimated" || isLegacySuspiciousBill(b)) ? "estimated" : "verified";
    setBillMode(targetMode);
    switchTab("bill");
  }

  function resetBillForm() {
    state.editingBillMonth = null;
    $("billFormTitle").textContent = "คำนวณย้อนกลับจากบิลการไฟฟ้า";
    $("btnCancelBillEdit").classList.add("hidden");
    $("billMonth").value = currentMonthISO();
    $("billDate").value = todayISO();
    $("billBaht").value = "";
    $("billUnits").value = "";
    $("billFt").value = "";
    $("billTopRate").value = "";
    $("billTouOnUnits").value = "";
    $("billTouOffUnits").value = "";
    $("billEstDcKwh").value = "0";
    $("billEstDcCost").value = "0";
    $("billFile").value = "";
    setBillMode("verified");
    syncBillOdoDefaults(true);
    calcReverseBill();
  }

  async function deleteBill(month) {
    const b = state.bills.find((x) => x.month === month);
    if (!b) return;
    if (!(await askConfirm("ลบบิลค่าไฟ", `ต้องการลบบิลรอบเดือน ${month} ใช่ไหมครับ?`, "ลบบิล", true))) return;
    if (b.fileId) await maybeTrashDriveFile(b.fileId, "ไฟล์บิลค่าไฟ");
    state.bills = state.bills.filter((x) => x.month !== month);
    await removeRecord("bills", state.bills, month);
    if (state.editingBillMonth === month) resetBillForm();
    renderAll();
    toast(`ลบบิลเดือน ${month} แล้ว`);
  }

  // --- UNIFIED LIFETIME STATS & TCO ---
  function computeLifetimeStats() {
    const billsSaved = state.bills.reduce((s, b) => s + (Number(b.savedBaht) || 0), 0);
    const hasEstimated = state.bills.some((b) => b.mode === "estimated");
    const hasLegacy = state.bills.some((b) => isLegacySuspiciousBill(b) || b.stale);

    const latestBillDate = state.bills.map((b) => b.billDate).filter(Boolean).sort().reverse()[0] || "";
    const unbilled = state.charges.filter((c) => getEffectiveChargeDateStr(c) > latestBillDate);

    const unbAcKwh = unbilled.filter((c) => c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const unbDcKwh = unbilled.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const unbDcCost = unbilled.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.cost) || 0), 0);

    const evKwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const icePerKm = state.fuelPrice / (state.settings.iceKmPerL || 12);
    const homeRate = getLatestHomeRate("normal");

    const unbKm = (unbAcKwh + unbDcKwh) * (100 / evKwh100);
    const unbAcCost = unbAcKwh * homeRate;
    const unbEvCost = unbAcCost + unbDcCost;
    const unbSaved = Math.max(0, Math.round((unbKm * icePerKm) - unbEvCost));

    const totalBillKm = state.bills.reduce((s, b) => s + (Number(b.cycleDist) || 0), 0);
    const totalBillAcCost = state.bills.reduce((s, b) => s + (Number(b.carAcCost) || 0), 0);
    const allDcCost = state.charges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.cost) || 0), 0)
      + state.bills.filter((b) => b.mode === "estimated").reduce((s, b) => s + (Number(b.dcCost) || 0), 0);

    const totalEvEnergyCost = totalBillAcCost + unbAcCost + allDcCost;
    const totalKm = Math.max(getLatestOdo(), totalBillKm + unbKm);

    return {
      totalSaved: billsSaved + unbSaved,
      billsSaved,
      unbSaved,
      billCount: state.bills.length,
      hasEstimated,
      hasLegacy,
      totalEvEnergyCost,
      totalKm,
      avgCostPerKm: totalKm > 0 && totalEvEnergyCost > 0 ? (totalEvEnergyCost / totalKm) : 0
    };
  }

  function renderTcoCard() {
    const st = computeLifetimeStats();
    const maintTotal = state.maints.reduce((s, m) => s + (Number(m.cost) || 0), 0);
    const loanTotal = state.loans.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    const evCost = Math.round(st.totalEvEnergyCost);

    const curM = currentMonthISO();
    const monthBill = state.bills.filter((b) => b.month === curM).reduce((s, b) => s + (Number(b.carAcCost) || 0), 0);
    const monthDc = state.charges.filter((c) => !c.isHome && (c.dateStr || (c.date || "").slice(0, 10)).slice(0, 7) === curM).reduce((s, c) => s + (Number(c.cost) || 0), 0);
    const monthMaint = state.maints.filter((m) => (m.date || "").slice(0, 7) === curM).reduce((s, m) => s + (Number(m.cost) || 0), 0);
    const monthLoan = state.loans.filter((l) => (l.payDate || "").slice(0, 7) === curM).reduce((s, l) => s + (Number(l.amount) || 0), 0);

    const incLoan = state.tcoIncludeLoan;
    const grandTotal = evCost + maintTotal + (incLoan ? loanTotal : 0);
    const monthTotal = Math.round(monthBill + monthDc + monthMaint + (incLoan ? monthLoan : 0));

    const denom = Math.max(1, grandTotal);
    const evPct = Math.round((evCost / denom) * 100);
    const maintPct = Math.round((maintTotal / denom) * 100);
    const loanPct = incLoan ? Math.max(0, 100 - evPct - maintPct) : 0;

    $("tcoBarEv").style.width = `${grandTotal > 0 ? evPct : 100}%`;
    $("tcoBarMaint").style.width = `${maintPct}%`;
    $("tcoBarLoan").style.width = `${loanPct}%`;

    $("tcoLegEv").textContent = `ไฟ AC+DC: ${evCost.toLocaleString()} ฿`;
    $("tcoLegMaint").textContent = `ดูแลรถ: ${maintTotal.toLocaleString()} ฿`;
    $("tcoLegLoan").textContent = incLoan ? `ค่างวด: ${loanTotal.toLocaleString()} ฿` : `ค่างวด: (ซ่อน ${loanTotal.toLocaleString()} ฿)`;

    $("tcoMonthCost").textContent = `${monthTotal.toLocaleString()} ฿`;
    $("tcoTotalCost").textContent = `${grandTotal.toLocaleString()} ฿`;
    $("tcoCostPerKm").textContent = st.totalKm > 0 && grandTotal > 0
      ? `${(grandTotal / st.totalKm).toFixed(2)} ฿/กม. (${incLoan ? "รวมผ่อน" : "ไม่รวมผ่อน"})`
      : "- ฿/กม.";

    // Economic Net TCO (Depreciation + Energy + Maintenance)
    const price = Number(state.settings.purchasePrice) || CFG.CAR.purchasePrice || 600000;
    const depRate = (Number(state.settings.annualDeprecPct) || CFG.CAR.annualDeprecPct || 12) / 100;
    const ageYears = Math.max(0, getCarAgeMonths() / 12);
    const estResale = Math.round(price * Math.pow(1 - depRate, ageYears));
    const accruedDeprec = Math.max(0, price - estResale);
    const netEconTotal = accruedDeprec + evCost + maintTotal;
    const netPerKmTxt = st.totalKm > 0 ? `${(netEconTotal / st.totalKm).toFixed(2)} ฿/กม.` : `${netEconTotal.toLocaleString()} ฿`;
    $("tcoNetEconomic").textContent = `~${estResale.toLocaleString()} ฿ • สุทธิ ${netPerKmTxt}`;
  }

  function renderLifetimeStats() {
    const st = computeLifetimeStats();
    $("homeSaved").textContent = `${st.totalSaved.toLocaleString()} ฿`;
    $("totalSavedBadge").textContent = `รวม ${st.totalSaved.toLocaleString()} ฿`;
    $("homeAvgCostKm").textContent = st.avgCostPerKm > 0 ? `${st.avgCostPerKm.toFixed(2)} ฿/กม.` : "- ฿/กม.";

    const parts = [];
    if (st.billCount > 0) parts.push(`บิล ${st.billCount} รอบ`);
    if (st.unbSaved > 0) parts.push(`+ชาร์จใหม่ ${st.unbSaved.toLocaleString()}฿`);
    if (st.hasLegacy) parts.push("⚠ มีบิลรอคำนวณใหม่");
    else if (st.hasEstimated) parts.push("มีประมาณการ");
    $("homeSavedSub").textContent = parts.join(" • ") || "ยังไม่มีข้อมูลบิล";

    const latestOdo = getLatestOdo();
    const nextSvc = state.settings.nextServiceKm || 15000;
    $("homeLatestOdo").textContent = latestOdo > 0
      ? `${latestOdo.toLocaleString()} / ${nextSvc.toLocaleString()} กม.`
      : `- / ${nextSvc.toLocaleString()} กม.`;

    renderTcoCard();
  }

  function renderSavingsTrend() {
    const chartEl = $("savingsTrendChart");
    const listEl = $("billHistoryList");

    if (!state.bills.length) {
      chartEl.innerHTML = `<div class="empty" style="width:100%;">บันทึกบิลเดือนแรกเพื่อดูกราฟแนวโน้มความประหยัด</div>`;
      listEl.innerHTML = "";
      return;
    }

    const maxSaved = Math.max(...state.bills.map((b) => Number(b.savedBaht) || 0), 100);
    chartEl.innerHTML = state.bills.slice(-6).map((b) => {
      const saved = Number(b.savedBaht) || 0;
      const hPct = Math.max(8, Math.round((saved / maxSaved) * 100));
      const shortM = b.month.slice(5) + "/" + b.month.slice(2, 4);
      const isEst = b.mode === "estimated" || isLegacySuspiciousBill(b) || b.stale;
      return `
        <div class="trend-col">
          <div class="trend-val num">${isEst ? "~" : ""}${saved.toLocaleString()}</div>
          <div class="trend-bar ${isEst ? "est" : ""}" style="height:${hPct}%"></div>
          <div class="trend-lbl num">${shortM}</div>
        </div>
      `;
    }).join("");

    listEl.innerHTML = state.bills.slice().reverse().map((b) => {
      const legacy = isLegacySuspiciousBill(b);
      const isEst = b.mode === "estimated";
      const tagHtml = b.stale
        ? `<span class="tag tag-bad">🔄 ชาร์จเปลี่ยน กดบันทึกใหม่</span>`
        : legacy
          ? `<span class="tag tag-bad">⚠ ควรแก้ไข</span>`
          : isEst
            ? `<span class="tag tag-warn">ประมาณการ</span>`
            : `<span class="tag tag-ok">จริง</span>`;
      const ftText = b.ft > 0 ? ` • Ft ${Number(b.ft).toFixed(4)}` : "";
      const dcText = Number(b.dcUnits) > 0 ? ` • DC ${Number(b.dcUnits).toFixed(1)}kWh/${Number(b.dcCost || 0).toLocaleString()}฿` : "";
      return `
        <div class="list-item">
          <div style="flex:1;">
            <strong>รอบบิล ${b.month}${tagHtml}</strong>
            <div class="list-sub num">ออก ${b.billDate} • วิ่ง ${Number(b.cycleDist || 0).toLocaleString()} กม. • AC ${Number(b.carAcCost || 0).toFixed(0)} ฿${dcText}${ftText}</div>
          </div>
          <div style="text-align:right;">
            <strong class="num accent">+${Number(b.savedBaht || 0).toLocaleString()} ฿</strong>
            ${b.fileUrl ? `<div><a class="list-link" href="${b.fileUrl}" target="_blank" rel="noopener">ดูบิล</a></div>` : ""}
          </div>
          <div class="item-actions">
            <button type="button" class="act-btn" data-edit-bill="${b.month}" title="แก้ไข">✏️</button>
            <button type="button" class="act-btn del" data-del-bill="${b.month}" title="ลบ">🗑️</button>
          </div>
        </div>
      `;
    }).join("");

    document.querySelectorAll("[data-edit-bill]").forEach((btn) => btn.addEventListener("click", () => editBill(btn.dataset.editBill)));
    document.querySelectorAll("[data-del-bill]").forEach((btn) => btn.addEventListener("click", () => deleteBill(btn.dataset.delBill)));
  }

  function renderChargeHistory() {
    const cycleIds = new Set(getChargesForBillCycle($("billDate").value).map((c) => c.id || (c.date + c.meterKwh)));
    const filtered = state.charges.map((c, origIdx) => ({ c, origIdx })).filter(({ c }) => {
      if (state.chargeFilter === "ac") return !!c.isHome;
      if (state.chargeFilter === "dc") return !c.isHome;
      if (state.chargeFilter === "cycle") return cycleIds.has(c.id || (c.date + c.meterKwh));
      return true;
    });

    $("chargeHistoryList").innerHTML = filtered.length
      ? filtered.slice(0, 30).map(({ c, origIdx }) => {
          const dStr = c.dateStr || (c.date || "").slice(0, 10);
          const typeTag = c.isHome ? `<span class="tag tag-ac">AC</span>` : `<span class="tag tag-dc">DC</span>`;
          const touTag = c.touPeriod && c.touPeriod !== "normal"
            ? `<span class="tag tag-tou">${c.touPeriod === "offpeak" ? "Off-Peak" : c.touPeriod === "split" ? "ข้ามช่วง TOU" : "On-Peak"}</span>`
            : "";
          const shiftTag = c.shiftNextCycle ? `<span class="tag tag-warn">รอบถัดไป</span>` : "";
          const actTag = c.isActual ? `<span class="tag tag-ok">${c.isHome ? "มิเตอร์จริง" : "สลิปจริง"}</span>` : "";
          const socTxt = (c.socVerified === false && c.socStart === 0 && c.socEnd === 0) ? "ไม่ระบุ %" : `${c.socStart ?? 0}% → ${c.socEnd ?? 0}%`;
          const rateTxt = !c.isHome && c.meterKwh > 0 ? ` • ${(Number(c.cost || 0) / Number(c.meterKwh)).toFixed(2)} ฿/น.` : "";
          return `
            <div class="list-item">
              <div style="flex:1;">
                <strong>${escapeHtml(c.provider)}${typeTag}${touTag}${actTag}${shiftTag}</strong>
                <div class="list-sub num">${dStr} • ${socTxt} • ${c.meterKwh} kWh${rateTxt}${c.note ? ` • ${escapeHtml(c.note)}` : ""}</div>
              </div>
              <strong class="num privacy">${c.isHome ? "บิลบ้าน" : `${Number(c.cost || 0).toLocaleString()} ฿`}</strong>
              <div class="item-actions">
                <button type="button" class="act-btn" data-edit-charge="${origIdx}" title="แก้ไข">✏️</button>
                <button type="button" class="act-btn del" data-del-charge="${origIdx}" title="ลบ">🗑️</button>
              </div>
            </div>
          `;
        }).join("")
      : `<div class="empty">ไม่พบประวัติการชาร์จในตัวกรองนี้</div>`;

    document.querySelectorAll("[data-edit-charge]").forEach((btn) => btn.addEventListener("click", () => editCharge(Number(btn.dataset.editCharge))));
    document.querySelectorAll("[data-del-charge]").forEach((btn) => btn.addEventListener("click", () => deleteCharge(Number(btn.dataset.delCharge))));
  }

  function shareBillSummary() {
    const month = $("billMonth").value || "-";
    const modeLbl = state.billMode === "estimated" ? "(ประมาณการ)" : "(จดจริง)";
    const dist = $("cycleDistKm").textContent;
    const acCost = $("revCarCost").textContent;
    const dcCost = $("revDcCost").textContent;
    const totalEv = $("revTotalEvCost").textContent;
    const homeCost = $("revHomeCost").textContent;
    const perKm = $("evCostPerKm").textContent;
    const badge = $("reconBadge").textContent;
    const text = `สรุปบิล My Q05 รอบ ${month} ${modeLbl}\n• ระยะทาง: ${dist}\n• ค่าชาร์จ AC บ้าน: ${acCost}\n• ค่าชาร์จ DC นอกบ้าน: ${dcCost}\n• รวมค่ารถ: ${totalEv} (${perKm})\n• ค่าไฟบ้านสุทธิ: ${homeCost}\n• สถานะข้อมูล: ${badge}`;
    navigator.clipboard.writeText(text).then(() => toast("คัดลอกสรุปแล้ว นำไปวางส่งใน LINE ได้เลย"));
  }

  function downloadBillCalendarIcs() {
    const d = state.settings.billDay;
    const now = new Date();
    let y = now.getFullYear(), m = now.getMonth() + 1;
    if (now.getDate() >= d) { m += 1; if (m > 12) { m = 1; y += 1; } }
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT",
      `DTSTART:${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}T090000`,
      `DTEND:${y}${String(m).padStart(2, "0")}${String(d).padStart(2, "0")}T093000`,
      "RRULE:FREQ=MONTHLY",
      "SUMMARY:จดบิลค่าไฟ & เลขไมล์ My Q05",
      "DESCRIPTION:เปิดแอป My Q05 Companion เพื่อกรอกยอดบิลการไฟฟ้าและอัปเดตหน้าปัดรถ",
      "END:VEVENT", "END:VCALENDAR"
    ].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    a.download = "my-q05-bill-reminder.ics";
    a.click();
  }

  // --- TRIP PLANNER MODAL ---
  function calcTrip() {
    const dist = Number($("tripDist").value) || 0;
    const soc = Number($("tripSoc").value) || 90;
    const speed = Number($("tripSpeed").value) || 100;
    $("tripSpeedLbl").textContent = speed;

    const round = dist * 2;
    const baseKwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const speedFactor = speed <= 90 ? 0.9 : speed <= 100 ? 1.0 : speed <= 110 ? 1.12 : speed <= 120 ? 1.25 : 1.38;
    const estKwh100 = baseKwh100 * speedFactor;
    const needKwh = (round / 100) * estKwh100;
    const needPct = Math.round((needKwh / getActiveCar().batteryKwh) * 100);
    const leftPct = soc - needPct;

    $("tripRound").textContent = `${round.toLocaleString()} กม.`;
    $("tripNeed").textContent = `${needPct}% (~${needKwh.toFixed(1)} kWh)`;
    $("tripLeft").textContent = `${leftPct}%`;

    const homeCost = Math.round((needKwh / getAcEfficiency("home_13a")) * getLatestHomeRate("normal"));
    const dcCost = Math.round((needKwh / 0.93) * 7.5);
    $("tripCostEst").textContent = `บ้าน ~${homeCost} ฿ / ตู้ DC ~${dcCost} ฿`;

    const badge = $("tripStatus");
    if (leftPct >= 20) {
      badge.className = "trip-badge trip-green";
      badge.textContent = "🟢 ไป–กลับสบาย ไม่ต้องแวะชาร์จ";
    } else if (leftPct >= 5) {
      badge.className = "trip-badge trip-yellow";
      badge.textContent = "🟡 พอถึงบ้าน แต่ควรเผื่อจุดชาร์จขากลับ";
    } else {
      badge.className = "trip-badge trip-red";
      badge.textContent = `🔴 ต้องแวะชาร์จเพิ่มอย่างน้อย ~${Math.max(15, 20 - leftPct)}%`;
    }
  }

  // --- LOAN / INSTALLMENTS (With Duplicate Guard & Upload Lock/Retry) ---
  async function saveLoanPayment() {
    const no = Number($("loanNo").value) || getNextLoanNo();
    const payDate = $("loanPayDate").value || todayISO();
    const amount = Number($("loanAmount").value) || state.settings.loan.monthlyBaht;
    const note = $("loanNote").value.trim();
    const fileInput = $("loanSlipFile");

    const dupIdx = state.loans.findIndex((l, idx) => Number(l.no) === no && idx !== state.editingLoanIdx);
    if (dupIdx >= 0) {
      const ok = await askConfirm("เลขงวดซ้ำ", `งวดที่ ${no} เคยบันทึกไว้แล้ว (${state.loans[dupIdx].payDate}) ต้องการเขียนทับงวดที่ ${no} เดิมหรือไม่?`, "เขียนทับงวดเดิม");
      if (!ok) return;
      state.editingLoanIdx = dupIdx;
    }

    const prev = state.editingLoanIdx >= 0 ? state.loans[state.editingLoanIdx] : null;
    const recId = prev ? prev.id : ("loan_" + Date.now());

    const btn = $("btnSaveLoan");
    const origTxt = btn.textContent;
    btn.disabled = true;
    btn.textContent = "กำลังบันทึก...";

    try {
      let slipUrl = prev ? (prev.slipUrl || "") : "";
      let slipFileId = prev ? (prev.slipFileId || "") : "";

      if (fileInput.files.length > 0) {
        btn.textContent = "กำลังย่อรูป & อัปโหลดสลิป...";
        const up = await uploadAttachmentWithPrompt(fileInput.files[0], "Installments", `installment_${String(no).padStart(2, "0")}`, "loans", recId);
        if (!up.ok) return;
        if (up.fileUrl) { slipUrl = up.fileUrl; slipFileId = up.fileId; }
      }

      const item = { id: recId, no, payDate, amount, note, slipUrl, slipFileId };
      if (state.editingLoanIdx >= 0) state.loans[state.editingLoanIdx] = item;
      else state.loans.push(item);

      state.loans.sort((a, b) => a.no - b.no);
      await upsertRecord("loans", state.loans, item);
      resetLoanForm();
      renderAll();
      toast(`บันทึกค่างวดที่ ${no} เรียบร้อยแล้ว`);
    } finally {
      btn.disabled = false;
      btn.textContent = origTxt;
    }
  }

  function editLoan(idx) {
    const l = state.loans[idx];
    if (!l) return;
    state.editingLoanIdx = idx;
    $("loanFormTitle").textContent = `แก้ไขงวดที่ ${l.no}`;
    $("btnCancelLoanEdit").classList.remove("hidden");
    $("loanNo").value = l.no;
    $("loanPayDate").value = l.payDate;
    $("loanAmount").value = l.amount;
    $("loanNote").value = l.note || "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetLoanForm() {
    state.editingLoanIdx = -1;
    $("loanFormTitle").textContent = "บันทึกการชำระค่างวด & สลิป";
    $("btnCancelLoanEdit").classList.add("hidden");
    $("loanNo").value = getNextLoanNo();
    $("loanAmount").value = state.settings.loan.monthlyBaht;
    $("loanNote").value = "";
    $("loanSlipFile").value = "";
  }

  async function deleteLoan(idx) {
    const l = state.loans[idx];
    if (!l) return;
    if (!(await askConfirm("ลบประวัติค่างวด", `ต้องการลบประวัติงวดที่ ${l.no} ใช่ไหมครับ?`, "ลบรายการ", true))) return;
    if (l.slipFileId) await maybeTrashDriveFile(l.slipFileId, "สลิปค่างวด");
    state.loans.splice(idx, 1);
    await removeRecord("loans", state.loans, l.id);
    syncLoanDefaults();
    renderAll();
    toast(`ลบงวดที่ ${l.no} แล้ว`);
  }

  function renderLoans() {
    const cfg = state.settings.loan;
    const totalM = cfg.totalMonths || 84;
    const paidCount = state.loans.length;
    const paidSum = state.loans.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    const totalContract = totalM * (cfg.monthlyBaht || 0);
    const remainSum = Math.max(0, totalContract - paidSum);
    const pct = Math.min(100, Math.round((paidCount / totalM) * 100));

    $("homeLoanProgress").textContent = `${paidCount} / ${totalM}`;
    $("homeLoanSub").textContent = `เหลือ ${Math.max(0, totalM - paidCount)} งวด`;
    $("loanPctBadge").textContent = `${pct}%`;
    $("loanProgressBar").style.width = `${pct}%`;
    $("loanPaidLabel").textContent = `จ่ายแล้ว: ${paidCount} งวด`;
    $("loanRemainLabel").textContent = `เหลือ: ${Math.max(0, totalM - paidCount)} งวด`;
    $("loanTotalPaid").textContent = `${paidSum.toLocaleString()} ฿`;
    $("loanTotalRemain").textContent = `${remainSum.toLocaleString()} ฿`;
    $("loanBankInfo").textContent = [cfg.bank, cfg.contractNo].filter(Boolean).join(" • ") || "ตั้งค่าได้ที่ ⚙️";

    $("loanHistoryList").innerHTML = state.loans.length
      ? state.loans.slice().reverse().map((l, revIdx) => {
          const origIdx = state.loans.length - 1 - revIdx;
          return `
            <div class="list-item">
              <div style="flex:1;">
                <strong>งวดที่ ${l.no} / ${totalM}</strong>
                <div class="list-sub num">${l.payDate}${l.note ? ` • ${escapeHtml(l.note)}` : ""}</div>
              </div>
              <div style="text-align:right;">
                <strong class="num privacy">${Number(l.amount).toLocaleString()} ฿</strong>
                ${l.slipUrl ? `<div><a class="list-link" href="${l.slipUrl}" target="_blank" rel="noopener">ดูสลิป</a></div>` : ""}
              </div>
              <div class="item-actions">
                <button type="button" class="act-btn" data-edit-loan="${origIdx}" title="แก้ไข">✏️</button>
                <button type="button" class="act-btn del" data-del-loan="${origIdx}" title="ลบ">🗑️</button>
              </div>
            </div>
          `;
        }).join("")
      : `<div class="empty">ยังไม่มีประวัติการส่งงวด</div>`;

    document.querySelectorAll("[data-edit-loan]").forEach((b) => b.addEventListener("click", () => editLoan(Number(b.dataset.editLoan))));
    document.querySelectorAll("[data-del-loan]").forEach((b) => b.addEventListener("click", () => deleteLoan(Number(b.dataset.delLoan))));
  }

  // --- MAINTENANCE + OFFICIAL 11-STEP SCHEDULE (KM + TIME-BASED) ---
  function getCarAgeMonths() {
    const deliv = state.settings.deliveryDate || CFG.CAR.deliveryDate;
    if (!deliv) return 0;
    const start = new Date(deliv + "T00:00:00");
    const now = new Date();
    const diffDays = (now - start) / 86400000;
    return Math.max(0, Number((diffDays / 30.4375).toFixed(1)));
  }

  function isMilestoneDone(m) {
    return state.maints.some((r) => {
      if (Number(r.milestoneKm) === m.km) return true;
      const isMaintCat = r.categoryId === "Maintenance" || (r.category || "").includes("เช็กระยะ");
      if (!isMaintCat) return false;
      const rOdo = Number(r.odo) || 0;
      return rOdo > 0 && Math.abs(rOdo - m.km) <= 1500;
    });
  }

  function recomputeNextServiceKm() {
    const nextUndone = (CFG.SERVICE_SCHEDULE || []).find((m) => !isMilestoneDone(m));
    if (nextUndone) {
      state.settings.nextServiceKm = nextUndone.km;
      localStorage.setItem(prefKey("next_svc"), String(nextUndone.km));
      $("setNextServiceKm").value = nextUndone.km;
      saveSettingsToCloud();
    }
  }

  function getComponentStatuses() {
    const rules = CFG.COMPONENT_RULES || [];
    const latestOdo = getLatestOdo();
    const baseDate = state.settings.deliveryDate || CFG.CAR.deliveryDate || todayISO();
    const nowMs = new Date(todayISO() + "T12:00:00").getTime();

    return rules.map((rule) => {
      // Find latest maintenance entry replacing this component
      let lastDate = baseDate;
      let lastOdo = 0;
      let replaced = false;

      const sortedMaints = state.maints.slice().sort((a, b) => {
        const da = (a.date || "").slice(0, 10);
        const db = (b.date || "").slice(0, 10);
        return db.localeCompare(da) || ((Number(b.odo) || 0) - (Number(a.odo) || 0));
      });

      for (const m of sortedMaints) {
        const text = `${m.note || ""} ${m.category || ""}`.toLowerCase();
        let matched = rule.keywords.some((kw) => text.includes(kw.toLowerCase()));
        if (!matched && Number(m.milestoneKm) > 0) {
          const schedRow = (CFG.SERVICE_SCHEDULE || []).find((s) => s.km === Number(m.milestoneKm));
          if (schedRow) {
            matched = rule.keywords.some((kw) => schedRow.items.toLowerCase().includes(kw.toLowerCase()));
          }
        }
        if (matched) {
          lastDate = (m.date || baseDate).slice(0, 10);
          lastOdo = Number(m.odo) || Number(m.milestoneKm) || 0;
          replaced = true;
          break;
        }
      }

      const kmUsed = Math.max(0, latestOdo - lastOdo);
      const monthsUsed = Math.max(0, (nowMs - new Date(lastDate + "T12:00:00").getTime()) / (86400000 * 30.4375));
      const kmPct = Math.min(100, Math.round((kmUsed / rule.intervalKm) * 100));
      const monthPct = Math.min(100, Math.round((monthsUsed / rule.intervalMonths) * 100));
      const maxPct = Math.max(kmPct, monthPct);

      return {
        ...rule,
        replaced,
        lastDate,
        lastOdo,
        kmUsed,
        monthsUsed: Number(monthsUsed.toFixed(1)),
        kmRemain: Math.max(0, rule.intervalKm - kmUsed),
        monthsRemain: Number(Math.max(0, rule.intervalMonths - monthsUsed).toFixed(1)),
        kmPct,
        monthPct,
        maxPct
      };
    });
  }

  function renderComponentTimers() {
    const box = $("componentTimersList");
    if (!box) return;
    const list = getComponentStatuses();
    box.innerHTML = list.map((c) => {
      const barCls = (pct) => (pct >= 95 ? "danger" : pct >= 80 ? "warn" : "");
      const statusTag = c.maxPct >= 100
        ? `<span class="tag tag-bad">ครบกำหนด</span>`
        : c.maxPct >= 85
          ? `<span class="tag tag-warn">ใกล้ครบ</span>`
          : `<span class="tag tag-ok">ปกติ</span>`;
      return `
        <div class="comp-card">
          <div class="comp-top">
            <strong>${escapeHtml(c.name)}${statusTag}</strong>
            <span class="list-sub num">${c.replaced ? `เปลี่ยนล่าสุด ${c.lastOdo.toLocaleString()} กม.` : "นับจากวันรับรถ"}</span>
          </div>
          <div class="comp-bars">
            <div>
              <div class="mini-prog-lbl num"><span>ระยะทาง</span><span>${c.kmUsed.toLocaleString()}/${(c.intervalKm / 1000).toFixed(0)}k กม.</span></div>
              <div class="mini-prog"><div class="${barCls(c.kmPct)}" style="width:${c.kmPct}%"></div></div>
            </div>
            <div>
              <div class="mini-prog-lbl num"><span>อายุเวลา</span><span>${c.monthsUsed}/${c.intervalMonths} ด.</span></div>
              <div class="mini-prog"><div class="${barCls(c.monthPct)}" style="width:${c.monthPct}%"></div></div>
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  function renderServiceSchedule() {
    renderComponentTimers();
    const sched = CFG.SERVICE_SCHEDULE || [];
    const ageMonths = getCarAgeMonths();
    $("carAgeLabel").textContent = `${ageMonths.toFixed(1)} เดือน (รับรถ ${state.settings.deliveryDate || CFG.CAR.deliveryDate})`;

    let doneCount = 0;
    let firstUndone = null;

    const html = sched.map((m) => {
      const done = isMilestoneDone(m);
      if (done) doneCount += 1;
      else if (!firstUndone) firstUndone = m;
      const isNext = !done && firstUndone && m.km === firstUndone.km;
      const timeDueSoon = !done && ageMonths >= (m.months - 1);
      return `
        <div class="svc-item ${done ? "done" : (isNext ? "next" : "")}">
          <div style="flex:1;">
            <strong class="num">${m.km.toLocaleString()} กม. / ${m.months} ด. ${done ? "✅" : (timeDueSoon ? "⏰ ครบกำหนดเดือน" : (isNext ? "◀ ถัดไป" : ""))}</strong>
            <div class="svc-meta">${m.items}<br/>อะไหล่ ${m.parts.toLocaleString()} + ค่าแรง ${m.labor.toLocaleString()} (${m.frt} ชม.)</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div class="num" style="font-weight:700;">${m.total.toLocaleString()} ฿</div>
            ${done
              ? `<span class="tag tag-ok" style="margin:3px 0 0;">ทำแล้ว</span>`
              : `<button type="button" class="btn btn-primary btn-xs" style="margin-top:4px;" data-fill-svc="${m.km}">บันทึก</button>`}
          </div>
        </div>
      `;
    }).join("");

    $("svcDoneBadge").textContent = `${doneCount} / ${sched.length}`;
    $("svcScheduleList").innerHTML = html;

    const totalSpent = state.maints.reduce((s, r) => s + (Number(r.cost) || 0), 0);
    $("maintTotalSpent").textContent = `${totalSpent.toLocaleString()} ฿`;

    document.querySelectorAll("[data-fill-svc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const km = Number(btn.dataset.fillSvc);
        const m = sched.find((x) => x.km === km);
        if (!m) return;
        resetMaintForm();
        state.pendingMilestoneKm = km;
        $("maintCategory").value = "Maintenance";
        $("maintCost").value = m.total;
        $("maintOdo").value = getLatestOdo() > 0 ? getLatestOdo() : km;
        $("maintNote").value = `เช็กระยะ ${km.toLocaleString()} กม. (${m.months} ด.) • ${m.items}`;
        $("maintFormTitle").textContent = `บันทึกเช็กระยะ ${km.toLocaleString()} กม.`;
        $("maintFormTitle").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
  }

  async function saveMaintenance() {
    const catId = $("maintCategory").value;
    const cost = Number($("maintCost").value) || 0;
    const odo = Number($("maintOdo").value) || 0;
    const note = $("maintNote").value.trim();
    const fileInput = $("maintFile");
    const prev = state.editingMaintIdx >= 0 ? state.maints[state.editingMaintIdx] : null;
    const recId = prev ? prev.id : ("mnt_" + Date.now());

    const btn = $("btnSaveMaint");
    const origTxt = btn.textContent;
    btn.disabled = true;
    btn.textContent = "กำลังบันทึก...";

    try {
      let fileUrl = prev ? (prev.fileUrl || "") : "";
      let fileId = prev ? (prev.fileId || "") : "";

      if (fileInput.files.length > 0) {
        btn.textContent = "กำลังย่อรูป & อัปโหลด...";
        const up = await uploadAttachmentWithPrompt(fileInput.files[0], catId, catId.toLowerCase(), "maintenance", recId);
        if (!up.ok) return;
        if (up.fileUrl) { fileUrl = up.fileUrl; fileId = up.fileId; }
      }

      const cat = CFG.MAINT_CATEGORIES.find((c) => c.id === catId);
      const milestoneKm = prev ? (prev.milestoneKm || null) : state.pendingMilestoneKm;
      const item = {
        id: recId,
        date: prev ? prev.date : new Date().toISOString(),
        categoryId: catId,
        category: cat ? cat.label : catId,
        cost,
        odo,
        note,
        fileUrl,
        fileId,
        milestoneKm
      };

      if (state.editingMaintIdx >= 0) state.maints[state.editingMaintIdx] = item;
      else state.maints.unshift(item);

      await upsertRecord("maintenance", state.maints, item);
      if (catId === "Maintenance") recomputeNextServiceKm();

      resetMaintForm();
      renderAll();
      toast("บันทึกรายการดูแลรถเรียบร้อย");
    } finally {
      btn.disabled = false;
      btn.textContent = origTxt;
    }
  }

  function editMaint(idx) {
    const m = state.maints[idx];
    if (!m) return;
    state.editingMaintIdx = idx;
    $("maintFormTitle").textContent = "แก้ไขรายการดูแลรถ";
    $("btnCancelMaintEdit").classList.remove("hidden");
    if (m.categoryId) $("maintCategory").value = m.categoryId;
    $("maintCost").value = m.cost;
    $("maintOdo").value = m.odo;
    $("maintNote").value = m.note || "";
    $("maintFormTitle").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function resetMaintForm() {
    state.editingMaintIdx = -1;
    state.pendingMilestoneKm = null;
    $("maintFormTitle").textContent = "บันทึกดูแลรถ & เอกสาร";
    $("btnCancelMaintEdit").classList.add("hidden");
    $("maintCost").value = "";
    $("maintOdo").value = "";
    $("maintNote").value = "";
    $("maintFile").value = "";
  }

  async function deleteMaint(idx) {
    const m = state.maints[idx];
    if (!m) return;
    if (!(await askConfirm("ลบรายการดูแลรถ", `ลบรายการ "${m.category}" (${Number(m.cost || 0).toLocaleString()} ฿) ใช่ไหมครับ?`, "ลบรายการ", true))) return;
    if (m.fileId) await maybeTrashDriveFile(m.fileId, "เอกสารดูแลรถ");
    const wasMaint = m.categoryId === "Maintenance" || (m.category || "").includes("เช็กระยะ");
    state.maints.splice(idx, 1);
    await removeRecord("maintenance", state.maints, m.id);
    if (wasMaint) recomputeNextServiceKm();
    renderAll();
    toast("ลบรายการดูแลรถแล้ว");
  }

  function renderMaintHistory() {
    $("maintHistoryList").innerHTML = state.maints.length
      ? state.maints.slice(0, 25).map((m, idx) => `
          <div class="list-item">
            <div style="flex:1;">
              <strong>${escapeHtml(m.category)}</strong>
              <div class="list-sub num">${(m.date || "").slice(0, 10)} • ${Number(m.odo || 0).toLocaleString()} กม.${m.note ? ` • ${escapeHtml(m.note)}` : ""}</div>
            </div>
            <div style="text-align:right;">
              <strong class="num privacy">${Number(m.cost || 0).toLocaleString()} ฿</strong>
              ${m.fileUrl ? `<div><a class="list-link" href="${m.fileUrl}" target="_blank" rel="noopener">เปิดไฟล์</a></div>` : ""}
            </div>
            <div class="item-actions">
              <button type="button" class="act-btn" data-edit-maint="${idx}" title="แก้ไข">✏️</button>
              <button type="button" class="act-btn del" data-del-maint="${idx}" title="ลบ">🗑️</button>
            </div>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีรายการบำรุงรักษา</div>`;

    document.querySelectorAll("[data-edit-maint]").forEach((btn) => btn.addEventListener("click", () => editMaint(Number(btn.dataset.editMaint))));
    document.querySelectorAll("[data-del-maint]").forEach((btn) => btn.addEventListener("click", () => deleteMaint(Number(btn.dataset.delMaint))));
  }

  // --- DEDICATED CLEAN PDF PRINT REPORT ---
  function printCleanReport() {
    const st = computeLifetimeStats();
    const maintTotal = state.maints.reduce((s, m) => s + (Number(m.cost) || 0), 0);
    const loanTotal = state.loans.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    const odo = getLatestOdo();

    const billRows = state.bills.slice().reverse().map((b) => `
      <tr>
        <td>${escapeHtml(b.month)}</td>
        <td>${escapeHtml(b.billDate)}</td>
        <td>${Number(b.cycleDist || 0).toLocaleString()} กม.</td>
        <td>${Number(b.acUnits || 0).toFixed(1)} kWh (${Number(b.carAcCost || 0).toFixed(0)} ฿)</td>
        <td>${Number(b.dcUnits || 0).toFixed(1)} kWh (${Number(b.dcCost || 0).toFixed(0)} ฿)</td>
        <td>+${Number(b.savedBaht || 0).toLocaleString()} ฿</td>
      </tr>
    `).join("") || `<tr><td colspan="6">ไม่มีข้อมูลบิลไฟ</td></tr>`;

    const maintRows = state.maints.map((m) => `
      <tr>
        <td>${escapeHtml((m.date || "").slice(0, 10))}</td>
        <td>${escapeHtml(m.category)}</td>
        <td>${Number(m.odo || 0).toLocaleString()} กม.</td>
        <td>${escapeHtml(m.note || "-")}</td>
        <td>${Number(m.cost || 0).toLocaleString()} ฿</td>
      </tr>
    `).join("") || `<tr><td colspan="5">ไม่มีประวัติการดูแลรถ</td></tr>`;

    const loanRows = state.loans.slice().reverse().map((l) => `
      <tr>
        <td>งวดที่ ${l.no}</td>
        <td>${escapeHtml(l.payDate)}</td>
        <td>${Number(l.amount || 0).toLocaleString()} ฿</td>
        <td>${escapeHtml(l.note || "-")}</td>
      </tr>
    `).join("") || `<tr><td colspan="4">ไม่มีประวัติการส่งค่างวด</td></tr>`;

    $("printReport").innerHTML = `
      <div class="pr-header">
        <div>
          <div class="pr-title">${escapeHtml(getActiveCar().name)} — รายงานสรุปประวัติรถ (Vehicle Dossier)</div>
          <div class="pr-sub">ทะเบียน: ${escapeHtml(getActiveCar().plate || "-")} • VIN: ${escapeHtml(getActiveCar().vin || "-")} • เลขเครื่อง: ${escapeHtml(getActiveCar().engineNo || "-")}</div>
        </div>
        <div class="pr-sub">พิมพ์เมื่อ: ${todayISO()} (v${CFG.VERSION})</div>
      </div>

      <div class="pr-kpis">
        <div class="pr-kpi"><span>เลขไมล์ล่าสุด</span><strong>${odo.toLocaleString()} กม.</strong></div>
        <div class="pr-kpi"><span>รวมค่าพลังงาน EV (AC+DC)</span><strong>${Math.round(st.totalEvEnergyCost).toLocaleString()} ฿</strong></div>
        <div class="pr-kpi"><span>รวมค่าดูแลรักษา</span><strong>${maintTotal.toLocaleString()} ฿</strong></div>
        <div class="pr-kpi"><span>ประหยัดน้ำมันสะสม</span><strong>+${st.totalSaved.toLocaleString()} ฿</strong></div>
      </div>

      <div class="pr-sec">
        <h3>1. ประวัติบิลค่าไฟและการใช้พลังงาน (${state.bills.length} รอบบิล)</h3>
        <table class="pr-table">
          <thead><tr><th>รอบเดือน</th><th>วันจดมิเตอร์</th><th>ระยะทาง</th><th>AC บ้าน</th><th>DC ตู้</th><th>ประหยัดได้</th></tr></thead>
          <tbody>${billRows}</tbody>
        </table>
      </div>

      <div class="pr-sec">
        <h3>2. ประวัติเช็กระยะและบำรุงรักษา (${state.maints.length} รายการ)</h3>
        <table class="pr-table">
          <thead><tr><th>วันที่</th><th>หมวดหมู่</th><th>เลขไมล์</th><th>รายละเอียด</th><th>ค่าใช้จ่าย</th></tr></thead>
          <tbody>${maintRows}</tbody>
        </table>
      </div>

      <div class="pr-sec">
        <h3>3. สรุปการชำระค่างวด (${state.loans.length} / ${state.settings.loan.totalMonths || 84} งวด • รวม ${loanTotal.toLocaleString()} ฿)</h3>
        <table class="pr-table">
          <thead><tr><th>งวดที่</th><th>วันที่ชำระ</th><th>ยอดเงิน</th><th>หมายเหตุ</th></tr></thead>
          <tbody>${loanRows}</tbody>
        </table>
      </div>
    `;
    window.print();
  }

  // --- SMART REMINDERS (LOCAL TIME + KM/MONTHS + STALE BILLS) ---
  function renderReminders() {
    const box = $("homeReminders");
    if (state.currentTab !== "home") {
      box.innerHTML = "";
      return;
    }
    const alerts = [];
    const today = todayISO();
    const curMonth = today.slice(0, 7);
    const dayOfMonth = Number(today.slice(8, 10));

    // Stale bill warning
    const staleBills = state.bills.filter((b) => b.stale);
    if (staleBills.length) {
      alerts.push({
        stale: true,
        title: `ข้อมูลชาร์จในรอบบิล ${staleBills[0].month} มีการแก้ไข`,
        msg: "กดเข้าไปคำนวณและบันทึกบิลใหม่อีกครั้งเพื่อให้ยอดตรงกัน",
        btn: "อัปเดตบิล",
        action: () => editBill(staleBills[0].month)
      });
    }

    // Monthly electricity bill reminder
    if (!state.bills.some((b) => b.month === curMonth) && dayOfMonth >= state.settings.billDay) {
      alerts.push({
        title: "ถึงรอบบิลค่าไฟแล้ว!",
        msg: `เลยวันที่ ${state.settings.billDay} แล้ว อย่าลืมกรอกบิลเดือน ${curMonth}`,
        btn: "กรอกเลย",
        tab: "bill"
      });
    }

    // Loan installment reminder
    const hasLoanThisMonth = state.loans.some((l) => (l.payDate || "").slice(0, 7) === curMonth);
    if (!hasLoanThisMonth && dayOfMonth >= Math.max(1, (state.settings.loan.dueDay || 5) - 3)) {
      alerts.push({
        title: "ใกล้ครบกำหนดชำระค่างวด",
        msg: `ครบกำหนดวันที่ ${state.settings.loan.dueDay} (${Number(state.settings.loan.monthlyBaht).toLocaleString()} ฿)`,
        btn: "อัปสลิป",
        tab: "loan"
      });
    }

    // Service reminder (both km AND months)
    const latestOdo = getLatestOdo();
    const nextUndone = (CFG.SERVICE_SCHEDULE || []).find((m) => !isMilestoneDone(m));
    const targetKm = state.settings.nextServiceKm || (nextUndone ? nextUndone.km : 15000);
    const ageMonths = getCarAgeMonths();
    const kmDue = latestOdo > 0 && targetKm > 0 && (targetKm - latestOdo) <= 1000;
    const monthDue = nextUndone && ageMonths >= (nextUndone.months - 0.5);

    if (kmDue || monthDue) {
      alerts.push({
        title: "ใกล้ถึงกำหนดเช็กระยะศูนย์",
        msg: monthDue && !kmDue
          ? `อายุรถ ${ageMonths.toFixed(1)} ด. ใกล้ครบเกณฑ์ ${nextUndone.months} ด. (${nextUndone.km.toLocaleString()} กม.)`
          : `เลขไมล์ ${latestOdo.toLocaleString()} / เป้าหมาย ${targetKm.toLocaleString()} กม.`,
        btn: "ดูเช็กระยะ",
        tab: "maint"
      });
    }

    // Independent Component Timer due alert (for low-mileage time-based wear)
    const dueComps = getComponentStatuses().filter((c) => c.maxPct >= 90);
    if (dueComps.length > 0 && !(kmDue || monthDue)) {
      const topC = dueComps[0];
      alerts.push({
        title: `อะไหล่ใกล้ครบอายุ: ${topC.name}`,
        msg: `ใช้ไป ${topC.kmUsed.toLocaleString()} กม. / ${topC.monthsUsed} เดือน (เกณฑ์ ${topC.intervalKm.toLocaleString()} กม. หรือ ${topC.intervalMonths} ด.)`,
        btn: "ดูอะไหล่",
        tab: "maint"
      });
    }

    // Tax/Insurance expiry
    if (state.settings.taxExpire) {
      const daysLeft = Math.ceil((new Date(state.settings.taxExpire + "T00:00:00") - new Date(today + "T00:00:00")) / 86400000);
      if (daysLeft <= 30) {
        alerts.push({
          title: "ภาษี / ประกันใกล้หมดอายุ",
          msg: `เหลือเวลาอีก ${daysLeft} วัน (${state.settings.taxExpire})`,
          btn: "ตั้งค่า",
          tab: "settings"
        });
      }
    }

    box.innerHTML = alerts.map((a, i) => `
      <div class="reminder-banner ${a.stale ? "stale" : ""}">
        <div><strong>${escapeHtml(a.title)}</strong><span>${escapeHtml(a.msg)}</span></div>
        <button class="btn btn-primary btn-sm" data-rem-idx="${i}">${escapeHtml(a.btn)}</button>
      </div>
    `).join("");

    box.querySelectorAll("[data-rem-idx]").forEach((b) => {
      b.addEventListener("click", () => {
        const item = alerts[Number(b.dataset.remIdx)];
        if (item.action) item.action();
        else if (item.tab) switchTab(item.tab);
      });
    });
  }

  // --- 12V BATTERY HISTORY (FIREBASE SYNCED), FUEL AUTO-SYNC & DIAGNOSTICS ---
  async function save12v() {
    const v = Number($("batt12vInput").value);
    if (!v || v < 8 || v > 16) return toast("กรุณากรอกแรงดันแบต 12V ช่วง 8.0–16.0V", "warn");
    const item = { id: "b12_" + Date.now(), date: todayISO(), voltage: Number(v.toFixed(2)) };
    state.batt12vLogs.unshift(item);
    state.batt12vLogs.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    $("batt12vInput").value = "";
    await upsertRecord("batt12v", state.batt12vLogs, item);
    render12vHistory();
    toast(`บันทึกแรงดันแบต ${item.voltage}V แล้ว`);
  }

  async function delete12v(id) {
    state.batt12vLogs = state.batt12vLogs.filter((x) => x.id !== id);
    await removeRecord("batt12v", state.batt12vLogs, id);
    render12vHistory();
  }

  function render12vHistory() {
    if (!state.batt12vLogs.length) {
      $("batt12vStatus").textContent = "ยังไม่มีประวัติการวัดแรงดันแบต 12V";
      $("batt12vHistoryList").innerHTML = "";
      return;
    }
    const latest = state.batt12vLogs[0];
    $("batt12vStatus").textContent = latest.voltage < 12.2
      ? `⚠️ ล่าสุด ${latest.voltage}V (${latest.date}) ต่ำกว่าเกณฑ์ 12.2V ควรตรวจเช็กแบต 12V`
      : `✅ ล่าสุด ${latest.voltage}V (${latest.date}) สถานะปกติ`;

    $("batt12vHistoryList").innerHTML = state.batt12vLogs.slice(0, 5).map((x) => `
      <div class="list-item" style="padding:5px 0;">
        <span class="list-sub num">${x.date}</span>
        <strong class="num ${x.voltage < 12.2 ? "warn" : "accent"}">${x.voltage.toFixed(2)} V</strong>
        <button type="button" class="act-btn del" data-del-12v="${x.id}">🗑️</button>
      </div>
    `).join("");

    document.querySelectorAll("[data-del-12v]").forEach((b) => b.addEventListener("click", () => delete12v(b.dataset.del12v)));
  }

  function canSyncGlobalFuel() {
    return !state.isDemo && !!state.user && !!state.db;
  }

  function isFuelStaleToday() {
    if (!state.fuelUpdatedAt) return true;
    return state.fuelUpdatedAt.slice(0, 10) < todayISO();
  }

  // Client-side Admin Bridge: fetches Bangchak price via GAS doGet and writes to Firebase with Admin user's auth token!
  async function refreshFuelFromGas(manual = false) {
    if (!CFG.GAS_URL || !navigator.onLine) {
      if (manual) toast("ไม่สามารถดึงราคาน้ำมันได้ขณะออฟไลน์", "warn");
      return;
    }
    const btn = $("btnRefreshFuelNow");
    if (manual && btn) { btn.disabled = true; btn.textContent = "กำลังดึงราคา..."; }
    try {
      const res = await fetch(CFG.GAS_URL);
      const json = await res.json();
      const fuel = json.fuel || json;
      if (fuel && Number(fuel.gasohol95) > 0) {
        state.fuelPrice = Number(fuel.gasohol95);
        state.fuelUpdatedAt = fuel.updatedAt || new Date().toISOString();
        state.fuelSource = fuel.source || "bangchak";
        state.fuelIsLive = true;

        if (canSyncGlobalFuel()) {
          await state.db.ref("global/fuel_price").set({
            gasohol95: state.fuelPrice,
            e20: Number(fuel.e20) || 33.4,
            source: state.fuelSource,
            updatedAt: state.fuelUpdatedAt
          }).catch(() => {});
        }
        updateFuelUI();
        renderAll();
        if (manual) toast(`อัปเดตแก๊สโซฮอล์ 95 เป็น ${state.fuelPrice.toFixed(2)} ฿ แล้ว`);
      }
    } catch (err) {
      if (manual) toast("ดึงราคาน้ำมันไม่สำเร็จ: " + err.message, "err");
    } finally {
      if (manual && btn) { btn.disabled = false; btn.textContent = "⛽ ดึงราคาน้ำมันสด"; }
    }
  }

  async function testGoogleDriveConnection() {
    if (state.isDemo) return toast("โหมด Local ไม่ได้เชื่อม Google Drive กรุณาล็อกอินก่อนทดสอบ", "warn");
    const btn = $("btnTestDriveNow");
    btn.disabled = true;
    btn.textContent = "กำลังทดสอบ...";
    $("diagDriveStatus").textContent = "กำลังเชื่อมต่อ...";
    try {
      const res = await callGasApi({ action: "ping" });
      $("diagDriveStatus").textContent = `🟢 ปกติ (${res.authMethod || "OK"} • ${res.folderName || "Drive"})`;
      toast("เชื่อมต่อ Google Drive ผ่าน GAS สำเร็จ!");
    } catch (err) {
      // Fallback check via doGet in case user hasn't redeployed Code.gs v8 yet
      try {
        const r2 = await fetch(CFG.GAS_URL);
        const j2 = await r2.json();
        if (j2 && j2.status === "success") {
          $("diagDriveStatus").textContent = "🟡 GAS ตอบสนอง (แนะนำอัปเดต Code.gs เป็น v9.0)";
          toast("เชื่อมต่อ GAS ได้ (แต่อย่าลืมอัปเดต Code.gs เป็น v9.0 เพื่อเปิดใช้ Strict Token & Wallpaper Ping/ลบไฟล์)", "warn");
        } else {
          throw err;
        }
      } catch (_) {
        $("diagDriveStatus").textContent = `🔴 ขัดข้อง (${err.message})`;
        toast("เชื่อมต่อ Google Drive ไม่สำเร็จ: " + err.message, "err");
      }
    } finally {
      btn.disabled = false;
      btn.textContent = "☁️ ทดสอบ Google Drive";
    }
  }

  function updateFuelUI() {
    $("homeFuelPrice").textContent = `${state.fuelPrice.toFixed(2)} ฿`;
    if (state.fuelIsLive && state.fuelUpdatedAt) {
      const d = state.fuelUpdatedAt.slice(5, 10).split("-").reverse().join("/");
      $("homeFuelLabel").textContent = `แก๊สโซฮอล์ 95 (อัปเดต ${d})`;
    } else {
      $("homeFuelLabel").textContent = "แก๊สโซฮอล์ 95 (ค่าสำรอง)";
    }
    updateDiagnosticsUI();
  }

  function updateDiagnosticsUI() {
    if (!$("diagFuelStatus")) return;
    $("diagFuelStatus").textContent = state.fuelIsLive
      ? `🟢 ${state.fuelPrice.toFixed(2)} ฿ (${(state.fuelUpdatedAt || "").slice(0, 16).replace("T", " ")})`
      : `🟡 ค่าสำรอง ${state.fuelPrice.toFixed(2)} ฿`;
    updateSyncIndicator();
  }

  function loadFuelPrice() {
    if (!state.db) return;
    let checkedAutoRefresh = false;
    attachListener(state.db.ref("global/fuel_price"), (snap) => {
      const val = snap.val();
      if (val && val.gasohol95) {
        state.fuelPrice = Number(val.gasohol95);
        state.fuelUpdatedAt = val.updatedAt || "";
        state.fuelSource = val.source || "firebase";
        state.fuelIsLive = true;
        updateFuelUI();
        renderAll();
      }
      if (!checkedAutoRefresh) {
        checkedAutoRefresh = true;
        if ((!val || isFuelStaleToday()) && navigator.onLine) {
          refreshFuelFromGas(false);
        }
      }
    });
  }

  // --- BACKUP & SAFE RESTORE (WITH CONFIRM + AUTO PRE-BACKUP) ---
  function backupJson(isAutoPreRestore = false) {
    const payload = {
      version: CFG.VERSION,
      exportedAt: new Date().toISOString(),
      dash: state.dash,
      dashHistory: state.dashHistory,
      batt12v: state.batt12vLogs,
      settings: state.settings,
      charges: state.charges,
      bills: state.bills,
      loans: state.loans,
      maintenance: state.maints
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    a.download = isAutoPreRestore
      ? `my-q05-auto-safety-backup-${todayISO()}.json`
      : `my-q05-v9.3-backup-${todayISO()}.json`;
    a.click();
    if (!isAutoPreRestore) toast("ดาวน์โหลดไฟล์สำรองข้อมูล JSON แล้ว");
  }

  async function restoreJson(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;

    const hasExisting = state.charges.length + state.bills.length + state.loans.length + state.maints.length > 0;
    const choice = await askChoice(
      "ยืนยันการกู้คืนข้อมูล (Restore JSON)",
      hasExisting
        ? "การกู้คืนจะเขียนทับข้อมูลปัจจุบันทั้งหมด คุณต้องการสำรองข้อมูลชุดปัจจุบันเก็บไว้ก่อนเขียนทับหรือไม่?"
        : "ต้องการนำเข้าข้อมูลจากไฟล์ JSON นี้ใช่ไหมครับ?",
      hasExisting
        ? [
            { label: "💾 สำรองชุดเก่าอัตโนมัติ + กู้คืนทันที", value: "backup_and_restore", cls: "btn-primary" },
            { label: "เขียนทับเลยโดยไม่สำรอง", value: "restore_only", cls: "btn-ghost" },
            { label: "ยกเลิก", value: "cancel", cls: "btn-danger" }
          ]
        : [
            { label: "นำเข้าข้อมูล", value: "restore_only", cls: "btn-primary" },
            { label: "ยกเลิก", value: "cancel", cls: "btn-ghost" }
          ]
    );
    if (choice === "cancel" || !choice) return;
    if (choice === "backup_and_restore") backupJson(true);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result);
        if (data.dash) {
          state.dash = { ...state.dash, ...data.dash };
          localStorage.setItem(prefKey("dash_odo"), String(state.dash.odo || 0));
          localStorage.setItem(prefKey("ev_100"), String(state.dash.kwh100 || CFG.EV_KWH_PER_100KM));
          localStorage.setItem(prefKey("dash_at"), state.dash.updatedAt || "");
        }
        if (Array.isArray(data.dashHistory)) state.dashHistory = data.dashHistory;
        if (Array.isArray(data.batt12v)) state.batt12vLogs = data.batt12v;
        if (data.settings) {
          state.settings = { ...state.settings, ...data.settings };
          if (data.settings.loan) state.settings.loan = { ...CFG.DEFAULT_LOAN, ...data.settings.loan };
          if (data.settings.carProfile) state.settings.carProfile = { ...defaultCarProfile(), ...data.settings.carProfile };
          renderCarProfileUI();
          persistSettingsLocal(state.settings);
          applyTheme(state.settings.theme);
          syncSettingsInputs();
          renderQaChecklist();
          saveSettingsToCloud();
        }
        if (Array.isArray(data.charges)) state.charges = data.charges;
        if (Array.isArray(data.bills)) state.bills = data.bills;
        if (Array.isArray(data.loans)) state.loans = data.loans;
        if (Array.isArray(data.maintenance)) state.maints = data.maintenance;

        writeLocalNode("dashHistory", state.dashHistory);
        writeLocalNode("batt12v", state.batt12vLogs);
        writeLocalNode("charges", state.charges);
        writeLocalNode("loans", state.loans);
        writeLocalNode("maintenance", state.maints);
        writeLocalNode("bills", state.bills);

        if (!state.isDemo && state.db && state.user) {
          const uid = state.user.uid;
          await Promise.all([
            state.db.ref(`users/${uid}/dash`).set(state.dash),
            state.db.ref(`users/${uid}/dashHistory`).set(listToKeyedObj(state.dashHistory, "id")),
            state.db.ref(`users/${uid}/batt12v`).set(listToKeyedObj(state.batt12vLogs, "id")),
            state.db.ref(`users/${uid}/charges`).set(listToKeyedObj(state.charges, "id")),
            state.db.ref(`users/${uid}/loans`).set(listToKeyedObj(state.loans, "id")),
            state.db.ref(`users/${uid}/maintenance`).set(listToKeyedObj(state.maints, "id")),
            state.db.ref(`users/${uid}/bills`).set(listToKeyedObj(state.bills, "month"))
          ]);
        }

        syncDashInputs();
        syncLoanDefaults();
        syncBillOdoDefaults(true);
        renderAll();
        syncUserWallpaper();
        toast("กู้คืนข้อมูลทั้งหมดเรียบร้อยแล้ว!");
      } catch (err) {
        toast("ไฟล์ JSON ไม่ถูกต้อง: " + err.message, "err");
      }
    };
    reader.readAsText(file);
  }

  function saveSettingsToCloud() {
    if (state.isDemo || !state.db || !state.user) return;
    const path = `users/${state.user.uid}/settings`;
    if (!navigator.onLine) {
      enqueueOfflineTask({ type: "fb_set", path, value: state.settings });
      return;
    }
    state.db.ref(path).set(state.settings).catch(() => {
      enqueueOfflineTask({ type: "fb_set", path, value: state.settings });
    });
  }

  // --- PER-USER CUSTOM WALLPAPER (GOOGLE DRIVE + FIREBASE + INDEXEDDB 0ms CACHE) ---
  function getWallpaperCacheKey(fileId) {
    const uid = state.user && state.user.uid ? state.user.uid : "demo_local";
    return `wp_${uid}_${fileId || "local"}`;
  }

  function applyWallpaperVisuals(dataUrl) {
    const wp = state.settings.wallpaper || { fileId: "", dim: 65, blur: 6 };
    const dim = Number(wp.dim ?? 65);
    const blur = Number(wp.blur ?? 6);
    document.documentElement.style.setProperty("--user-bg-dim", (dim / 100).toFixed(2));
    document.documentElement.style.setProperty("--user-bg-blur", `${blur}px`);

    if (dataUrl) {
      document.documentElement.style.setProperty("--user-bg-image", `url("${dataUrl}")`);
      document.body.classList.add("has-wallpaper");
      if ($("wpPreviewImg")) $("wpPreviewImg").style.backgroundImage = `url("${dataUrl}")`;
      if ($("wpPreviewLabel")) $("wpPreviewLabel").textContent = state.isDemo ? "ภาพพื้นหลัง (Local)" : "ซิงก์จาก Google Drive แล้ว";
      if ($("wpStatusBadge")) $("wpStatusBadge").textContent = state.isDemo ? "Local" : "Drive Sync";
    } else {
      document.documentElement.style.setProperty("--user-bg-image", "none");
      document.body.classList.remove("has-wallpaper");
      if ($("wpPreviewImg")) $("wpPreviewImg").style.backgroundImage = "none";
      if ($("wpPreviewLabel")) $("wpPreviewLabel").textContent = "ยังไม่ได้ตั้งภาพพื้นหลัง";
      if ($("wpStatusBadge")) $("wpStatusBadge").textContent = "ค่าเริ่มต้น";
    }
  }

  async function syncUserWallpaper() {
    const wp = state.settings.wallpaper || { fileId: "", dim: 65, blur: 6 };
    const dim = Number(wp.dim ?? 65);
    const blur = Number(wp.blur ?? 6);
    document.documentElement.style.setProperty("--user-bg-dim", (dim / 100).toFixed(2));
    document.documentElement.style.setProperty("--user-bg-blur", `${blur}px`);

    if (state.isDemo) {
      const localUrl = await getCachedWallpaper(getWallpaperCacheKey("local"));
      applyWallpaperVisuals(localUrl);
      return;
    }

    if (!wp.fileId) {
      applyWallpaperVisuals("");
      return;
    }

    const wkey = getWallpaperCacheKey(wp.fileId);
    const cachedUrl = await getCachedWallpaper(wkey);
    if (cachedUrl) {
      applyWallpaperVisuals(cachedUrl);
      return;
    }

    if (!navigator.onLine) return;
    try {
      if ($("wpPreviewLabel")) $("wpPreviewLabel").textContent = "กำลังซิงก์ภาพจาก Google Drive...";
      const res = await callGasApi({ action: "getFileBase64", fileId: wp.fileId });
      if (res && res.dataUrl) {
        await deleteCachedWallpaper(`wp_${state.user.uid}_`);
        await saveCachedWallpaper(wkey, res.dataUrl);
        applyWallpaperVisuals(res.dataUrl);
      }
    } catch (_) {
      if ($("wpPreviewLabel")) $("wpPreviewLabel").textContent = "โหลดภาพจาก Drive ไม่สำเร็จ (อัปเดต Code.gs v9.0)";
    }
  }

  async function uploadUserWallpaper() {
    const input = $("wallpaperFile");
    if (!input.files || !input.files.length) {
      return toast("กรุณาเลือกรูปภาพพื้นหลังก่อนกดบันทึกครับ", "warn");
    }
    const file = input.files[0];
    const btn = $("btnUploadWallpaper");
    const origTxt = btn.textContent;
    btn.disabled = true;
    btn.textContent = "กำลังย่อรูป & อัปโหลด...";

    try {
      const prepared = await compressImageOrBase64(file, 1600, 0.82);
      const dim = Number($("setBgDim").value) || 65;
      const blur = Number($("setBgBlur").value) || 6;

      if (state.isDemo) {
        await saveCachedWallpaper(getWallpaperCacheKey("local"), prepared.dataUrl);
        state.settings.wallpaper = { fileId: "local", dim, blur, updatedAt: new Date().toISOString() };
        persistSettingsLocal(state.settings);
        applyWallpaperVisuals(prepared.dataUrl);
        input.value = "";
        toast("ตั้งภาพพื้นหลังโหมด Local เรียบร้อย");
        return;
      }

      const oldFileId = (state.settings.wallpaper && state.settings.wallpaper.fileId && state.settings.wallpaper.fileId !== "local")
        ? state.settings.wallpaper.fileId
        : "";

      const json = await callGasApi({
        action: "upload",
        category: "Backgrounds",
        replaceFileId: oldFileId,
        fileName: `wallpaper_${Date.now()}.jpg`,
        mimeType: prepared.mimeType,
        base64: prepared.base64
      });

      const newFileId = json.fileId || "";
      const uid = state.user.uid;
      await deleteCachedWallpaper(`wp_${uid}_`);
      await saveCachedWallpaper(getWallpaperCacheKey(newFileId), prepared.dataUrl);

      state.settings.wallpaper = {
        fileId: newFileId,
        dim,
        blur,
        updatedAt: new Date().toISOString()
      };
      persistSettingsLocal(state.settings);
      saveSettingsToCloud();
      applyWallpaperVisuals(prepared.dataUrl);
      input.value = "";
      toast("อัปโหลดภาพพื้นหลังเข้า Google Drive และตั้งค่าเรียบร้อย!");
    } catch (err) {
      toast("อัปโหลดภาพพื้นหลังไม่สำเร็จ: " + err.message, "err");
    } finally {
      btn.disabled = false;
      btn.textContent = origTxt;
    }
  }

  async function removeUserWallpaper() {
    const wp = state.settings.wallpaper || {};
    if (!wp.fileId && !document.body.classList.contains("has-wallpaper")) {
      return toast("ยังไม่ได้ตั้งภาพพื้นหลังไว้ครับ", "warn");
    }
    if (!(await askConfirm("ลบภาพพื้นหลังส่วนตัว", "ต้องการลบภาพพื้นหลังและกลับไปใช้พื้นหลังมาตรฐานของธีมใช่ไหมครับ?", "ลบภาพพื้นหลัง", true))) return;

    const uid = state.user && state.user.uid ? state.user.uid : "demo_local";
    if (!state.isDemo && wp.fileId && wp.fileId !== "local" && navigator.onLine) {
      try {
        await callGasApi({ action: "deleteFile", fileId: wp.fileId });
      } catch (_) {}
    }
    await deleteCachedWallpaper(`wp_${uid}_`);
    state.settings.wallpaper = { fileId: "", dim: Number($("setBgDim").value) || 65, blur: Number($("setBgBlur").value) || 6, updatedAt: new Date().toISOString() };
    persistSettingsLocal(state.settings);
    saveSettingsToCloud();
    applyWallpaperVisuals("");
    toast("ลบภาพพื้นหลังส่วนตัวเรียบร้อยแล้ว");
  }

  function loadData() {
    detachFirebaseListeners();

    if (state.isDemo || !state.db) {
      state.charges = readLocalNode("charges");
      state.maints = readLocalNode("maintenance");
      state.bills = readLocalNode("bills");
      state.loans = readLocalNode("loans");
      state.dashHistory = readLocalNode("dashHistory");
      state.batt12vLogs = readLocalNode("batt12v");
      syncLoanDefaults();
      syncBillOdoDefaults(true);
      syncUserWallpaper();
      renderAll();
      return;
    }

    const uid = state.user.uid;
    attachListener(state.db.ref(".info/connected"), (snap) => {
      state.fbConnected = !!snap.val();
      updateSyncIndicator();
      if (state.fbConnected) flushOfflineQueue();
    });

    state.db.ref(`users/${uid}/dash`).once("value", (snap) => {
      if (snap.val()) {
        state.dash = { ...state.dash, ...snap.val() };
        if (!state.dashHistory.length && state.dash.odo > 0) {
          state.dashHistory = [{ id: "dash_init", date: (state.dash.updatedAt || todayISO()).slice(0, 10), odo: state.dash.odo, kwh100: state.dash.kwh100, note: "นำเข้า" }];
        }
        syncDashInputs();
        syncBillOdoDefaults();
        renderAll();
      }
    });

    attachListener(state.db.ref(`users/${uid}/dashHistory`), async (snap) => {
      const items = await parseSnapWithConflictMerge("dashHistory", snap, state.dashHistory, "id");
      if (items.length) {
        state.dashHistory = items.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.odo - a.odo));
        const latest = state.dashHistory[0];
        state.dash = { odo: latest.odo, kwh100: latest.kwh100, updatedAt: latest.date };
        writeLocalNode("dashHistory", state.dashHistory);
      }
      syncDashInputs();
      syncBillOdoDefaults();
      renderAll();
    });

    attachListener(state.db.ref(`users/${uid}/batt12v`), async (snap) => {
      state.batt12vLogs = (await parseSnapWithConflictMerge("batt12v", snap, state.batt12vLogs, "id")).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      writeLocalNode("batt12v", state.batt12vLogs);
      render12vHistory();
    });

    attachListener(state.db.ref(`users/${uid}/settings`), (snap) => {
      if (snap.val()) {
        state.settings = { ...state.settings, ...snap.val() };
        if (snap.val().loan) state.settings.loan = { ...CFG.DEFAULT_LOAN, ...snap.val().loan };
        if (snap.val().carProfile) state.settings.carProfile = { ...defaultCarProfile(), ...snap.val().carProfile };
        renderCarProfileUI();
        if (!state.fuelIsLive && state.settings.fallbackFuel) state.fuelPrice = state.settings.fallbackFuel;
        persistSettingsLocal(state.settings);
        applyTheme(state.settings.theme);
        syncSettingsInputs();
        renderQaChecklist();
        syncLoanDefaults();
        syncUserWallpaper();
        updateFuelUI();
        renderAll();
      } else {
        syncUserWallpaper();
      }
    });

    attachListener(state.db.ref(`users/${uid}/charges`), async (snap) => {
      state.charges = (await parseSnapWithConflictMerge("charges", snap, state.charges, "id")).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      writeLocalNode("charges", state.charges);
      renderAll();
    });

    attachListener(state.db.ref(`users/${uid}/bills`), async (snap) => {
      state.bills = (await parseSnapWithConflictMerge("bills", snap, state.bills, "month")).sort((a, b) => (a.month || "").localeCompare(b.month || ""));
      writeLocalNode("bills", state.bills);
      syncBillOdoDefaults();
      renderAll();
    });

    attachListener(state.db.ref(`users/${uid}/loans`), async (snap) => {
      state.loans = (await parseSnapWithConflictMerge("loans", snap, state.loans, "id")).sort((a, b) => a.no - b.no);
      writeLocalNode("loans", state.loans);
      syncLoanDefaults();
      renderAll();
    });

    attachListener(state.db.ref(`users/${uid}/maintenance`), async (snap) => {
      state.maints = (await parseSnapWithConflictMerge("maintenance", snap, state.maints, "id")).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      writeLocalNode("maintenance", state.maints);
      renderAll();
    });
  }


  // --- v9.2: 5-Session Efficiency Card ---
  function renderFiveSessionCard() {
    if (!$("eff5CostKm")) return;
    const recent = state.charges.slice(0, 5);
    const kwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const kmPerKwh = kwh100 > 0 ? (100 / kwh100) : 0;
    const fullCap = getActiveCar().batteryKwh || 51.9;
    const fullRange = Math.round(fullCap * kmPerKwh);

    $("eff5FullRange").textContent = `${fullRange.toLocaleString()} กม.`;
    $("eff5AvgDistSub").textContent = `แบต ${fullCap} kWh`;
    $("eff5KmKwh").textContent = `${kmPerKwh.toFixed(2)} กม./kWh`;
    $("eff5Kwh100Sub").textContent = `${kwh100.toFixed(1)} kWh/100 กม.`;

    if (!recent.length) {
      $("eff5Badge").textContent = "รอข้อมูล";
      $("eff5CostKm").textContent = "-";
      $("eff5RateSub").textContent = "เฉลี่ย - ฿/kWh";
      $("eff5AvgCost").textContent = "-";
      $("eff5SplitSub").textContent = "DC 0% • AC 0%";
      return;
    }

    const homeRef = getLatestHomeRate("normal");
    let sumKwh = 0, sumCost = 0, dcCount = 0;
    recent.forEach((c) => {
      const k = Number(c.meterKwh) || 0;
      sumKwh += k;
      if (c.isHome) {
        sumCost += k * homeRef;
      } else {
        dcCount += 1;
        sumCost += Number(c.cost) || 0;
      }
    });

    const avgRate = sumKwh > 0 ? (sumCost / sumKwh) : 0;
    const estKm = sumKwh * kmPerKwh;
    const costPerKm = estKm > 0 ? (sumCost / estKm) : 0;
    const avgCostPerSession = sumCost / recent.length;
    const dcPct = Math.round((dcCount / recent.length) * 100);
    const acPct = 100 - dcPct;

    $("eff5Badge").textContent = `${recent.length} รอบล่าสุด`;
    $("eff5CostKm").textContent = `${costPerKm.toFixed(2)} ฿/กม.`;
    $("eff5RateSub").textContent = `เฉลี่ย ${avgRate.toFixed(2)} ฿/kWh`;
    $("eff5AvgCost").textContent = `${Math.round(avgCostPerSession).toLocaleString()} ฿`;
    $("eff5SplitSub").textContent = `DC ${dcPct}% • AC ${acPct}%`;
  }

  // --- v9.2: Vendor Comparison Matrix & Per-Brand Diff% / Loss% Analysis ---
  function renderVendorAnalytics() {
    const matBody = $("vendorMatrixBody");
    const lossBody = $("vendorLossBody");
    if (!matBody || !lossBody) return;

    const homeRef = getLatestHomeRate("normal");
    const excludeBad = $("chkExcludeBadDiff") ? $("chkExcludeBadDiff").checked : true;

    // 1. Vendor Matrix (all charges grouped by provider name)
    const vMap = new Map();
    state.charges.forEach((c) => {
      const name = String(c.provider || (c.isHome ? "บ้าน AC" : "DC Charger")).trim();
      const k = Number(c.meterKwh) || 0;
      const cost = c.isHome ? (k * homeRef) : (Number(c.cost) || 0);
      if (!vMap.has(name)) vMap.set(name, { name, count: 0, kwh: 0, cost: 0, isHome: !!c.isHome });
      const row = vMap.get(name);
      row.count += 1;
      row.kwh += k;
      row.cost += cost;
    });

    const vList = Array.from(vMap.values()).sort((a, b) => b.count - a.count || b.kwh - a.kwh);
    $("vendorCountBadge").textContent = `${vList.length} ค่าย`;
    matBody.innerHTML = vList.length
      ? vList.map((r) => {
          const avg = r.kwh > 0 ? (r.cost / r.kwh) : 0;
          return `
            <tr>
              <td><strong>${escapeHtml(r.name)}</strong>${r.isHome ? '<span class="tag tag-ac">AC</span>' : '<span class="tag tag-dc">DC</span>'}</td>
              <td class="num">${r.count}</td>
              <td class="num">${r.kwh.toFixed(1)}</td>
              <td class="num privacy">${Math.round(r.cost).toLocaleString()} ฿</td>
              <td class="num v-rate">${avg.toFixed(2)}</td>
            </tr>
          `;
        }).join("")
      : `<tr><td colspan="5" class="empty">ยังไม่มีข้อมูลการชาร์จ</td></tr>`;

    // 2. Per-Brand Diff% / Loss% Analysis
    const lMap = new Map();
    state.charges.forEach((c) => {
      const meter = Number(c.meterKwh) || 0;
      const net = Number(c.netKwh) || 0;
      if (meter <= 0 || net <= 0) return;
      const verified = c.socVerified !== false && (Number(c.socEnd) - Number(c.socStart)) > 0;
      if (!verified) return;

      const diffPct = ((net - meter) / meter) * 100;
      if (excludeBad && diffPct >= 0) return; // ตัดรอบที่ไฟเข้าแบต >= หน่วยที่จ่ายจริง (เลขเพี้ยน)

      const name = String(c.provider || (c.isHome ? "บ้าน AC" : "DC Charger")).trim();
      if (!lMap.has(name)) lMap.set(name, { name, count: 0, meter: 0, net: 0 });
      const row = lMap.get(name);
      row.count += 1;
      row.meter += meter;
      row.net += net;
    });

    const lList = Array.from(lMap.values()).sort((a, b) => ((a.meter - a.net) / a.meter) - ((b.meter - b.net) / b.meter));
    $("lossBrandBadge").textContent = lList.length ? `${lList.length} แบรนด์` : "รอข้อมูล";
    lossBody.innerHTML = lList.length
      ? lList.map((r) => {
          const diffPct = r.meter > 0 ? (((r.net - r.meter) / r.meter) * 100) : 0;
          const lossPct = r.meter > 0 ? (((r.meter - r.net) / r.meter) * 100) : 0;
          const cls = lossPct <= 10 ? "ok" : (lossPct >= 18 ? "bad" : "");
          return `
            <tr>
              <td><strong>${escapeHtml(r.name)}</strong></td>
              <td class="num">${r.count}</td>
              <td class="num">${r.meter.toFixed(1)}</td>
              <td class="num">${r.net.toFixed(1)}</td>
              <td class="num">${diffPct.toFixed(1)}%</td>
              <td class="num v-loss ${cls}">${lossPct.toFixed(1)}%</td>
            </tr>
          `;
        }).join("")
      : `<tr><td colspan="6" class="empty">รอข้อมูลการชาร์จที่ยืนยัน % แบต${excludeBad ? " (Diff % < 0%)" : ""}</td></tr>`;
  }


  // --- v9.3: In-App Update Banner ---
  function showUpdateBanner(worker) {
    state.waitingWorker = worker;
    if ($("swUpdateBanner")) $("swUpdateBanner").classList.remove("hidden");
  }

  // --- v9.3: Interactive SVG Trend Chart (฿/kWh | ฿/กม. | Loss%) ---
  function renderInteractiveTrendChart() {
    const wrap = $("interactiveTrendChart");
    const tip = $("interactiveChartTip");
    if (!wrap) return;

    const mode = state.trendChartMode || "rate";
    const homeRef = getLatestHomeRate("normal");
    const kwh100 = Number(state.dash.kwh100) || CFG.EV_KWH_PER_100KM;
    const kmPerKwh = kwh100 > 0 ? (100 / kwh100) : 7.4;

    const raw = state.charges.slice(0, 8).reverse();
    const pts = [];
    raw.forEach((c, idx) => {
      const meter = Number(c.meterKwh) || 0;
      const net = Number(c.netKwh) || 0;
      if (meter <= 0) return;
      const cost = c.isHome ? (meter * homeRef) : (Number(c.cost) || 0);
      const rate = cost / meter;
      const costKm = kmPerKwh > 0 ? (rate / kmPerKwh) : 0;
      const verified = c.socVerified !== false && net > 0 && (Number(c.socEnd) - Number(c.socStart)) > 0;
      const loss = verified ? (((meter - net) / meter) * 100) : null;

      let val = rate;
      let unit = "฿/kWh";
      if (mode === "costkm") { val = costKm; unit = "฿/กม."; }
      else if (mode === "loss") {
        if (loss === null || loss < 0) return;
        val = loss;
        unit = "%";
      }
      pts.push({
        label: (c.dateStr || (c.date || "").slice(0, 10)).slice(5) || `#${idx + 1}`,
        provider: c.provider || (c.isHome ? "AC บ้าน" : "DC"),
        val: Number(val.toFixed(2)),
        unit
      });
    });

    if (pts.length < 2) {
      wrap.innerHTML = `<div class="empty">ต้องมีข้อมูลอย่างน้อย 2 รอบเพื่อวาดกราฟแนวโน้ม</div>`;
      if (tip) tip.textContent = mode === "loss" ? "บันทึกรอบชาร์จที่ยืนยัน % แบตเพิ่มเพื่อดูกราฟ Loss%" : "บันทึกรอบชาร์จเพิ่มเพื่อดูกราฟแนวโน้ม";
      return;
    }

    const W = 320, H = 128, padL = 28, padR = 16, padT = 18, padB = 26;
    const vals = pts.map((p) => p.val);
    let minV = Math.min(...vals);
    let maxV = Math.max(...vals);
    if (maxV - minV < 0.2) { minV = Math.max(0, minV - 0.5); maxV = maxV + 0.5; }
    else { const pad = (maxV - minV) * 0.18; minV = Math.max(0, minV - pad); maxV = maxV + pad; }

    const xAt = (i) => padL + (pts.length === 1 ? (W - padL - padR) / 2 : (i / (pts.length - 1)) * (W - padL - padR));
    const yAt = (v) => padT + (1 - ((v - minV) / (maxV - minV))) * (H - padT - padB);

    const lineD = pts.map((p, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(p.val).toFixed(1)}`).join(" ");
    const areaD = `${lineD} L${xAt(pts.length - 1).toFixed(1)},${(H - padB).toFixed(1)} L${xAt(0).toFixed(1)},${(H - padB).toFixed(1)} Z`;

    const color = mode === "costkm" ? "var(--accent)" : (mode === "loss" ? "var(--warn)" : "var(--accent-2)");
    const circles = pts.map((p, i) => `
      <g class="svg-pt" data-pt-idx="${i}" style="cursor:pointer;">
        <circle cx="${xAt(i).toFixed(1)}" cy="${yAt(p.val).toFixed(1)}" r="10" fill="transparent" />
        <circle cx="${xAt(i).toFixed(1)}" cy="${yAt(p.val).toFixed(1)}" r="4" fill="${color}" stroke="var(--bg)" stroke-width="1.5" />
        <text x="${xAt(i).toFixed(1)}" y="${(H - 8).toFixed(1)}" text-anchor="middle" fill="var(--muted)" font-size="9">${escapeHtml(p.label)}</text>
      </g>
    `).join("");

    wrap.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟแนวโน้ม">
        <defs>
          <linearGradient id="q05ChartGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="${color}" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${W - padR}" y2="${padT}" stroke="var(--border)" stroke-dasharray="3,3"/>
        <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--border)"/>
        <text x="${padL - 4}" y="${padT + 3}" text-anchor="end" fill="var(--muted)" font-size="9">${maxV.toFixed(1)}</text>
        <text x="${padL - 4}" y="${H - padB + 3}" text-anchor="end" fill="var(--muted)" font-size="9">${minV.toFixed(1)}</text>
        <path d="${areaD}" fill="url(#q05ChartGrad)" />
        <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
        ${circles}
      </svg>
    `;

    const lastPt = pts[pts.length - 1];
    if (tip) tip.textContent = `ล่าสุด (${lastPt.label} • ${lastPt.provider}): ${lastPt.val} ${lastPt.unit}`;

    wrap.querySelectorAll(".svg-pt").forEach((g) => {
      g.addEventListener("click", () => {
        const pt = pts[Number(g.dataset.ptIdx)];
        if (pt && tip) tip.textContent = `${pt.label} • ${pt.provider}: ${pt.val} ${pt.unit}`;
      });
    });
  }

  // --- v9.3: Meter Variance Card (Real Home Load vs Billed Units) ---
  function renderMeterVarianceCard() {
    const inpHome = $("mvRealHomeKwh");
    const inpRate = $("mvBillRateRef");
    if (!inpHome || !inpRate) return;

    if (!inpHome.value) {
      const saved = localStorage.getItem(prefKey("mv_real_home"));
      if (saved) inpHome.value = saved;
    }

    const billUnits = Number($("billUnits").value) || 0;
    const billBaht = Number($("billBaht").value) || 0;
    const billDateStr = $("billDate").value;
    const acUnits = getChargesForBillCycle(billDateStr)
      .filter((c) => c.isHome)
      .reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);

    const calcRate = (billBaht > 0 && billUnits > 0) ? (billBaht / billUnits) : getLatestHomeRate("normal");
    if (!inpRate.value || document.activeElement !== inpRate) {
      if (!inpRate.value) inpRate.value = calcRate.toFixed(2);
    }

    const realHome = Number(inpHome.value) || 0;
    const refRate = Number(inpRate.value) || calcRate;

    if (realHome <= 0 || billUnits <= 0) {
      $("mvExpectedUnits").textContent = "-";
      $("mvSlowPct").textContent = "-";
      $("mvSavedBaht").textContent = "-";
      $("mvStatusBadge").textContent = "รอกรอกค่า";
      return;
    }

    const expectedTotal = realHome + acUnits;
    const missingUnits = expectedTotal - billUnits;
    const slowPct = expectedTotal > 0 ? ((missingUnits / expectedTotal) * 100) : 0;
    const savedBaht = Math.round(missingUnits * refRate);

    $("mvExpectedUnits").textContent = `${Math.round(expectedTotal)} หน่วย`;
    $("mvSlowPct").textContent = `${slowPct >= 0 ? "-" : "+"}${Math.abs(slowPct).toFixed(1)}%`;
    $("mvSavedBaht").textContent = `${savedBaht >= 0 ? "+" : ""}${savedBaht.toLocaleString()} ฿`;
    $("mvStatusBadge").textContent = missingUnits > 0 ? "หมุนช้ากว่าจริง" : "ปกติ/สูงกว่าฐาน";
  }

  function renderAll() {
    updateFuelUI();
    renderDashHistory();
    renderAcDcSummary();
    renderFiveSessionCard();
    renderInteractiveTrendChart();
    renderVendorAnalytics();
    renderMeterVarianceCard();
    calcReverseBill();
    renderLifetimeStats();
    renderSavingsTrend();
    renderChargeHistory();
    renderLoans();
    renderServiceSchedule();
    renderMaintHistory();
    render12vHistory();
    renderReminders();
  }

  function exportCSV() {
    const header = ["Date", "EffectiveCycleDate", "Mode", "TOU", "Provider", "Start%", "End%", "SocVerified", "NetKwh", "MeterKwh", "CostBaht", "EffectiveRate", "IsActual", "Note"];
    const rows = state.charges.map((c) => [
      c.dateStr || (c.date || "").slice(0, 10),
      getEffectiveChargeDateStr(c),
      c.isHome ? "AC" : "DC",
      c.touPeriod || "normal",
      `"${String(c.provider || "").replace(/"/g, '""')}"`,
      c.socStart ?? "",
      c.socEnd ?? "",
      c.socVerified !== false ? "YES" : "NO",
      c.netKwh ?? "",
      c.meterKwh ?? "",
      c.cost ?? 0,
      !c.isHome && c.meterKwh > 0 ? (Number(c.cost || 0) / Number(c.meterKwh)).toFixed(2) : "",
      c.isActual ? "YES" : "NO",
      `"${String(c.note || "").replace(/"/g, '""')}"`
    ]);
    const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" }));
    a.download = `q05_charges_v9.3_${todayISO()}.csv`;
    a.click();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
