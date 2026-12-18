(() => {
  const CFG = window.APP_CONFIG;
  const $ = (id) => document.getElementById(id);

  const state = {
    isDemo: true,
    user: null,
    db: null,
    charges: [],
    maints: [],
    lastCost: 0
  };

  function init() {
    populateSelects();
    populateCarInfo();
    bindEvents();
    initFirebase();

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }

  function populateSelects() {
    $("providerSelect").innerHTML = CFG.PROVIDERS.map(
      (p) => `<option value="${p.id}">${p.name}</option>`
    ).join("");

    $("maintCategory").innerHTML = CFG.MAINT_CATEGORIES.map(
      (c) => `<option value="${c.id}">${c.label}</option>`
    ).join("");

    applyProvider(CFG.PROVIDERS[0]);
  }

  function populateCarInfo() {
    const c = CFG.CAR;
    $("carTitle").textContent = c.name;
    $("carSub").textContent = `${c.batteryKwh} kWh • OBC ${c.obcKw}kW • ${c.plate}`;
    $("infoModel").textContent = c.name;
    $("infoBattery").textContent = `${c.batteryKwh} kWh`;
    $("infoPlate").textContent = c.plate;
    $("infoVin").textContent = c.vin;
    $("eqPreset").textContent = c.eqPreset;
  }

  function bindEvents() {
    $("btnGoogleLogin").addEventListener("click", loginGoogle);
    $("btnDemoLogin").addEventListener("click", enterDemoMode);
    $("btnLogout").addEventListener("click", logout);
    $("btnPrivacy").addEventListener("click", () => {
      document.querySelectorAll(".privacy").forEach((el) => el.classList.toggle("blur"));
    });

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab, btn));
    });

    $("providerSelect").addEventListener("change", (e) => {
      const p = CFG.PROVIDERS.find((x) => x.id === e.target.value);
      if (p) applyProvider(p);
    });

    ["socStart", "socEnd", "unitRate", "effPct", "chargeKw", "discountBaht"].forEach((id) => {
      $(id).addEventListener("input", calcCharge);
    });

    $("btnCopyBudget").addEventListener("click", () => {
      navigator.clipboard.writeText(String(state.lastCost));
    });
    $("btnSaveCharge").addEventListener("click", saveCharge);

    ["billBaht", "billUnits"].forEach((id) => {
      $(id).addEventListener("input", calcReverseBill);
    });

    $("btnRefreshFuel").addEventListener("click", refreshFuelPrice);
    $("btnExportCsv").addEventListener("click", exportCSV);
    $("btnSaveMaint").addEventListener("click", saveMaintenance);
    $("btnCopyVin").addEventListener("click", () => {
      navigator.clipboard.writeText(CFG.CAR.vin);
    });
  }

  function initFirebase() {
    if (!window.firebase || !CFG.FIREBASE.apiKey) return;
    firebase.initializeApp(CFG.FIREBASE);
    state.db = firebase.database();
    firebase.auth().onAuthStateChanged((user) => {
      if (user) {
        state.user = user;
        state.isDemo = false;
        showApp(user.email.split("@")[0]);
        loadData();
      }
    });
  }

  function loginGoogle() {
    if (!window.firebase || !firebase.apps.length) {
      alert("ไม่พบการตั้งค่า Firebase");
      return;
    }
    const provider = new firebase.auth.GoogleAuthProvider();
    firebase.auth().signInWithPopup(provider).catch((err) => alert(err.message));
  }

  function enterDemoMode() {
    state.isDemo = true;
    state.user = { uid: "demo_local" };
    showApp("Local");
    loadData();
  }

  function showApp(badgeText) {
    $("loginScreen").classList.add("hidden");
    $("mainApp").classList.remove("hidden");
    $("modeBadge").textContent = badgeText;
    calcCharge();
  }

  function logout() {
    if (!state.isDemo && window.firebase && firebase.apps.length) {
      firebase.auth().signOut();
    }
    location.reload();
  }

  function switchTab(id, activeBtn) {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    $(`tab-${id}`).classList.add("active");
    activeBtn.classList.add("active");
  }

  function applyProvider(p) {
    $("unitRate").value = p.rate;
    $("effPct").value = Math.round(p.eff * 100);
    $("chargeKw").value = p.kw;
    calcCharge();
  }

  function calcCharge() {
    const start = Number($("socStart").value) || 0;
    const end = Number($("socEnd").value) || 0;
    const rate = Number($("unitRate").value) || 0;
    const eff = (Number($("effPct").value) || 85) / 100;
    const kw = Number($("chargeKw").value) || 2.8;
    const discount = Number($("discountBaht").value) || 0;

    const netKwh = CFG.CAR.batteryKwh * (Math.max(0, end - start) / 100);
    const meterKwh = netKwh / eff;
    const cost = Math.max(0, meterKwh * rate - discount);
    const mins = Math.round((meterKwh / kw) * 60);

    state.lastCost = Math.ceil(cost);
    $("resCost").textContent = `${state.lastCost.toLocaleString()} ฿`;
    $("resMeta").textContent = `${meterKwh.toFixed(2)} kWh • ${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;
  }

  function saveCharge() {
    const p = CFG.PROVIDERS.find((x) => x.id === $("providerSelect").value);
    const start = Number($("socStart").value) || 0;
    const end = Number($("socEnd").value) || 0;
    const eff = (Number($("effPct").value) || 85) / 100;
    const meterKwh = (CFG.CAR.batteryKwh * (Math.max(0, end - start) / 100)) / eff;

    const item = {
      date: new Date().toISOString(),
      provider: p ? p.name : "-",
      isHome: Boolean(p && p.isHome),
      socStart: start,
      socEnd: end,
      meterKwh: Number(meterKwh.toFixed(2)),
      cost: state.lastCost
    };

    state.charges.unshift(item);
    persist("charges", item);
    renderLists();
    calcReverseBill();
  }

  function calcReverseBill() {
    const acUnits = state.charges
      .filter((c) => c.isHome)
      .reduce((sum, c) => sum + (Number(c.meterKwh) || 0), 0);
    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;

    $("sumAcUnits").textContent = `${acUnits.toFixed(2)} kWh`;
    if (billBaht > 0 && billUnits > 0) {
      const avg = billBaht / billUnits;
      const diff = billBaht - CFG.HOME_BASE_BILL;
      $("avgBillRate").textContent = `${avg.toFixed(2)} ฿/kWh`;
      $("revCarCost").textContent = `${(acUnits * avg).toFixed(2)} ฿`;
      $("netHomeUnits").textContent = `${Math.max(0, billUnits - acUnits).toFixed(2)} kWh`;
      $("diffFromBase").textContent = `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} ฿`;
    }
  }

  async function saveMaintenance() {
    const catId = $("maintCategory").value;
    const cost = Number($("maintCost").value) || 0;
    const odo = Number($("maintOdo").value) || 0;
    const note = $("maintNote").value.trim();
    const fileInput = $("maintFile");
    let fileUrl = "";

    if (fileInput.files.length > 0 && !state.isDemo && CFG.GAS_URL) {
      const file = fileInput.files[0];
      const base64 = await toBase64(file);
      try {
        const res = await fetch(CFG.GAS_URL, {
          method: "POST",
          body: JSON.stringify({
            action: "upload",
            secret: CFG.GAS_SECRET,
            userId: state.user.uid,
            category: catId,
            fileName: `${Date.now()}_${file.name}`,
            mimeType: file.type,
            base64: base64.split(",")[1]
          })
        });
        const json = await res.json();
        if (json.status === "success") fileUrl = json.viewUrl;
      } catch (e) {
        alert(`อัปโหลดไม่สำเร็จ: ${e.message}`);
      }
    }

    const cat = CFG.MAINT_CATEGORIES.find((c) => c.id === catId);
    const item = {
      date: new Date().toISOString(),
      category: cat ? cat.label : catId,
      cost,
      odo,
      note,
      fileUrl
    };

    state.maints.unshift(item);
    persist("maintenance", item);
    $("maintCost").value = "";
    $("maintOdo").value = "";
    $("maintNote").value = "";
    fileInput.value = "";
    renderLists();
  }

  function persist(node, item) {
    if (state.isDemo || !state.db) {
      const data = node === "charges" ? state.charges : state.maints;
      localStorage.setItem(`q05_${node}`, JSON.stringify(data));
      return;
    }
    state.db.ref(`users/${state.user.uid}/${node}`).push(item);
  }

  function loadData() {
    if (state.isDemo || !state.db) {
      state.charges = JSON.parse(localStorage.getItem("q05_charges") || "[]");
      state.maints = JSON.parse(localStorage.getItem("q05_maintenance") || "[]");
      renderLists();
      calcReverseBill();
      return;
    }
    state.db.ref(`users/${state.user.uid}/charges`).on("value", (snap) => {
      state.charges = snap.val() ? Object.values(snap.val()).reverse() : [];
      renderLists();
      calcReverseBill();
    });
    state.db.ref(`users/${state.user.uid}/maintenance`).on("value", (snap) => {
      state.maints = snap.val() ? Object.values(snap.val()).reverse() : [];
      renderLists();
    });
  }

  function renderLists() {
    $("chargeHistoryList").innerHTML = state.charges.length
      ? state.charges.slice(0, 10).map((c) => `
          <div class="list-item">
            <div>
              <strong>${c.provider}</strong>
              <div class="list-meta">${c.socStart}% → ${c.socEnd}% • ${c.meterKwh} kWh</div>
            </div>
            <strong class="privacy">${c.cost} ฿</strong>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีข้อมูล</div>`;

    $("maintHistoryList").innerHTML = state.maints.length
      ? state.maints.slice(0, 10).map((m) => `
          <div class="list-item">
            <div>
              <strong>${m.category}</strong>
              <div class="list-meta">${m.odo.toLocaleString()} กม.${m.note ? ` • ${m.note}` : ""}</div>
            </div>
            <div style="text-align:right;">
              <strong class="privacy">${m.cost.toLocaleString()} ฿</strong>
              ${m.fileUrl ? `<div><a class="list-link" href="${m.fileUrl}" target="_blank" rel="noopener">ดูไฟล์</a></div>` : ""}
            </div>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีข้อมูล</div>`;
  }

  async function refreshFuelPrice() {
    try {
      const res = await fetch(CFG.GAS_URL);
      const json = await res.json();
      if (json.status === "success" && json.fuel) {
        $("fuelPriceDisplay").textContent = `${json.fuel.gasohol95} ฿/ลิตร`;
      }
    } catch {
      $("fuelPriceDisplay").textContent = "โหลดไม่สำเร็จ";
    }
  }

  function exportCSV() {
    const header = ["Date", "Provider", "Start%", "End%", "MeterKwh", "CostBaht"];
    const rows = state.charges.map((c) => [
      c.date, c.provider, c.socStart, c.socEnd, c.meterKwh, c.cost
    ]);
    const csv = [header, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "q05_charges.csv";
    a.click();
  }

  function toBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
