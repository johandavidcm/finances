import { useState, useMemo, useCallback } from "react";

// ── Helpers ──
const fmt = (n) =>
  new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(n));

const pctStr = (n) => `${(n * 100).toFixed(2)}%`;
const eaToMonthly = (ea) => Math.pow(1 + ea, 1 / 12) - 1;
const pmtCalc = (rate, nper, pv) => {
  if (rate === 0) return pv / nper;
  return (pv * rate * Math.pow(1 + rate, nper)) / (Math.pow(1 + rate, nper) - 1);
};

const ICONS = ["🏠", "💳", "🏦", "🚗", "🎓", "💼", "📱", "🏥", "✈️", "🛒"];
const COLORS = ["#2563eb", "#dc2626", "#f59e0b", "#8b5cf6", "#06b6d4", "#ec4899", "#10b981", "#f97316", "#6366f1", "#14b8a6"];
const SAVE_ICONS = ["🎯", "🏖️", "🚗", "🏠", "💍", "🎓", "👶", "💻", "🛡️", "📈"];
const SAVE_COLORS = ["#22c55e", "#06b6d4", "#a855f7", "#f43f5e", "#eab308", "#0ea5e9", "#84cc16", "#e879f9", "#14b8a6", "#fb923c"];

const uid = () => Math.random().toString(36).slice(2, 8);

const DEFAULT_DEBTS = [
  { id: uid(), name: "Crédito Hipotecario", icon: "🏠", color: "#2563eb", balance: 147600970, monthlyPayment: 1553730, eaRate: 0, remainingMonths: 236, autoRate: true },
  { id: uid(), name: "Crédito Consumo #1", icon: "💳", color: "#dc2626", balance: 40592382, monthlyPayment: 1451137, eaRate: 24.6, remainingMonths: 42, autoRate: false },
  { id: uid(), name: "Crédito Consumo #2", icon: "🏦", color: "#f59e0b", balance: 40305706, monthlyPayment: 0, eaRate: 21.7, remainingMonths: 48, autoRate: false },
];

const DEFAULT_SAVINGS = [
  { id: uid(), name: "Fondo de emergencia", icon: "🛡️", color: "#22c55e", goal: 15000000, current: 0, eaRate: 10, allocPct: 60, horizonMonths: 24 },
  { id: uid(), name: "Vacaciones", icon: "🏖️", color: "#06b6d4", goal: 5000000, current: 0, eaRate: 0, allocPct: 40, horizonMonths: 12 },
];

// ── Debt Simulation ──
function simulate(debts, extraMonthly, strategy) {
  if (debts.length === 0) return { totalMonths: 0, totalInterest: 0, payoffMonths: [], timeline: [], processed: [] };
  const processed = debts.map((d) => {
    const ea = d.eaRate / 100;
    let mr;
    if (d.autoRate && d.monthlyPayment > 0 && d.remainingMonths > 0) {
      let lo = 0, hi = 0.05;
      for (let i = 0; i < 120; i++) { const mid = (lo + hi) / 2; if (pmtCalc(mid, d.remainingMonths, d.balance) > d.monthlyPayment) hi = mid; else lo = mid; }
      mr = (lo + hi) / 2;
    } else { mr = eaToMonthly(ea); }
    let mp = d.monthlyPayment;
    if (mp <= 0 && mr > 0 && d.remainingMonths > 0) mp = Math.round(pmtCalc(mr, d.remainingMonths, d.balance));
    return { ...d, monthlyRate: mr, effectivePayment: mp, computedEA: Math.pow(1 + mr, 12) - 1 };
  });
  let balances = processed.map((d) => d.balance);
  const rates = processed.map((d) => d.monthlyRate);
  const minP = processed.map((d) => d.effectivePayment);
  let month = 0, totalInterest = 0;
  const timeline = [{ month: 0, balances: [...balances] }];
  const payoffMonths = new Array(debts.length).fill(null);
  while (balances.some((b) => b > 0.5) && month < 800) {
    month++;
    let extra = extraMonthly;
    for (let i = 0; i < balances.length; i++) {
      if (balances[i] <= 0) continue;
      const interest = balances[i] * rates[i];
      totalInterest += interest;
      const pay = Math.min(minP[i], balances[i] + interest);
      balances[i] = balances[i] + interest - pay;
      if (balances[i] < 1) { extra += minP[i] - pay; balances[i] = 0; if (payoffMonths[i] === null) payoffMonths[i] = month; }
    }
    if (extra > 0) {
      const order = strategy === "avalanche"
        ? [...Array(balances.length).keys()].filter((i) => balances[i] > 0).sort((a, b) => rates[b] - rates[a])
        : [...Array(balances.length).keys()].filter((i) => balances[i] > 0).sort((a, b) => balances[a] - balances[b]);
      for (const i of order) { if (extra <= 0) break; const apply = Math.min(extra, balances[i]); balances[i] -= apply; extra -= apply; if (balances[i] < 1) { balances[i] = 0; if (payoffMonths[i] === null) payoffMonths[i] = month; } }
    }
    timeline.push({ month, balances: [...balances] });
  }
  return { totalMonths: month, totalInterest, payoffMonths, timeline, processed };
}

// ── Savings Simulation ──
function simulateSavings(goals, monthlySavings) {
  if (goals.length === 0 || monthlySavings <= 0) return goals.map(() => ({ timeline: [], monthsToGoal: null, finalBalance: 0, horizonMonths: 0 }));
  const totalAlloc = goals.reduce((s, g) => s + g.allocPct, 0) || 1;
  return goals.map((g) => {
    const months = g.horizonMonths || 60;
    const share = (g.allocPct / totalAlloc) * monthlySavings;
    const mr = eaToMonthly((g.eaRate || 0) / 100);
    let bal = g.current || 0;
    let monthsToGoal = null;
    const timeline = [{ month: 0, balance: bal }];
    for (let m = 1; m <= months; m++) {
      bal = bal * (1 + mr) + share;
      if (monthsToGoal === null && g.goal > 0 && bal >= g.goal) monthsToGoal = m;
      timeline.push({ month: m, balance: bal });
    }
    return { timeline, monthsToGoal, finalBalance: bal, horizonMonths: months };
  });
}

// ── Components ──
function NumInput({ label, value, onChange, prefix, suffix, step, min, max, small }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3, flex: small ? "0 0 auto" : 1, minWidth: small ? 90 : 130 }}>
      <label style={{ fontSize: 10, color: "#7a8ba8", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.8 }}>{label}</label>
      <div style={{ display: "flex", alignItems: "center", background: "#0c1322", borderRadius: 8, border: "1px solid #1e2d45", padding: "0 8px", height: 34 }}>
        {prefix && <span style={{ fontSize: 11, color: "#4a6080", marginRight: 4 }}>{prefix}</span>}
        <input type="number" value={value || ""} onChange={(e) => onChange(Number(e.target.value) || 0)} step={step || 1} min={min} max={max}
          style={{ background: "transparent", border: "none", outline: "none", color: "#c8d6e5", fontSize: 13, fontWeight: 600, width: "100%", fontFamily: "'JetBrains Mono', 'Fira Code', monospace" }} />
        {suffix && <span style={{ fontSize: 10, color: "#4a6080", marginLeft: 4, whiteSpace: "nowrap" }}>{suffix}</span>}
      </div>
    </div>
  );
}

function DebtCard({ debt, onChange, onRemove, totalDebts }) {
  const [expanded, setExpanded] = useState(false);
  const update = (field, val) => onChange({ ...debt, [field]: val });
  return (
    <div style={{ background: "#111d30", borderRadius: 14, border: `1px solid ${debt.color}33`, overflow: "hidden" }}>
      <div onClick={() => setExpanded(!expanded)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", cursor: "pointer", userSelect: "none" }}>
        <span style={{ fontSize: 22 }}>{debt.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <input value={debt.name} onChange={(e) => update("name", e.target.value)} onClick={(e) => e.stopPropagation()} placeholder="Nombre"
            style={{ background: "transparent", border: "none", outline: "none", color: "#e8f0fb", fontSize: 14, fontWeight: 700, width: "100%", padding: 0 }} />
          <p style={{ fontSize: 11, color: "#5a7090", margin: 0 }}>{debt.balance > 0 ? fmt(debt.balance) : "Sin configurar"} · {debt.eaRate > 0 ? `${debt.eaRate}% E.A.` : "Tasa por definir"}</p>
        </div>
        <div style={{ fontSize: 14, color: "#4a6080", transform: expanded ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }}>▼</div>
      </div>
      {expanded && (
        <div style={{ padding: "0 16px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {ICONS.map((ic) => (<button key={ic} onClick={() => update("icon", ic)} style={{ width: 32, height: 32, borderRadius: 8, border: debt.icon === ic ? `2px solid ${debt.color}` : "1px solid #1e2d45", background: debt.icon === ic ? "#0c1322" : "transparent", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>{ic}</button>))}
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {COLORS.map((c) => (<button key={c} onClick={() => update("color", c)} style={{ width: 22, height: 22, borderRadius: 6, background: c, border: debt.color === c ? "2px solid #fff" : "2px solid transparent", cursor: "pointer" }} />))}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <NumInput label="Saldo actual" value={debt.balance} onChange={(v) => update("balance", v)} prefix="$" />
            <NumInput label="Tasa E.A." value={debt.eaRate} onChange={(v) => { update("eaRate", v); update("autoRate", false); }} suffix="%" step={0.01} small />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <NumInput label="Cuota mensual" value={debt.monthlyPayment} onChange={(v) => update("monthlyPayment", v)} prefix="$" />
            <NumInput label="Meses restantes" value={debt.remainingMonths} onChange={(v) => update("remainingMonths", v)} suffix="meses" small />
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#5a7090", cursor: "pointer" }}>
            <input type="checkbox" checked={debt.autoRate} onChange={(e) => update("autoRate", e.target.checked)} style={{ accentColor: debt.color }} />
            Calcular tasa automáticamente desde saldo, cuota y plazo
          </label>
          {totalDebts > 1 && (<button onClick={onRemove} style={{ alignSelf: "flex-start", padding: "6px 14px", borderRadius: 8, border: "1px solid #3b1c1c", background: "#1a0f0f", color: "#f87171", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>🗑 Eliminar</button>)}
        </div>
      )}
    </div>
  );
}

function SavingsCard({ goal, onChange, onRemove, totalGoals }) {
  const [expanded, setExpanded] = useState(false);
  const update = (field, val) => onChange({ ...goal, [field]: val });
  return (
    <div style={{ background: "#0d1f1a", borderRadius: 14, border: `1px solid ${goal.color}33`, overflow: "hidden" }}>
      <div onClick={() => setExpanded(!expanded)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", cursor: "pointer", userSelect: "none" }}>
        <span style={{ fontSize: 22 }}>{goal.icon}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <input value={goal.name} onChange={(e) => update("name", e.target.value)} onClick={(e) => e.stopPropagation()} placeholder="Nombre de la meta"
            style={{ background: "transparent", border: "none", outline: "none", color: "#d0f0e0", fontSize: 14, fontWeight: 700, width: "100%", padding: 0 }} />
          <p style={{ fontSize: 11, color: "#4a7a60", margin: 0 }}>
            Meta: {goal.goal > 0 ? fmt(goal.goal) : "Por definir"} · {goal.horizonMonths || "?"} meses
          </p>
        </div>
        <div style={{ fontSize: 14, color: "#4a7a60", transform: expanded ? "rotate(180deg)" : "rotate(0)", transition: "transform 0.2s" }}>▼</div>
      </div>
      {expanded && (
        <div style={{ padding: "0 16px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {SAVE_ICONS.map((ic) => (<button key={ic} onClick={() => update("icon", ic)} style={{ width: 32, height: 32, borderRadius: 8, border: goal.icon === ic ? `2px solid ${goal.color}` : "1px solid #1a3028", background: goal.icon === ic ? "#0a1a14" : "transparent", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>{ic}</button>))}
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {SAVE_COLORS.map((c) => (<button key={c} onClick={() => update("color", c)} style={{ width: 22, height: 22, borderRadius: 6, background: c, border: goal.color === c ? "2px solid #fff" : "2px solid transparent", cursor: "pointer" }} />))}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <NumInput label="Meta de ahorro" value={goal.goal} onChange={(v) => update("goal", v)} prefix="$" />
            <NumInput label="Ahorro actual" value={goal.current} onChange={(v) => update("current", v)} prefix="$" />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <NumInput label="Rendimiento E.A." value={goal.eaRate} onChange={(v) => update("eaRate", v)} suffix="%" step={0.1} small />
            <NumInput label="% asignación" value={goal.allocPct} onChange={(v) => update("allocPct", v)} suffix="%" step={5} small />
            <NumInput label="Horizonte" value={goal.horizonMonths} onChange={(v) => update("horizonMonths", v)} suffix="meses" step={1} small />
          </div>
          <p style={{ fontSize: 10, color: "#3a6050", margin: 0, lineHeight: 1.4 }}>La asignación define qué proporción del dinero destinado a ahorro va a esta meta. No necesita sumar 100% — se distribuye proporcionalmente.</p>
          {totalGoals > 1 && (<button onClick={onRemove} style={{ alignSelf: "flex-start", padding: "6px 14px", borderRadius: 8, border: "1px solid #1c3b2a", background: "#0f1a14", color: "#6ee7b7", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>🗑 Eliminar</button>)}
        </div>
      )}
    </div>
  );
}

function TimelineChart({ data, maxVal, colors, height = 110 }) {
  const step = Math.max(1, Math.floor(data.length / 90));
  const filtered = data.filter((_, i) => i % step === 0 || i === data.length - 1);
  const barW = Math.max(3, Math.min(10, 700 / filtered.length));
  return (
    <div style={{ display: "flex", alignItems: "flex-end", height, gap: Math.max(1, barW * 0.15), padding: "0 2px", overflow: "hidden" }}>
      {filtered.map((d, i) => {
        const total = d.balances.reduce((a, b) => a + b, 0);
        const h = maxVal > 0 ? (total / maxVal) * height : 0;
        const topColor = d.balances.reduceRight((acc, b, idx) => (b > 0 ? colors[idx] || "#3b82f6" : acc), "#1e293b");
        return (<div key={i} style={{ width: barW, height: Math.max(1, h), borderRadius: "2px 2px 0 0", background: topColor, opacity: 0.8 }} title={`Mes ${d.month}: ${fmt(total)}`} />);
      })}
    </div>
  );
}

function SavingsChart({ results, goals, height = 100 }) {
  if (!results || results.length === 0) return null;
  const maxMonths = Math.max(...results.map(r => r.timeline.length));
  const maxBal = Math.max(...results.map(r => Math.max(...r.timeline.map(t => t.balance))), 1);
  const step = Math.max(1, Math.floor(maxMonths / 80));
  return (
    <div style={{ position: "relative", height, padding: "0 2px" }}>
      {results.map((r, gi) => {
        const pts = r.timeline.filter((_, i) => i % step === 0 || i === r.timeline.length - 1);
        const pathD = pts.map((p, i) => {
          const x = (p.month / Math.max(maxMonths - 1, 1)) * 100;
          const y = 100 - (p.balance / maxBal) * 100;
          return `${i === 0 ? "M" : "L"} ${x} ${y}`;
        }).join(" ");
        return (
          <svg key={gi} viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: gi === 0 ? "relative" : "absolute", top: 0, left: 0, width: "100%", height: "100%" }}>
            <path d={pathD} fill="none" stroke={goals[gi]?.color || "#22c55e"} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
            {goals[gi]?.goal > 0 && (
              <line x1="0" x2="100" y1={100 - (goals[gi].goal / maxBal) * 100} y2={100 - (goals[gi].goal / maxBal) * 100}
                stroke={goals[gi].color} strokeWidth="0.5" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" opacity="0.4" />
            )}
          </svg>
        );
      })}
    </div>
  );
}

function Badge({ children, color }) {
  return (<span style={{ display: "inline-block", padding: "2px 9px", borderRadius: 999, fontSize: 10, fontWeight: 700, letterSpacing: 0.4, background: color + "18", color, border: `1px solid ${color}44` }}>{children}</span>);
}

const VIEWS = { SETUP: "setup", RESULTS: "results" };

// ══════════════ MAIN ══════════════
export default function App() {
  const [view, setView] = useState(VIEWS.SETUP);
  const [debts, setDebts] = useState(DEFAULT_DEBTS);
  const [savings, setSavings] = useState(DEFAULT_SAVINGS);
  const [income, setIncome] = useState(5592666);
  const [incomeFreq, setIncomeFreq] = useState(2);
  const [fixedExpenses, setFixedExpenses] = useState(1200000);
  const [extraPct, setExtraPct] = useState(50);
  const [savingsPct, setSavingsPct] = useState(50);
  const [strategy, setStrategy] = useState("avalanche");

  const monthlyIncome = income * incomeFreq;
  const updateDebt = useCallback((i, d) => setDebts((p) => p.map((x, j) => (j === i ? d : x))), []);
  const removeDebt = useCallback((i) => setDebts((p) => p.filter((_, j) => j !== i)), []);
  const addDebt = useCallback(() => { const n = debts.length; setDebts((p) => [...p, { id: uid(), name: `Deuda #${n + 1}`, icon: ICONS[n % ICONS.length], color: COLORS[n % COLORS.length], balance: 0, monthlyPayment: 0, eaRate: 0, remainingMonths: 0, autoRate: false }]); }, [debts.length]);
  const updateSaving = useCallback((i, g) => setSavings((p) => p.map((x, j) => (j === i ? g : x))), []);
  const removeSaving = useCallback((i) => setSavings((p) => p.filter((_, j) => j !== i)), []);
  const addSaving = useCallback(() => { const n = savings.length; setSavings((p) => [...p, { id: uid(), name: `Meta #${n + 1}`, icon: SAVE_ICONS[n % SAVE_ICONS.length], color: SAVE_COLORS[n % SAVE_ICONS.length], goal: 0, current: 0, eaRate: 0, allocPct: 50, horizonMonths: 24 }]); }, [savings.length]);

  const totalMinPayments = debts.reduce((s, d) => {
    if (d.monthlyPayment > 0) return s + d.monthlyPayment;
    if (d.eaRate > 0 && d.remainingMonths > 0 && d.balance > 0) return s + pmtCalc(eaToMonthly(d.eaRate / 100), d.remainingMonths, d.balance);
    return s;
  }, 0);

  const available = Math.max(0, monthlyIncome - fixedExpenses - totalMinPayments);
  const extraAmount = Math.round((available * extraPct) / 100);
  const afterDebtExtra = Math.max(0, available - extraAmount);
  const savingsAmount = Math.round((afterDebtExtra * savingsPct) / 100);
  const freeRemaining = afterDebtExtra - savingsAmount;

  const baseResult = useMemo(() => simulate(debts, 0, "avalanche"), [debts]);
  const result = useMemo(() => simulate(debts, extraAmount, strategy), [debts, extraAmount, strategy]);
  const savingsResults = useMemo(() => simulateSavings(savings, savingsAmount), [savings, savingsAmount]);

  const monthsSaved = baseResult.totalMonths - result.totalMonths;
  const interestSaved = baseResult.totalInterest - result.totalInterest;
  const totalDebt = debts.reduce((s, d) => s + d.balance, 0);
  const colors = debts.map((d) => d.color);

  const dateFromMonth = (m) => { if (!m && m !== 0) return "—"; const d = new Date(2026, 3 + m, 1); return d.toLocaleDateString("es-CO", { month: "short", year: "numeric" }); };
  const canSimulate = debts.length > 0 && debts.some((d) => d.balance > 0) && monthlyIncome > 0;

  const page = { fontFamily: "'DM Sans', 'Helvetica Neue', system-ui, sans-serif", background: "#070d1a", color: "#c8d6e5", minHeight: "100vh", padding: "20px 14px 60px" };
  const container = { maxWidth: 860, margin: "0 auto" };
  const card = { background: "#0e1726", borderRadius: 16, padding: "18px 20px", border: "1px solid #162033" };
  const sectionTitle = { fontSize: 12, fontWeight: 700, color: "#5a7090", textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 };

  // ════════════ SETUP ════════════
  if (view === VIEWS.SETUP) {
    return (
      <div style={page}>
        <div style={container}>
          <div style={{ textAlign: "center", marginBottom: 28 }}>
            <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 52, height: 52, borderRadius: 16, background: "linear-gradient(135deg, #1a3a6a, #0a2040)", border: "1px solid #1e3a5f", marginBottom: 8, fontSize: 26 }}>📊</div>
            <h1 style={{ fontSize: 24, fontWeight: 900, margin: "0 0 4px", letterSpacing: -0.5, background: "linear-gradient(135deg, #5b9cf6, #38d9a9)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>Plan de Amortización & Ahorro</h1>
            <p style={{ fontSize: 12, color: "#4a6080", margin: 0 }}>Configura deudas, metas de ahorro e ingresos</p>
          </div>

          {/* Income */}
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={sectionTitle}>💰 Ingresos y gastos</div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <NumInput label="Ingreso neto" value={income} onChange={setIncome} prefix="$" />
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 130 }}>
                <label style={{ fontSize: 10, color: "#7a8ba8", fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.8 }}>Frecuencia</label>
                <div style={{ display: "flex", gap: 4, height: 34 }}>
                  {[{ val: 1, label: "Mensual" }, { val: 2, label: "Quincenal" }].map((f) => (
                    <button key={f.val} onClick={() => setIncomeFreq(f.val)} style={{ flex: 1, borderRadius: 8, fontSize: 11, fontWeight: 600, cursor: "pointer", border: incomeFreq === f.val ? "1px solid #2a6aaa" : "1px solid #1e2d45", background: incomeFreq === f.val ? "#0c2040" : "transparent", color: incomeFreq === f.val ? "#5b9cf6" : "#4a6080" }}>{f.label}</button>
                  ))}
                </div>
              </div>
            </div>
            <NumInput label="Gastos fijos mensuales (sin cuotas de deuda)" value={fixedExpenses} onChange={setFixedExpenses} prefix="$" />
            <div style={{ marginTop: 12, padding: "10px 14px", borderRadius: 10, background: "#081020", border: "1px solid #162033", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <div>
                <p style={{ fontSize: 10, color: "#4a6080", margin: 0, textTransform: "uppercase", letterSpacing: 0.8 }}>Ingreso mensual</p>
                <p style={{ fontSize: 16, fontWeight: 800, color: "#38d9a9", margin: 0 }}>{fmt(monthlyIncome)}</p>
              </div>
              <div style={{ textAlign: "right" }}>
                <p style={{ fontSize: 10, color: "#4a6080", margin: 0, textTransform: "uppercase", letterSpacing: 0.8 }}>Disponible</p>
                <p style={{ fontSize: 16, fontWeight: 800, color: available > 0 ? "#5b9cf6" : "#f87171", margin: 0 }}>{fmt(available)}</p>
              </div>
            </div>
          </div>

          {/* Debts */}
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ ...sectionTitle, justifyContent: "space-between" }}>
              <span>📋 Mis deudas ({debts.length})</span>
              <button onClick={addDebt} style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid #1a3a5a", background: "#0c1a30", color: "#5b9cf6", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>+ Agregar</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {debts.map((d, i) => (<DebtCard key={d.id} debt={d} onChange={(nd) => updateDebt(i, nd)} onRemove={() => removeDebt(i)} totalDebts={debts.length} />))}
            </div>
            {debts.length === 0 && (<div style={{ textAlign: "center", padding: 30, color: "#3a5070" }}><p style={{ fontSize: 28, margin: "0 0 8px" }}>🏦</p><p style={{ fontSize: 13, margin: 0 }}>Agrega tu primera deuda</p></div>)}
          </div>

          {/* Savings Goals */}
          <div style={{ ...card, marginBottom: 16, background: "#0a1a14", borderColor: "#143028" }}>
            <div style={{ ...sectionTitle, justifyContent: "space-between", color: "#4a8a70" }}>
              <span>🐷 Metas de ahorro ({savings.length})</span>
              <button onClick={addSaving} style={{ padding: "5px 12px", borderRadius: 8, border: "1px solid #1a4a3a", background: "#0a1a14", color: "#38d9a9", fontSize: 11, fontWeight: 700, cursor: "pointer" }}>+ Agregar</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {savings.map((g, i) => (<SavingsCard key={g.id} goal={g} onChange={(ng) => updateSaving(i, ng)} onRemove={() => removeSaving(i)} totalGoals={savings.length} />))}
            </div>
            {savings.length === 0 && (<div style={{ textAlign: "center", padding: 30, color: "#3a6050" }}><p style={{ fontSize: 28, margin: "0 0 8px" }}>🐷</p><p style={{ fontSize: 13, margin: 0 }}>Agrega una meta de ahorro</p></div>)}
          </div>

          {/* Summary + Launch */}
          <div style={{ ...card, background: "linear-gradient(135deg, #0e1726, #0a1a30)", border: "1px solid #1a3050" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
              <div>
                <p style={{ fontSize: 11, color: "#4a6080", margin: "0 0 2px", textTransform: "uppercase", letterSpacing: 0.8 }}>Deuda total</p>
                <p style={{ fontSize: 22, fontWeight: 900, color: "#f87171", margin: 0 }}>{fmt(totalDebt)}</p>
                <p style={{ fontSize: 11, color: "#4a6080", margin: "2px 0 0" }}>{debts.length} crédito{debts.length !== 1 ? "s" : ""} · {savings.length} meta{savings.length !== 1 ? "s" : ""} de ahorro</p>
              </div>
              <button disabled={!canSimulate} onClick={() => setView(VIEWS.RESULTS)}
                style={{ padding: "14px 32px", borderRadius: 12, border: "none", background: canSimulate ? "linear-gradient(135deg, #2563eb, #0891b2)" : "#1e2d45", color: canSimulate ? "#fff" : "#4a6080", fontSize: 14, fontWeight: 800, cursor: canSimulate ? "pointer" : "not-allowed", letterSpacing: 0.3, boxShadow: canSimulate ? "0 4px 20px #2563eb44" : "none" }}>
                Simular Plan →
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ════════════ RESULTS ════════════
  const sortedByStrategy = strategy === "avalanche"
    ? [...(result.processed || [])].sort((a, b) => (b.monthlyRate || 0) - (a.monthlyRate || 0))
    : [...(result.processed || [])].sort((a, b) => a.balance - b.balance);

  return (
    <div style={page}>
      <div style={container}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20 }}>
          <button onClick={() => setView(VIEWS.SETUP)} style={{ width: 36, height: 36, borderRadius: 10, border: "1px solid #1e2d45", background: "#0e1726", color: "#5b9cf6", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>←</button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 900, margin: 0, background: "linear-gradient(135deg, #5b9cf6, #38d9a9)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>Resultados</h1>
            <p style={{ fontSize: 11, color: "#4a6080", margin: 0 }}>{debts.length} deudas · {savings.length} metas de ahorro</p>
          </div>
        </div>

        {/* KPIs */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 16 }}>
          {[
            { label: "Libre de deudas", value: `${result.totalMonths} meses`, sub: dateFromMonth(result.totalMonths), accent: "#38d9a9" },
            { label: "Meses ahorrados", value: `${monthsSaved}`, sub: `vs. ${baseResult.totalMonths} sin extra`, accent: "#5b9cf6" },
            { label: "Int. ahorrados", value: fmt(interestSaved), sub: `Total: ${fmt(result.totalInterest)}`, accent: "#fbbf24" },
            { label: "Ahorro mensual", value: fmt(savingsAmount), sub: `Libre: ${fmt(freeRemaining)}`, accent: "#22c55e" },
          ].map((c, i) => (
            <div key={i} style={{ background: "#0e1726", borderRadius: 14, padding: "14px 16px", border: `1px solid ${c.accent}22`, position: "relative", overflow: "hidden" }}>
              <div style={{ position: "absolute", bottom: 0, left: 0, width: "100%", height: 3, background: `linear-gradient(90deg, ${c.accent}, transparent)` }} />
              <p style={{ fontSize: 10, color: "#5a7090", margin: "0 0 3px", textTransform: "uppercase", letterSpacing: 1, fontWeight: 600 }}>{c.label}</p>
              <p style={{ fontSize: 18, fontWeight: 900, margin: "0 0 2px", color: c.accent }}>{c.value}</p>
              <p style={{ fontSize: 10, color: "#4a6080", margin: 0 }}>{c.sub}</p>
            </div>
          ))}
        </div>

        {/* Money Flow */}
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={sectionTitle}>💧 Distribución del dinero disponible</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 4 }}>
                <span style={{ color: "#5a7090" }}>Disponible mensual</span>
                <span style={{ fontWeight: 800, color: "#c8d6e5" }}>{fmt(available)}</span>
              </div>
              <div style={{ height: 10, borderRadius: 5, background: "#111d30", overflow: "hidden", display: "flex" }}>
                <div style={{ width: `${(extraAmount / Math.max(available, 1)) * 100}%`, background: "#dc2626", borderRadius: "5px 0 0 5px" }} />
                <div style={{ width: `${(savingsAmount / Math.max(available, 1)) * 100}%`, background: "#22c55e" }} />
                <div style={{ flex: 1, background: "#1e2d45" }} />
              </div>
              <div style={{ display: "flex", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: 10, color: "#dc2626", display: "flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: "#dc2626", display: "inline-block" }} /> Extra deudas: {fmt(extraAmount)}</span>
                <span style={{ fontSize: 10, color: "#22c55e", display: "flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: "#22c55e", display: "inline-block" }} /> Ahorro: {fmt(savingsAmount)}</span>
                <span style={{ fontSize: 10, color: "#64748b", display: "flex", alignItems: "center", gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: "#1e2d45", display: "inline-block" }} /> Libre: {fmt(freeRemaining)}</span>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 2 }}>
                  <span style={{ color: "#dc2626", fontWeight: 600 }}>Abono extra deudas</span>
                  <span style={{ color: "#dc2626", fontWeight: 800 }}>{extraPct}%</span>
                </div>
                <input type="range" min={0} max={100} step={5} value={extraPct} onChange={(e) => setExtraPct(Number(e.target.value))} style={{ width: "100%", accentColor: "#dc2626", height: 5, cursor: "pointer" }} />
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 2 }}>
                  <span style={{ color: "#22c55e", fontWeight: 600 }}>Ahorro (del resto)</span>
                  <span style={{ color: "#22c55e", fontWeight: 800 }}>{savingsPct}%</span>
                </div>
                <input type="range" min={0} max={100} step={5} value={savingsPct} onChange={(e) => setSavingsPct(Number(e.target.value))} style={{ width: "100%", accentColor: "#22c55e", height: 5, cursor: "pointer" }} />
              </div>
            </div>
          </div>
        </div>

        {/* Strategy */}
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {[{ key: "avalanche", label: "🏔️ Avalancha", desc: "Mayor tasa primero" }, { key: "snowball", label: "⛄ Bola de nieve", desc: "Menor saldo primero" }].map((s) => (
              <button key={s.key} onClick={() => setStrategy(s.key)} style={{ flex: 1, padding: "10px 12px", borderRadius: 10, cursor: "pointer", textAlign: "left", border: strategy === s.key ? "2px solid #2563eb" : "1px solid #162033", background: strategy === s.key ? "#0c2040" : "transparent", color: strategy === s.key ? "#5b9cf6" : "#5a7090" }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{s.label}</div>
                <div style={{ fontSize: 10, opacity: 0.7 }}>{s.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Debt timeline */}
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={sectionTitle}>📉 Evolución de deudas</div>
          <TimelineChart data={result.timeline} maxVal={totalDebt} colors={colors} height={90} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#3a5070", marginTop: 4 }}>
            <span>Hoy</span><span>{dateFromMonth(result.totalMonths)}</span>
          </div>
        </div>

        {/* Payoff order */}
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={sectionTitle}>🎯 Orden de liquidación</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {sortedByStrategy.map((d, i) => {
              const origIdx = debts.findIndex((od) => od.id === d.id);
              const pm = result.payoffMonths[origIdx];
              const bpm = baseResult.payoffMonths[origIdx];
              const saved = bpm && pm ? bpm - pm : 0;
              return (
                <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 10, background: i === 0 ? "linear-gradient(135deg, #0c2040, #0e1726)" : "#081020", border: i === 0 ? "1px solid #1a3a6a" : "1px solid #111d30" }}>
                  <div style={{ width: 26, height: 26, borderRadius: 7, background: i === 0 ? "#2563eb" : "#162033", color: i === 0 ? "#fff" : "#4a6080", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 900 }}>{i + 1}</div>
                  <span style={{ fontSize: 18 }}>{d.icon}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: 12, fontWeight: 700, margin: 0, color: "#c8d6e5", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.name}</p>
                    <p style={{ fontSize: 10, color: "#4a6080", margin: 0 }}>{pctStr(d.computedEA)} E.A. · {fmt(d.balance)} · <strong style={{ color: d.color }}>{pm} meses ({dateFromMonth(pm)})</strong></p>
                  </div>
                  {saved > 0 && <Badge color="#38d9a9">-{saved} meses</Badge>}
                </div>
              );
            })}
          </div>
        </div>

        {/* ════ SAVINGS RESULTS ════ */}
        {savings.length > 0 && (
          <div style={{ ...card, marginBottom: 16, background: "#0a1a14", borderColor: "#143028" }}>
            <div style={{ ...sectionTitle, color: "#4a8a70" }}>📈 Proyección de ahorro</div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 4 }}>
              {savings.map((g, i) => {
                const r = savingsResults[i];
                const totalAlloc = savings.reduce((s, x) => s + x.allocPct, 0) || 1;
                const monthlyShare = Math.round((g.allocPct / totalAlloc) * savingsAmount);
                const horizon = g.horizonMonths || 60;
                // Mini individual chart
                const maxBal = r.timeline.length > 0 ? Math.max(...r.timeline.map(t => t.balance), g.goal || 0, 1) : 1;
                const step = Math.max(1, Math.floor(r.timeline.length / 70));
                const pts = r.timeline.filter((_, idx) => idx % step === 0 || idx === r.timeline.length - 1);
                const pathD = pts.map((p, idx) => {
                  const x = (p.month / Math.max(horizon, 1)) * 100;
                  const y = 100 - (p.balance / maxBal) * 100;
                  return `${idx === 0 ? "M" : "L"} ${x} ${y}`;
                }).join(" ");

                return (
                  <div key={g.id} style={{ padding: "14px 16px", borderRadius: 12, background: "#081410", border: `1px solid ${g.color}22` }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                      <span style={{ fontSize: 22 }}>{g.icon}</span>
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 14, fontWeight: 700, margin: 0, color: "#d0f0e0" }}>{g.name}</p>
                        <p style={{ fontSize: 10, color: "#4a7a60", margin: 0 }}>Aporte: {fmt(monthlyShare)}/mes · Rendimiento: {g.eaRate}% E.A. · Horizonte: {horizon} meses</p>
                      </div>
                    </div>

                    {/* Individual chart */}
                    <div style={{ position: "relative", height: 70, marginBottom: 4 }}>
                      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: "100%", height: "100%" }}>
                        <path d={pathD} fill="none" stroke={g.color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                        {/* area fill */}
                        {pts.length > 1 && (
                          <path d={pathD + ` L ${(pts[pts.length-1].month / Math.max(horizon, 1)) * 100} 100 L ${(pts[0].month / Math.max(horizon, 1)) * 100} 100 Z`}
                            fill={g.color} opacity="0.08" />
                        )}
                        {g.goal > 0 && (
                          <line x1="0" x2="100" y1={100 - (g.goal / maxBal) * 100} y2={100 - (g.goal / maxBal) * 100}
                            stroke={g.color} strokeWidth="0.5" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" opacity="0.5" />
                        )}
                      </svg>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#3a6050", marginBottom: 10 }}>
                      <span>Hoy</span>
                      {g.goal > 0 && <span style={{ color: g.color, opacity: 0.6 }}>── Meta: {fmt(g.goal)}</span>}
                      <span>{dateFromMonth(horizon)}</span>
                    </div>

                    {/* Progress bar */}
                    {g.goal > 0 && (
                      <div style={{ marginBottom: 8 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginBottom: 3 }}>
                          <span style={{ color: "#4a7a60" }}>Progreso</span>
                          <span style={{ color: g.color, fontWeight: 700 }}>{fmt(r.finalBalance)} / {fmt(g.goal)}</span>
                        </div>
                        <div style={{ height: 8, borderRadius: 4, background: "#0d2018", overflow: "hidden" }}>
                          <div style={{ height: "100%", borderRadius: 4, background: `linear-gradient(90deg, ${g.color}, ${g.color}88)`, width: `${Math.min(100, (r.finalBalance / g.goal) * 100)}%` }} />
                        </div>
                      </div>
                    )}

                    {/* Stats */}
                    <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                      <div>
                        <p style={{ fontSize: 10, color: "#4a7a60", margin: 0 }}>Saldo al mes {horizon}</p>
                        <p style={{ fontSize: 16, fontWeight: 800, color: g.color, margin: 0 }}>{fmt(r.finalBalance)}</p>
                      </div>
                      {r.monthsToGoal && (
                        <div>
                          <p style={{ fontSize: 10, color: "#4a7a60", margin: 0 }}>Meta alcanzada</p>
                          <p style={{ fontSize: 16, fontWeight: 800, color: "#38d9a9", margin: 0 }}>{r.monthsToGoal} meses</p>
                          <p style={{ fontSize: 9, color: "#3a6050", margin: 0 }}>{dateFromMonth(r.monthsToGoal)}</p>
                        </div>
                      )}
                      {g.goal > 0 && !r.monthsToGoal && (
                        <div>
                          <p style={{ fontSize: 10, color: "#4a7a60", margin: 0 }}>Estado</p>
                          <p style={{ fontSize: 12, fontWeight: 700, color: "#fbbf24", margin: 0 }}>No se alcanza en {horizon} meses</p>
                        </div>
                      )}
                      <div>
                        <p style={{ fontSize: 10, color: "#4a7a60", margin: 0 }}>Intereses ganados</p>
                        <p style={{ fontSize: 14, fontWeight: 700, color: "#5b9cf6", margin: 0 }}>{fmt(r.finalBalance - (g.current || 0) - (monthlyShare * horizon))}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tip */}
        <div style={{ ...card, background: "linear-gradient(135deg, #0e1726, #0a1a30)", border: "1px solid #1a3050" }}>
          <div style={{ fontSize: 12, color: "#7a8ba8", lineHeight: 1.75 }}>
            {strategy === "avalanche" ? (
              <><strong style={{ color: "#5b9cf6" }}>Avalancha:</strong> El abono extra ataca la deuda con mayor tasa. <strong style={{ color: "#38d9a9" }}>Minimiza intereses totales.</strong></>
            ) : (
              <><strong style={{ color: "#5b9cf6" }}>Bola de nieve:</strong> El abono extra ataca la deuda con menor saldo. <strong style={{ color: "#fbbf24" }}>Victorias rápidas</strong> que mantienen la motivación.</>
            )}
            {savings.length > 0 && (
              <> Del dinero restante, el <strong style={{ color: "#22c55e" }}>{savingsPct}%</strong> se distribuye entre tus metas de ahorro según la asignación de cada una.</>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
