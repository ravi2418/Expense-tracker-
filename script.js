// === Helper to grab element by ID quickly ===
const $ = (id) => document.getElementById(id);

// Format number into Indian rupee format with two decimals
const formatCurrency = (num) => {
  const n = parseFloat(num) || 0;
  return "₹" + n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

// Get today in YYYY-MM-DD for default date
const todayISO = new Date().toISOString().slice(0, 10);

// Safe localStorage get/set
const loadFromStorage = (key, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v !== null ? v : fallback;
  } catch {
    return fallback;
  }
};
const saveToStorage = (key, value) => {
  localStorage.setItem(key, JSON.stringify(value));
};

// --- State ---
let transactions = [];
let editingId = null;
let budget = 0;

// --- DOM refs ---
const balanceEl = $("balance");
const incomeEl = $("income");
const expenseEl = $("expense");
const tbody = $("transactions-tbody");
const form = $("transaction-form");
const descInput = $("description");
const amountInput = $("amount");
const categoryInput = $("category");
const typeInput = $("type");
const dateInput = $("date");
const submitBtn = $("submit-btn");
const cancelEditBtn = $("cancel-edit");
const searchInput = $("search-input");
const budgetInput = $("budget-input");
const setBudgetBtn = $("set-budget");
const budgetProgress = $("budget-progress");
const budgetText = $("budget-text");
const themeChoice = $("theme-choice");
const addQuickBtn = $("add-quick");

// Charts
let categoryChart = null;
let trendChart = null;

// === Initialization ===
function init() {
  loadTheme(); // apply last theme
  loadState(); // load saved transactions/budget
  dateInput.value = todayISO;
  renderList(); // paint UI
  bindEvents(); // wire up listeners
}

// Load from localStorage into state
function loadState() {
  transactions = loadFromStorage("txns", []);
  budget = loadFromStorage("budget", 0);
  if (budget > 0) updateBudgetDisplay();
}

// Persist state
function persist() {
  saveToStorage("txns", transactions);
  saveToStorage("budget", budget);
}

// Reset form to add mode
function resetForm() {
  form.reset();
  dateInput.value = todayISO;
  editingId = null;
  submitBtn.textContent = "Add Transaction";
  cancelEditBtn.classList.add("hidden");
}

// Generate a random unique ID
function generateID() {
  return "_" + Math.random().toString(36).substring(2, 9);
}

// === Summary calculation ===
function calculateSummary() {
  let income = 0,
    expense = 0;
  transactions.forEach((t) => {
    if (t.type === "income") income += t.amount;
    else expense += t.amount;
  });
  balanceEl.textContent = formatCurrency(income - expense);
  incomeEl.textContent = formatCurrency(income);
  expenseEl.textContent = formatCurrency(expense);
}

// Category badge colors
const CATEGORY_COLOR_MAP = {
  Food: 25,
  Transport: 200,
  Entertainment: 290,
  Shopping: 340,
  Salary: 140,
  Other: 45,
};
function makeCategoryBadge(cat) {
  const hue = CATEGORY_COLOR_MAP[cat] ?? 210;
  const span = document.createElement("span");
  span.className = "category-badge";
  span.textContent = cat;
  span.style.background = `hsl(${hue}, 75%, 55%)`;
  return span;
}

// Render single transaction row
function renderTransactionRow(t) {
  const tr = document.createElement("tr");
  tr.dataset.id = t.id;

  // Description
  const descTd = document.createElement("td");
  descTd.textContent = t.description;

  // Amount with color pill
  const amtTd = document.createElement("td");
  const amtSpan = document.createElement("span");
  amtSpan.className = `amount-pill ${t.type === "expense" ? "expense" : "income"}`;
  amtSpan.textContent = formatCurrency(t.amount);
  amtTd.appendChild(amtSpan);

  // Category badge
  const catTd = document.createElement("td");
  catTd.appendChild(makeCategoryBadge(t.category));

  // Type
  const typeTd = document.createElement("td");
  typeTd.textContent = t.type;

  // Date
  const dateTd = document.createElement("td");
  dateTd.textContent = t.date;

  // Actions
  const actionsTd = document.createElement("td");
  const editBtn = document.createElement("button");
  editBtn.className = "action-btn";
  editBtn.setAttribute("aria-label", "Edit transaction");
  editBtn.textContent = "✏️";
  editBtn.addEventListener("click", () => startEdit(t.id));
  const deleteBtn = document.createElement("button");
  deleteBtn.className = "action-btn";
  deleteBtn.setAttribute("aria-label", "Delete transaction");
  deleteBtn.textContent = "🗑️";
  deleteBtn.addEventListener("click", () => deleteTransaction(t.id));
  actionsTd.append(editBtn, deleteBtn);

  tr.append(descTd, amtTd, catTd, typeTd, dateTd, actionsTd);
  return tr;
}

// Render list with filter
function renderList(filter = "") {
  tbody.innerHTML = "";
  const term = filter.trim().toLowerCase();
  const filtered = [...transactions]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .filter((t) => {
      if (!term) return true;
      return (
        t.description.toLowerCase().includes(term) ||
        t.category.toLowerCase().includes(term)
      );
    });

  filtered.forEach((t) => tbody.appendChild(renderTransactionRow(t)));
  calculateSummary();
  updateCharts();
  updateBudgetDisplay();
}

// === CRUD ===
function addTransaction(txn) {
  transactions.push(txn);
  persist();
  renderList(searchInput.value);
}
function deleteTransaction(id) {
  transactions = transactions.filter((t) => t.id !== id);
  persist();
  renderList(searchInput.value);
}
function startEdit(id) {
  const t = transactions.find((x) => x.id === id);
  if (!t) return;
  editingId = id;
  descInput.value = t.description;
  amountInput.value = t.amount;
  categoryInput.value = t.category;
  typeInput.value = t.type;
  dateInput.value = t.date;
  submitBtn.textContent = "Save Changes";
  cancelEditBtn.classList.remove("hidden");
}
function applyEdit() {
  const index = transactions.findIndex((x) => x.id === editingId);
  if (index === -1) return;
  transactions[index] = {
    ...transactions[index],
    description: descInput.value.trim(),
    amount: parseFloat(amountInput.value),
    category: categoryInput.value,
    type: typeInput.value,
    date: dateInput.value,
  };
  persist();
  renderList(searchInput.value);
  resetForm();
}

// === Charts & Analysis ===
function formatPercent(value) {
  return (value * 100).toFixed(1) + "%";
}

function updateCharts() {
  // Category aggregations
  const categoryData = {};
  const categoryCounts = {};
  let totalExpense = 0;

  // Monthly income+expense
  const monthly = {};

  transactions.forEach((t) => {
    if (t.type === "expense") {
      categoryData[t.category] = (categoryData[t.category] || 0) + t.amount;
      categoryCounts[t.category] = (categoryCounts[t.category] || 0) + 1;
      totalExpense += t.amount;
    }
    const mkey = t.date.slice(0, 7);
    if (!monthly[mkey]) monthly[mkey] = { income: 0, expense: 0 };
    monthly[mkey][t.type] += t.amount;
  });

  // Pie chart: spending by category
  const catLabels = Object.keys(categoryData);
  const catValues = Object.values(categoryData);
  if (categoryChart) categoryChart.destroy();
  const ctxCat = $("categoryChart").getContext("2d");
  categoryChart = new Chart(ctxCat, {
    type: "pie",
    data: {
      labels: catLabels,
      datasets: [
        {
          data: catValues,
          backgroundColor: catLabels.map((_, i) => `hsl(${(i * 50) % 360},70%,55%)`),
          hoverOffset: 6,
        },
      ],
    },
    options: {
      plugins: {
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const val = ctx.raw;
              const percent = totalExpense ? val / totalExpense : 0;
              return `${ctx.label}: ${formatCurrency(val)} (${formatPercent(percent)})`;
            },
          },
        },
      },
    },
  });

  // Category breakdown details table
  const detailsContainer = $("category-details");
  if (catLabels.length === 0) {
    detailsContainer.innerHTML = "<div class='small'>No expense data to show.</div>";
  } else {
    let tableHtml = `
      <table>
        <thead>
          <tr>
            <th>Category</th>
            <th>Total Spent</th>
            <th>Transactions</th>
            <th>Avg per Txn</th>
            <th>% of Expense</th>
          </tr>
        </thead>
        <tbody>
    `;
    catLabels.forEach((cat) => {
      const total = categoryData[cat];
      const count = categoryCounts[cat];
      const avg = count ? total / count : 0;
      const percent = totalExpense ? total / totalExpense : 0;
      tableHtml += `
        <tr>
          <td>${cat}</td>
          <td>${formatCurrency(total)}</td>
          <td>${count}</td>
          <td>${formatCurrency(avg)}</td>
          <td>${formatPercent(percent)}</td>
        </tr>
      `;
    });
    tableHtml += `</tbody></table>`;
    detailsContainer.innerHTML = tableHtml;
  }

  // Monthly trend (income, expense, net)
  const sortedMonths = Object.keys(monthly).sort();
  const recentMonths = sortedMonths.slice(-6);
  const incomes = recentMonths.map((m) => monthly[m].income || 0);
  const expenses = recentMonths.map((m) => monthly[m].expense || 0);
  const nets = recentMonths.map((m, i) => incomes[i] - expenses[i]);

  if (trendChart) trendChart.destroy();
  const ctxTrend = $("trendChart").getContext("2d");
  trendChart = new Chart(ctxTrend, {
    data: {
      labels: recentMonths,
      datasets: [
        {
          type: "bar",
          label: "Income",
          data: incomes,
          backgroundColor: "rgba(0,245,160,0.8)",
          stack: "group1",
        },
        {
          type: "bar",
          label: "Expense",
          data: expenses,
          backgroundColor: "rgba(255,107,107,0.8)",
          stack: "group1",
        },
        {
          type: "line",
          label: "Net",
          data: nets,
          borderColor: "rgba(255, 215, 0, 0.85)",
          backgroundColor: "rgba(255,215,0,0.2)",
          tension: 0.3,
          pointRadius: 5,
          pointHoverRadius: 7,
          yAxisID: "y",
        },
      ],
    },
    type: "bar",
    options: {
      responsive: true,
      interaction: { mode: "index", intersect: false },
      scales: {
        y: {
          ticks: {
            callback: (v) => "₹" + v,
          },
          position: "left",
        },
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const label = ctx.dataset.label;
              const val = ctx.parsed.y != null ? ctx.parsed.y : ctx.parsed;
              return `${label}: ${formatCurrency(val)}`;
            },
          },
        },
      },
    },
  });

  // Text summary for monthly trend
  const summaryEl = $("monthly-summary");
  if (recentMonths.length === 0) {
    summaryEl.textContent = "No monthly data yet.";
  } else {
    const netsCopy = nets.slice();
    const latestNet = netsCopy[netsCopy.length - 1];
    const prevNet = netsCopy.length >= 2 ? netsCopy[netsCopy.length - 2] : 0;
    const change = prevNet !== 0 ? (latestNet - prevNet) / Math.abs(prevNet) : 0;
    const avgSavings = netsCopy.reduce((s, v) => s + v, 0) / netsCopy.length;

    // Best and worst month
    let bestIdx = 0,
      worstIdx = 0;
    netsCopy.forEach((v, i) => {
      if (v > netsCopy[bestIdx]) bestIdx = i;
      if (v < netsCopy[worstIdx]) worstIdx = i;
    });
    const bestMonth = recentMonths[bestIdx];
    const worstMonth = recentMonths[worstIdx];

    let msg = `Latest (${recentMonths[recentMonths.length - 1]}): `;
    if (latestNet >= 0) {
      msg += `You saved ${formatCurrency(latestNet)} `;
    } else {
      msg += `You overspent by ${formatCurrency(Math.abs(latestNet))} `;
    }
    if (recentMonths.length >= 2) {
      const upDown = change >= 0 ? "↑" : "↓";
      msg += `(${upDown} ${Math.abs((change * 100).toFixed(1))}% from previous). `;
    }
    msg += `Average monthly net: ${formatCurrency(avgSavings)}. `;
    msg += `Best month: ${bestMonth} (${formatCurrency(netsCopy[bestIdx])}), `;
    msg += `Worst month: ${worstMonth} (${formatCurrency(netsCopy[worstIdx])}).`;

    summaryEl.innerHTML = msg;
  }
}

// === Budget display ===
function updateBudgetDisplay() {
  const totalExpense = transactions
    .filter((t) => t.type === "expense")
    .reduce((sum, t) => sum + t.amount, 0);
  if (budget > 0) {
    const percent = Math.min(100, (totalExpense / budget) * 100);
    budgetProgress.style.width = percent + "%";
    budgetText.textContent = `Used ${formatCurrency(totalExpense)} of ${formatCurrency(
      budget
    )} (${percent.toFixed(1)}%)`;
  } else {
    budgetProgress.style.width = "0%";
    budgetText.textContent = "No budget set";
  }
}

// === Theme logic ===
const storedTheme = localStorage.getItem("theme") || "cyberpunk-neon";
function applyTheme(name) {
  document.documentElement.setAttribute("data-theme", name);
  localStorage.setItem("theme", name);
  if (themeChoice) themeChoice.value = name;
}
function loadTheme() {
  applyTheme(storedTheme);
}

// === Event binding ===
function bindEvents() {
  // Add or edit transaction
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const description = descInput.value.trim();
    const amount = parseFloat(amountInput.value);
    const category = categoryInput.value;
    const type = typeInput.value;
    const date = dateInput.value;
    if (!description || isNaN(amount) || !category || !type || !date) return;

    if (editingId) {
      applyEdit();
    } else {
      addTransaction({
        id: generateID(),
        description,
        amount,
        category,
        type,
        date,
      });
      resetForm();
    }
  });

  // Cancel edit
  cancelEditBtn.addEventListener("click", resetForm);

  // Live search
  searchInput.addEventListener("input", () => {
    renderList(searchInput.value);
  });

  // Set budget
  setBudgetBtn.addEventListener("click", () => {
    const val = parseFloat(budgetInput.value);
    if (!isNaN(val) && val >= 0) {
      budget = val;
      persist();
      updateBudgetDisplay();
      budgetInput.value = "";
    }
  });

  // Theme selector change
  themeChoice.addEventListener("change", (e) => {
    applyTheme(e.target.value);
  });

  // Quick add scroll
  addQuickBtn.addEventListener("click", () => {
    document.getElementById("description").focus();
    window.location.hash = "#add";
  });
}

// Start app after DOM loaded
window.addEventListener("DOMContentLoaded", init);
