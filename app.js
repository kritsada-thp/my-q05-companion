(() => {
  const CFG = window.APP_CONFIG;
  const $ = (id) => document.getElementById(id);

  const state = {
    isDemo: true,
    user: null,
    db: null,
    charges: [],
    maints: [],
    volts: [],
    lastCost: 0,
    fuelPrice: 35.5
  };

  function init() {
    populateSelects();
    populateCarInfo();
    bindEvents();
    initFirebase();
    calcTrip();
    calcFuelSave();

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
    $("baseBillInput").value = CFG.HOME_BASE_BILL;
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

    ["billBaht", "billUnits", "baseBillInput"].forEach((id) => {
      $(id).addEventListener("input", calcReverseBill);
    });
    ["tripKmSave", "oldKmPerL"].forEach((id) => {
      $(id).addEventListener("input", calcFuelSave);
    });
    $("btnRefreshFuel").addEventListener("click", refreshFuelPrice);
    $("btnExportCsv").addEventListener("click", exportCSV);

    ["tripDist", "tripSoc", "tripSpeed"].forEach((id) => {
      $(id).addEventListener("input", calcTrip);
    });

    $("btnSaveMaint").addEventListener("click", saveMaintenance);
    $("btnSaveVolt").addEventListener("click", saveVolt);
    $("btnCopyVin").addEventListener("click", () => {
      navigator.clipboard.writeText(CFG.CAR.vin);
    });
  }

  function initFirebase() {
    if (!window.firebase || !CFG.FIREBASE.apiKey) return;
    firebase.initializeApp(CFG.FIREBASE);
    state.db = firebase.database();

    // Handle redirect result (avoids COOP popup warning)
    firebase.auth().getRedirectResult().catch((err) => {
      if (err && err.code) alert(err.message);
    });

    firebase.auth().onAuthStateChanged((user) => {
      if (user) {
        state.user = user;
        state.isDemo = false;
        showApp(user.email.split("@")[0].toUpperCase());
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
    // ใช้ signInWithRedirect แทน popup เพื่อแก้ปัญหา Cross-Origin-Opener-Policy
    firebase.auth().signInWithRedirect(provider);
  }

  function enterDemoMode() {
    state.isDemo = true;
    state.user = { uid: "demo_local" };
    showApp("LOCAL");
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
    const start = Math.min(100, Math.max(0, Number($("socStart").value) || 0));
    const end = Math.min(100, Math.max(0, Number($("socEnd").value) || 0));
    const rate = Number($("unitRate").value) || 0;
    const eff = (Number($("effPct").value) || 85) / 100;
    const kw = Number($("chargeKw").value) || 2.8;
    const discount = Number($("discountBaht").value) || 0;

    $("gaugeStart").textContent = `${start}%`;
    $("gaugeEnd").textContent = `${end}%`;
    $("gaugeBar").style.marginLeft = `${start}%`;
    $("gaugeBar").style.width = `${Math.max(0, end - start)}%`;

    const netKwh = CFG.CAR.batteryKwh * (Math.max(0, end - start) / 100);
    const meterKwh = netKwh / eff;
    const cost = Math.max(0, meterKwh * rate - discount);
    const mins = Math.round((meterKwh / kw) * 60);

    state.lastCost = Math.ceil(cost);
    $("resCost").textContent = `${state.lastCost.toLocaleString()} ฿`;
    $("resMeta").innerHTML = `${meterKwh.toFixed(2)} kWh<br/>${Math.floor(mins / 60)} ชม. ${mins % 60} นาที`;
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
    refreshSummary();
  }

  function calcReverseBill() {
    const acUnits = state.charges.filter((c) => c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const dcUnits = state.charges.filter((c) => !c.isHome).reduce((s, c) => s + (Number(c.meterKwh) || 0), 0);
    const billBaht = Number($("billBaht").value) || 0;
    const billUnits = Number($("billUnits").value) || 0;
    const baseBill = Number($("baseBillInput").value) || CFG.HOME_BASE_BILL;

    $("sumAcUnits").textContent = `${acUnits.toFixed(2)} kWh`;
    $("sumDcUnits").textContent = `${dcUnits.toFixed(2)} kWh`;

    if (billBaht > 0 && billUnits > 0) {
      const avg = billBaht / billUnits;
      const carCost = acUnits * avg;
      const netHome = Math.max(0, billUnits - acUnits);
      const diff = billBaht - baseBill;
      const carPct = Math.min(100, Math.round((acUnits / billUnits) * 100));

      $("splitHome").style.width = `${100 - carPct}%`;
      $("splitCar").style.width = `${carPct}%`;
      $("avgBillRate").textContent = `${avg.toFixed(2)} ฿/kWh`;
      $("revCarCost").textContent = `${carCost.toFixed(2)} ฿`;
      $("netHomeUnits").textContent = `${netHome.toFixed(2)} kWh`;
      $("diffFromBase").textContent = `${diff >= 0 ? "+" : ""}${diff.toFixed(2)} ฿`;
    }
  }

  function calcFuelSave() {
    const km = Number($("tripKmSave").value) || 0;
    const kmPerL = Number($("oldKmPerL").value) || 12;
    const gasCost = (km / kmPerL) * state.fuelPrice;
    const evCost = (km / 6.3) * 4.22; // ~6.3 กม./kWh
    const saved = Math.max(0, Math.round(gasCost - evCost));
    $("fuelSavedBaht").textContent = `${saved.toLocaleString()} ฿`;
  }

  function calcTrip() {
    const dist = Number($("tripDist").value) || 0;
    const soc = Number($("tripSoc").value) || 0;
    const speed = Number($("tripSpeed").value) || 100;
    $("tripSpeedVal").textContent = speed;

    const factor = speed <= 90 ? 1.08 : speed === 100 ? 1.0 : speed === 110 ? 0.90 : speed === 120 ? 0.80 : 0.72;
    const maxRange = CFG.CAR.rangeRealKm * factor;
    const availRange = maxRange * (soc / 100);
    const remainKm = availRange - dist;
    const remainSoc = Math.round((remainKm / maxRange) * 100);

    $("tripRangeReal").textContent = `${Math.round(availRange)} กม.`;
    $("tripRemainSoc").textContent = `${remainSoc}%`;

    const el = $("tripStatus");
    el.className = "trip-status";
    if (remainSoc >= 20) {
      el.classList.add("trip-ok");
      el.textContent = "🟢 ไป-กลับสบาย";
    } else if (remainSoc >= 5) {
      el.classList.add("trip-warn");
      el.textContent = "🟡 แนะนำชาร์จเผื่อขากลับ";
    } else {
      el.classList.add("trip-bad");
      el.textContent = "🔴 ต้องแวะชาร์จระหว่างทาง";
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
          headers: { "Content-Type": "text/plain;charset=utf-8" },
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
    refreshSummary();
  }

  function saveVolt() {
    const v = Number($("voltInput").value);
    if (!v) return;
    const item = { date: new Date().toISOString(), volt: v };
    state.volts.unshift(item);
    persist("volts", item);
    $("voltInput").value = "";
    renderLists();
  }

  function persist(node, item) {
    if (state.isDemo || !state.db) {
      const map = { charges: state.charges, maintenance: state.maints, volts: state.volts };
      localStorage.setItem(`q05_${node}`, JSON.stringify(map[node]));
      return;
    }
    state.db.ref(`users/${state.user.uid}/${node}`).push(item);
  }

  function loadData() {
    if (state.isDemo || !state.db) {
      state.charges = JSON.parse(localStorage.getItem("q05_charges") || "[]");
      state.maints = JSON.parse(localStorage.getItem("q05_maintenance") || "[]");
      state.volts = JSON.parse(localStorage.getItem("q05_volts") || "[]");
      refreshSummary();
      return;
    }
    state.db.ref(`users/${state.user.uid}/charges`).on("value", (s) => {
      state.charges = s.val() ? Object.values(s.val()).reverse() : [];
      refreshSummary();
    });
    state.db.ref(`users/${state.user.uid}/maintenance`).on("value", (s) => {
      state.maints = s.val() ? Object.values(s.val()).reverse() : [];
      refreshSummary();
    });
    state.db.ref(`users/${state.user.uid}/volts`).on("value", (s) => {
      state.volts = s.val() ? Object.values(s.val()).reverse() : [];
      renderLists();
    });
  }

  function refreshSummary() {
    const sumCharge = state.charges.reduce((s, c) => s + (Number(c.cost) || 0), 0);
    const sumMaint = state.maints.reduce((s, m) => s + (Number(m.cost) || 0), 0);
    $("kpiChargeCost").textContent = `${sumCharge.toLocaleString()} ฿`;
    $("kpiTotalCost").textContent = `${(sumCharge + sumMaint).toLocaleString()} ฿`;
    renderLists();
    calcReverseBill();
  }

  function renderLists() {
    $("chargeHistoryList").innerHTML = state.charges.length
      ? state.charges.slice(0, 10).map((c) => `
          <div class="item">
            <div>
              <strong>${c.provider}</strong>
              <div class="item-sub">${c.socStart}% → ${c.socEnd}% • ${c.meterKwh} kWh</div>
            </div>
            <strong class="num privacy">${c.cost} ฿</strong>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีข้อมูล</div>`;

    $("maintHistoryList").innerHTML = state.maints.length
      ? state.maints.slice(0, 10).map((m) => `
          <div class="item">
            <div>
              <strong>${m.category}</strong>
              <div class="item-sub">${m.odo.toLocaleString()} กม.${m.note ? ` • ${m.note}` : ""}</div>
            </div>
            <div style="text-align:right;">
              <strong class="num privacy">${m.cost.toLocaleString()} ฿</strong>
              ${m.fileUrl ? `<div><a href="${m.fileUrl}" target="_blank" rel="noopener">ดูไฟล์</a></div>` : ""}
            </div>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีข้อมูล</div>`;

    $("voltHistoryList").innerHTML = state.volts.length
      ? state.volts.slice(0, 5).map((v) => `
          <div class="row">
            <span>${new Date(v.date).toLocaleDateString("th-TH")}</span>
            <strong class="num ${v.volt < 12.2 ? "" : "lime"}">${v.volt.toFixed(2)} V${v.volt < 12.2 ? " ⚠️" : ""}</strong>
          </div>
        `).join("")
      : `<div class="empty">ยังไม่มีบันทึก</div>`;
  }

  async function refreshFuelPrice() {
    try {
      const res = await fetch(CFG.GAS_URL);
      const json = await res.json();
      if (json.status === "success" && json.fuel) {
        state.fuelPrice = Number(json.fuel.gasohol95) || 35.5;
        $("fuelPriceDisplay").textContent = `${state.fuelPrice} ฿/L`;
        calcFuelSave();
      }
    } catch {
      $("fuelPriceDisplay").textContent = "โหลดไม่สำเร็จ";
    }
  }

  function exportCSV() {
    const header = ["Date", "Provider", "Type", "Start%", "End%", "MeterKwh", "CostBaht"];
    const rows = state.charges.map((c) => [
      c.date, c.provider, c.isHome ? "HOME" : "PUBLIC", c.socStart, c.socEnd, c.meterKwh, c.cost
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
