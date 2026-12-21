window.APP_CONFIG = {
  APP_NAME: "My Q05",
  VERSION: "9.0",
  ADMIN_EMAILS: [
    "kritsada.do@thailandpost.com",
    "kritsada73.thp@gmail.com"
  ],

  FIREBASE: {
    apiKey: "AIzaSyCyKmU3t-MT2Sh440PJ2nY6v822l-TYsMo",
    authDomain: "my-q05-companion.firebaseapp.com",
    databaseURL: "https://my-q05-companion-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "my-q05-companion",
    storageBucket: "my-q05-companion.firebasestorage.app",
    messagingSenderId: "15599995020",
    appId: "1:15599995020:web:438caa1a0170b6707e93a9",
    measurementId: "G-RSB5FEL5SC"
  },

  GAS_URL: "https://script.google.com/macros/s/AKfycbycgLoAmTdhIrjnXk9MHWy9cThktf6GvapggqsqId5mXrkR_0uxzQlnveSAM3pi5xB5/exec",
  MAX_UPLOAD_MB: 20,

  CAR: {
    name: "Changan NEVO Q05 Ultra",
    plate: "8ขฒ 42",
    vin: "LS6CME0F4TC977415",
    engineNo: "TZ180XS002TAGAAH0067",
    deliveryDate: "2026-10-31",
    purchasePrice: 649900,
    annualDeprecPct: 12,
    batteryKwh: 51.9,
    obcKw: 7.0,
    color: "Metallic Grey",
    image: "./assets/nevo-q05-grey.png",
    homeEfficiency: 0.85,
    wallboxEfficiency: 0.90,
    homeKw: 2.8,
    homeDefaultRate: 4.22,
    touOnPeakRate: 5.80,
    touOffPeakRate: 2.63,
    eqPreset: "62Hz:+4 | 125Hz:+3 | 250Hz:+1 | 500Hz:-2 | 1k:-1 | 2k:+1 | 4k:+2 | 8k:+3 | 16k:+4"
  },

  HOME_BASE_BILL: 900,
  HOME_BASE_UNITS: 200,
  ICE_KM_PER_LITER: 12,
  EV_KWH_PER_100KM: 16.0,
  DEFAULT_FUEL_G95: 35.50,
  DEFAULT_BILL_DAY: 18,
  DEFAULT_NEXT_SERVICE_KM: 15000,

  DEFAULT_LOAN: {
    bank: "นิสสัน ลีสซิ่ง (NLTH)",
    contractNo: "691423329",
    monthlyBaht: 7474,
    totalMonths: 84,
    dueDay: 5
  },

  SERVICE_SCHEDULE: [
    { km: 5000,   months: 6,   parts: 398,  frt: 0.6, labor: 360,  total: 758,  items: "กรองแอร์ (B216F280103-2501) + ตรวจเช็กความปลอดภัย" },
    { km: 15000,  months: 18,  parts: 398,  frt: 0.6, labor: 360,  total: 758,  items: "กรองแอร์ (B216F280103-2501) + ตรวจเช็กความปลอดภัย" },
    { km: 25000,  months: 30,  parts: 398,  frt: 0.6, labor: 360,  total: 758,  items: "กรองแอร์ (B216F280103-2501) + ตรวจเช็กความปลอดภัย" },
    { km: 35000,  months: 42,  parts: 398,  frt: 0.6, labor: 360,  total: 758,  items: "กรองแอร์ (B216F280103-2501) + ตรวจเช็กความปลอดภัย" },
    { km: 45000,  months: 54,  parts: 858,  frt: 1.7, labor: 1020, total: 1878, items: "กรองแอร์ + น้ำมันเบรก DOT4 0.8L (G1250-1/HZY4) + ตรวจเช็ก" },
    { km: 55000,  months: 66,  parts: 2778, frt: 1.6, labor: 960,  total: 3738, items: "กรองแอร์ + น้ำมันมอเตอร์ขับเคลื่อน 0.75L (HFE30C01-9020) + ตรวจเช็ก" },
    { km: 65000,  months: 78,  parts: 1794, frt: 1.2, labor: 720,  total: 2514, items: "กรองแอร์ + น้ำยาหล่อเย็น 7.5L/2 แกลลอน (C211F280104-1900) + ตรวจเช็ก" },
    { km: 75000,  months: 90,  parts: 398,  frt: 0.6, labor: 360,  total: 758,  items: "กรองแอร์ (B216F280103-2501) + ตรวจเช็กความปลอดภัย" },
    { km: 85000,  months: 102, parts: 858,  frt: 1.7, labor: 1020, total: 1878, items: "กรองแอร์ + น้ำมันเบรก DOT4 0.8L (G1250-1/HZY4) + ตรวจเช็ก" },
    { km: 95000,  months: 114, parts: 398,  frt: 0.6, labor: 360,  total: 758,  items: "กรองแอร์ (B216F280103-2501) + ตรวจเช็กความปลอดภัย" },
    { km: 105000, months: 126, parts: 398,  frt: 0.6, labor: 360,  total: 758,  items: "กรองแอร์ (B216F280103-2501) + ตรวจเช็กความปลอดภัย" }
  ],

  COMPONENT_RULES: [
    { id: "ac_filter",   name: "แผ่นกรองแอร์ (A/C Filter)",      intervalKm: 10000, intervalMonths: 12, keywords: ["กรองแอร์", "A/C", "B216F280103"] },
    { id: "brake_fluid", name: "น้ำมันเบรก (DOT4)",               intervalKm: 40000, intervalMonths: 24, keywords: ["น้ำมันเบรก", "น้ำมันเบรค", "DOT4", "G1250"] },
    { id: "reducer_oil", name: "น้ำมันหล่อลื่นมอเตอร์ขับเคลื่อน", intervalKm: 60000, intervalMonths: 36, keywords: ["น้ำมันมอเตอร์", "น้ำมันหล่อลื่นมอเตอร์", "Reducer", "HFE30C01"] },
    { id: "coolant",     name: "น้ำยาหล่อเย็น (Coolant)",         intervalKm: 80000, intervalMonths: 36, keywords: ["น้ำยาหล่อเย็น", "หล่อเย็น", "Coolant", "C211F280104"] }
  ],

  THEMES: [
    { id: "nevo-dark", name: "NEVO Dark", swatch: "#34d399" },
    { id: "midnight-blue", name: "Midnight Blue", swatch: "#60a5fa" },
    { id: "cyber-volt", name: "Cyber Volt", swatch: "#bef264" },
    { id: "crimson-sport", name: "Crimson Sport", swatch: "#fb7185" },
    { id: "titanium-grey", name: "Titanium Grey", swatch: "#cbd5e1" },
    { id: "aurora-purple", name: "Aurora Purple", swatch: "#c084fc" },
    { id: "ocean-teal", name: "Ocean Teal", swatch: "#2dd4bf" },
    { id: "amber-sunset", name: "Amber Sunset", swatch: "#fbbf24" },
    { id: "emerald-forest", name: "Emerald Forest", swatch: "#10b981" },
    { id: "minimal-light", name: "Minimal Light", swatch: "#f1f5f9" }
  ],

  PROVIDERS: [
    { id: "home_13a", name: "บ้าน • Portable 13A", rate: 4.22, offPeak: 2.63, eff: 0.85, kw: 2.8, isHome: true },
    { id: "home_7kw", name: "บ้าน • Wallbox 7kW", rate: 4.22, offPeak: 2.63, eff: 0.90, kw: 7.0, isHome: true },
    { id: "pluz", name: "EV Station PluZ", rate: 7.50, offPeak: 5.80, eff: 0.93, kw: 45, isHome: false },
    { id: "ea", name: "EA Anywhere", rate: 7.50, offPeak: 6.50, eff: 0.93, kw: 45, isHome: false },
    { id: "elexa", name: "EleXA", rate: 7.50, offPeak: 6.20, eff: 0.93, kw: 45, isHome: false },
    { id: "pea", name: "PEA VOLTA", rate: 7.20, offPeak: 5.50, eff: 0.93, kw: 45, isHome: false },
    { id: "mea", name: "MEA EV", rate: 7.50, offPeak: 5.80, eff: 0.93, kw: 45, isHome: false },
    { id: "spark", name: "Spark", rate: 7.50, offPeak: 6.50, eff: 0.93, kw: 45, isHome: false },
    { id: "igreen", name: "iGreen+", rate: 7.50, offPeak: 6.50, eff: 0.93, kw: 45, isHome: false },
    { id: "altervim", name: "Altervim Super Charge", rate: 7.50, offPeak: 6.20, eff: 0.93, kw: 45, isHome: false },
    { id: "onecharge", name: "OneCharge", rate: 7.50, offPeak: 6.50, eff: 0.93, kw: 45, isHome: false },
    { id: "tocharge", name: "ToCharge", rate: 7.50, offPeak: 6.50, eff: 0.93, kw: 45, isHome: false },
    { id: "evolt", name: "Evolt", rate: 7.50, offPeak: 6.50, eff: 0.93, kw: 45, isHome: false },
    { id: "sharge", name: "SHARGE / ReverSharger", rate: 7.50, offPeak: 6.40, eff: 0.93, kw: 45, isHome: false },
    { id: "onion", name: "On-ion", rate: 7.50, offPeak: 6.50, eff: 0.93, kw: 45, isHome: false },
    { id: "mg", name: "MG Super Charge", rate: 7.00, offPeak: 6.00, eff: 0.93, kw: 45, isHome: false },
    { id: "gwm", name: "GWM Charging", rate: 7.00, offPeak: 6.00, eff: 0.93, kw: 45, isHome: false }
  ],

  MAINT_CATEGORIES: [
    { id: "Maintenance", label: "เช็กระยะ / ซ่อมบำรุง" },
    { id: "Tires", label: "ยาง / ล้อ" },
    { id: "Battery12V", label: "แบตเตอรี่ 12V" },
    { id: "Wash", label: "ล้างรถ / เคลือบแก้ว" },
    { id: "Tax_Insurance", label: "ภาษี / พ.ร.บ. / ประกัน" },
    { id: "Documents_PDF", label: "เอกสาร PDF" },
    { id: "Warranty", label: "เคลมศูนย์บริการ" }
  ],

  QA_CHECKLIST: [
    { id: "qa_login", label: "ล็อกอินค้างไว้ได้หลังปัดแอปทิ้งบน iPhone PWA" },
    { id: "qa_fastboot", label: "เปิดแอปติดทันทีแม้เปิดโหมดเครื่องบิน (Stale-While-Revalidate)" },
    { id: "qa_fuel", label: "ราคาน้ำมันแก๊สโซฮอล์ 95 ซิงก์สดและแสดงวันที่ล่าสุด" },
    { id: "qa_drive", label: "กดปุ่มทดสอบ Google Drive (Strict ID Token) ผ่านปกติ" },
    { id: "qa_bg", label: "อัปโหลดภาพพื้นหลังส่วนตัวลง Drive แล้วซิงก์แสดงผลได้สวยงาม" },
    { id: "qa_slip", label: "ถ่ายรูป/แนบสลิป (ย่อรูปอัตโนมัติ) แล้วเปิดดูไฟล์ใน Drive ได้" },
    { id: "qa_sync", label: "แก้ไขรายการข้ามเครื่อง (มือถือ/คอม) ข้อมูลไม่ทับกัน" },
    { id: "qa_backup", label: "ทดสอบ สำรอง JSON → กู้คืน JSON ตัวเลขตรงครบถ้วน" }
  ]
};
