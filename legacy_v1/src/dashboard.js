(function () {
  const STORAGE_KEY = "token-dashboard-v1";
  const colors = {
    "GPT Business": "#1f8a70",
    Codex: "#4667d5"
  };

  const today = new Date();
  const currentMonth = today.toISOString().slice(0, 7);

  const demoEntries = [
    entry("GPT Business", `${currentMonth}-01`, 124000, 39000, "Support summary"),
    entry("Codex", `${currentMonth}-02`, 82000, 56000, "Frontend fix"),
    entry("GPT Business", `${currentMonth}-04`, 214000, 91000, "Report draft"),
    entry("Codex", `${currentMonth}-05`, 168000, 143000, "Import refactor"),
    entry("GPT Business", `${currentMonth}-08`, 98000, 33000, "Meeting notes"),
    entry("Codex", `${currentMonth}-11`, 242000, 177000, "Automation script"),
    entry("GPT Business", `${currentMonth}-14`, 186000, 77000, "Contract review"),
    entry("Codex", `${currentMonth}-17`, 136000, 99000, "UI update"),
    entry("GPT Business", `${currentMonth}-21`, 151000, 46000, "Tax Q&A"),
    entry("Codex", `${currentMonth}-24`, 194000, 151000, "Test repair")
  ];

  const state = loadState();
  const els = {
    monthSelect: document.getElementById("monthSelect"),
    usageForm: document.getElementById("usageForm"),
    productInput: document.getElementById("productInput"),
    dateInput: document.getElementById("dateInput"),
    inputTokens: document.getElementById("inputTokens"),
    outputTokens: document.getElementById("outputTokens"),
    noteInput: document.getElementById("noteInput"),
    businessLimit: document.getElementById("businessLimit"),
    codexLimit: document.getElementById("codexLimit"),
    totalTokens: document.getElementById("totalTokens"),
    totalDelta: document.getElementById("totalDelta"),
    businessTokens: document.getElementById("businessTokens"),
    codexTokens: document.getElementById("codexTokens"),
    businessQuota: document.getElementById("businessQuota"),
    codexQuota: document.getElementById("codexQuota"),
    riskLevel: document.getElementById("riskLevel"),
    riskNote: document.getElementById("riskNote"),
    dailyAverage: document.getElementById("dailyAverage"),
    peakDay: document.getElementById("peakDay"),
    ioRatio: document.getElementById("ioRatio"),
    projectedTotal: document.getElementById("projectedTotal"),
    projectionLabel: document.getElementById("projectionLabel"),
    shareLabel: document.getElementById("shareLabel"),
    chartLegend: document.getElementById("chartLegend"),
    usageRows: document.getElementById("usageRows"),
    recordCount: document.getElementById("recordCount"),
    alertCard: document.querySelector(".alert-card"),
    usageChart: document.getElementById("usageChart"),
    shareChart: document.getElementById("shareChart")
  };

  els.monthSelect.value = state.month;
  els.dateInput.value = today.toISOString().slice(0, 10);
  els.businessLimit.value = state.limits["GPT Business"];
  els.codexLimit.value = state.limits.Codex;

  document.querySelectorAll(".segment").forEach(button => {
    button.addEventListener("click", () => {
      state.product = button.dataset.product;
      document.querySelectorAll(".segment").forEach(item => {
        item.classList.toggle("active", item === button);
      });
      render();
    });
  });

  els.monthSelect.addEventListener("change", () => {
    state.month = els.monthSelect.value || currentMonth;
    saveState();
    render();
  });

  els.businessLimit.addEventListener("change", () => updateLimit("GPT Business", els.businessLimit.value));
  els.codexLimit.addEventListener("change", () => updateLimit("Codex", els.codexLimit.value));

  els.usageForm.addEventListener("submit", event => {
    event.preventDefault();
    state.entries.push(entry(
      els.productInput.value,
      els.dateInput.value,
      Number(els.inputTokens.value),
      Number(els.outputTokens.value),
      els.noteInput.value.trim()
    ));
    els.inputTokens.value = "";
    els.outputTokens.value = "";
    els.noteInput.value = "";
    saveState();
    render();
  });

  document.getElementById("resetDemoBtn").addEventListener("click", () => {
    state.entries = demoEntries.map(item => ({ ...item }));
    saveState();
    render();
  });

  document.getElementById("exportCsvBtn").addEventListener("click", exportCsv);
  window.addEventListener("resize", renderCharts);

  render();

  function entry(product, date, input, output, note) {
    const id = window.crypto && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    return {
      id,
      product,
      date,
      input: Math.max(0, Number(input) || 0),
      output: Math.max(0, Number(output) || 0),
      note: note || ""
    };
  }

  function loadState() {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved) {
      return {
        month: saved.month || currentMonth,
        product: saved.product || "all",
        limits: {
          "GPT Business": Number(saved.limits && saved.limits["GPT Business"]) || 4000000,
          Codex: Number(saved.limits && saved.limits.Codex) || 5000000
        },
        entries: Array.isArray(saved.entries) ? saved.entries : []
      };
    }
    return {
      month: currentMonth,
      product: "all",
      limits: {
        "GPT Business": 4000000,
        Codex: 5000000
      },
      entries: demoEntries.map(item => ({ ...item }))
    };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function updateLimit(product, value) {
    state.limits[product] = Math.max(0, Number(value) || 0);
    saveState();
    render();
  }

  function visibleEntries() {
    return state.entries
      .filter(item => item.date.startsWith(state.month))
      .filter(item => state.product === "all" || item.product === state.product)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function monthEntries() {
    return state.entries.filter(item => item.date.startsWith(state.month));
  }

  function render() {
    saveState();
    renderSummary();
    renderLegend();
    renderTable();
    renderCharts();
  }

  function renderSummary() {
    const entries = monthEntries();
    const businessTotal = sum(entries.filter(item => item.product === "GPT Business"));
    const codexTotal = sum(entries.filter(item => item.product === "Codex"));
    const total = businessTotal + codexTotal;
    const inputTotal = entries.reduce((acc, item) => acc + item.input, 0);
    const outputTotal = entries.reduce((acc, item) => acc + item.output, 0);
    const activeDay = Math.min(today.getDate(), daysInMonth(state.month));
    const dailyAverage = total / Math.max(1, activeDay);
    const projected = dailyAverage * daysInMonth(state.month);
    const highest = highestDay(entries);
    const limitTotal = state.limits["GPT Business"] + state.limits.Codex;
    const projectedRate = limitTotal ? projected / limitTotal : 0;

    els.totalTokens.textContent = format(total);
    els.totalDelta.textContent = `${entries.length} records`;
    els.businessTokens.textContent = format(businessTotal);
    els.codexTokens.textContent = format(codexTotal);
    els.businessQuota.textContent = quotaText(businessTotal, state.limits["GPT Business"]);
    els.codexQuota.textContent = quotaText(codexTotal, state.limits.Codex);
    els.dailyAverage.textContent = format(Math.round(dailyAverage));
    els.peakDay.textContent = highest ? `${highest.date.slice(5)} - ${format(highest.total)}` : "0";
    els.ioRatio.textContent = `${format(inputTotal)} / ${format(outputTotal)}`;
    els.projectedTotal.textContent = format(Math.round(projected));
    els.projectionLabel.textContent = `${state.month} month-end forecast`;
    els.shareLabel.textContent = `${format(businessTotal)} / ${format(codexTotal)}`;

    let risk = "normal";
    let label = "Normal";
    if (projectedRate >= 1) {
      risk = "danger";
      label = "Over quota";
    } else if (projectedRate >= 0.8) {
      risk = "warn";
      label = "Watch";
    }
    els.alertCard.dataset.risk = risk;
    els.riskLevel.textContent = label;
    els.riskNote.textContent = limitTotal
      ? `Forecast uses ${Math.round(projectedRate * 100)}% of monthly quota`
      : "No quota configured";
  }

  function renderLegend() {
    els.chartLegend.innerHTML = Object.keys(colors).map(product => (
      `<span><i style="background:${colors[product]}"></i>${product}</span>`
    )).join("");
  }

  function renderTable() {
    const entries = visibleEntries().slice().reverse();
    els.recordCount.textContent = `${entries.length} records`;
    if (!entries.length) {
      els.usageRows.innerHTML = `<tr class="empty-row"><td colspan="7">No records match this filter</td></tr>`;
      return;
    }
    els.usageRows.innerHTML = entries.map(item => `
      <tr>
        <td>${escapeHtml(item.date)}</td>
        <td><span class="product-pill ${item.product === "Codex" ? "codex" : "business"}">${escapeHtml(item.product)}</span></td>
        <td>${format(item.input)}</td>
        <td>${format(item.output)}</td>
        <td><strong>${format(item.input + item.output)}</strong></td>
        <td>${escapeHtml(item.note || "-")}</td>
        <td><button class="delete-btn" type="button" data-id="${item.id}">Delete</button></td>
      </tr>
    `).join("");
    els.usageRows.querySelectorAll(".delete-btn").forEach(button => {
      button.addEventListener("click", () => {
        state.entries = state.entries.filter(item => item.id !== button.dataset.id);
        saveState();
        render();
      });
    });
  }

  function renderCharts() {
    drawUsageChart();
    drawShareChart();
  }

  function drawUsageChart() {
    const canvas = els.usageChart;
    const ctx = setupCanvas(canvas);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pad = { top: 24, right: 22, bottom: 38, left: 62 };
    const days = daysInMonth(state.month);
    const series = buildDailySeries(monthEntries(), days);
    const filteredProducts = state.product === "all" ? Object.keys(colors) : [state.product];
    const maxValue = Math.max(1, ...filteredProducts.flatMap(product => series[product]));

    ctx.clearRect(0, 0, width, height);
    drawGrid(ctx, width, height, pad, maxValue);

    filteredProducts.forEach(product => {
      ctx.beginPath();
      ctx.strokeStyle = colors[product];
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      series[product].forEach((value, index) => {
        const x = pad.left + (index / Math.max(1, days - 1)) * (width - pad.left - pad.right);
        const y = height - pad.bottom - (value / maxValue) * (height - pad.top - pad.bottom);
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });

    ctx.fillStyle = "#677386";
    ctx.font = "12px system-ui";
    ctx.textAlign = "center";
    for (let day = 1; day <= days; day += Math.ceil(days / 6)) {
      const x = pad.left + ((day - 1) / Math.max(1, days - 1)) * (width - pad.left - pad.right);
      ctx.fillText(String(day), x, height - 14);
    }
  }

  function drawGrid(ctx, width, height, pad, maxValue) {
    ctx.strokeStyle = "#e4e9f2";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#677386";
    ctx.font = "12px system-ui";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= 4; i += 1) {
      const y = pad.top + i * ((height - pad.top - pad.bottom) / 4);
      const value = maxValue - (maxValue * i / 4);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(compact(value), pad.left - 10, y);
    }
  }

  function drawShareChart() {
    const canvas = els.shareChart;
    const ctx = setupCanvas(canvas);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const entries = monthEntries();
    const businessTotal = sum(entries.filter(item => item.product === "GPT Business"));
    const codexTotal = sum(entries.filter(item => item.product === "Codex"));
    const total = businessTotal + codexTotal;
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.36;

    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = Math.max(22, radius * 0.28);
    ctx.lineCap = "round";

    if (!total) {
      ctx.strokeStyle = "#d9e0ea";
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      let start = -Math.PI / 2;
      [
        ["GPT Business", businessTotal],
        ["Codex", codexTotal]
      ].forEach(([product, value]) => {
        const end = start + (value / total) * Math.PI * 2;
        ctx.strokeStyle = colors[product];
        ctx.beginPath();
        ctx.arc(centerX, centerY, radius, start, end);
        ctx.stroke();
        start = end;
      });
    }

    ctx.fillStyle = "#17202a";
    ctx.font = "800 26px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(total ? `${Math.round((businessTotal / total) * 100)}%` : "0%", centerX, centerY - 8);
    ctx.fillStyle = "#677386";
    ctx.font = "13px system-ui";
    ctx.fillText("Business share", centerX, centerY + 22);
  }

  function setupCanvas(canvas) {
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.floor(rect.width * ratio));
    canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return ctx;
  }

  function buildDailySeries(entries, days) {
    const series = {
      "GPT Business": Array(days).fill(0),
      Codex: Array(days).fill(0)
    };
    entries.forEach(item => {
      const day = Number(item.date.slice(8, 10));
      if (day >= 1 && day <= days) {
        series[item.product][day - 1] += item.input + item.output;
      }
    });
    return series;
  }

  function highestDay(entries) {
    const totals = new Map();
    entries.forEach(item => totals.set(item.date, (totals.get(item.date) || 0) + item.input + item.output));
    return [...totals.entries()]
      .map(([date, total]) => ({ date, total }))
      .sort((a, b) => b.total - a.total)[0];
  }

  function sum(entries) {
    return entries.reduce((acc, item) => acc + item.input + item.output, 0);
  }

  function daysInMonth(month) {
    const [year, monthIndex] = month.split("-").map(Number);
    return new Date(year, monthIndex, 0).getDate();
  }

  function quotaText(total, limit) {
    return limit ? `${Math.round((total / limit) * 100)}% of ${format(limit)}` : "No quota configured";
  }

  function format(value) {
    return Math.round(value).toLocaleString("en-US");
  }

  function compact(value) {
    if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
    if (value >= 1000) return `${Math.round(value / 1000)}K`;
    return String(Math.round(value));
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    }[char]));
  }

  function exportCsv() {
    const rows = visibleEntries();
    const header = ["date", "product", "input_tokens", "output_tokens", "total_tokens", "note"];
    const csv = [
      header.join(","),
      ...rows.map(item => [
        item.date,
        item.product,
        item.input,
        item.output,
        item.input + item.output,
        item.note
      ].map(csvCell).join(","))
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `token-dashboard-${state.month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function csvCell(value) {
    return `"${String(value).replace(/"/g, '""')}"`;
  }
})();
