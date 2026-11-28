const socket = io();
const lotsElement = document.getElementById("lots");
const template = document.getElementById("lot-template");
const bidderInput = document.getElementById("bidder");
const message = document.getElementById("message");
const empty = document.getElementById("empty");
const lotForm = document.getElementById("lot-form");

bidderInput.value = localStorage.getItem("bybid-name") || "";
bidderInput.addEventListener("input", () => {
  localStorage.setItem("bybid-name", bidderInput.value.trim());
});

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.toggle("error", isError);
  clearTimeout(showMessage.timeout);
  showMessage.timeout = setTimeout(() => (message.textContent = ""), 4000);
}

function formatPrice(value) {
  return `${Number(value).toLocaleString("ru-RU")} ₽`;
}

function updateEmptyState() {
  const count = lotsElement.children.length;
  document.getElementById("lots-count").textContent = count;
  empty.classList.toggle("hidden", count > 0);
}

function renderLot(lot) {
  let card = document.getElementById(`lot-${lot._id}`);
  const isNew = !card;

  if (isNew) {
    card = template.content.firstElementChild.cloneNode(true);
    card.id = `lot-${lot._id}`;
  }

  const isFinished = new Date(lot.endsAt) <= new Date();
  card.dataset.endsAt = lot.endsAt;
  card.querySelector(".lot-title").textContent = lot.title;
  card.querySelector(".lot-year").textContent = `${lot.year} год`;
  card.querySelector(".lot-price").textContent = formatPrice(lot.currentPrice);
  card.querySelector(".lot-leader").textContent = lot.leader;

  const badge = card.querySelector(".live-badge");
  badge.textContent = isFinished ? "ЗАВЕРШЁН" : "LIVE";
  badge.classList.toggle("finished", isFinished);

  const bidForm = card.querySelector(".bid-form");
  const amountInput = bidForm.elements.amount;
  amountInput.min = lot.currentPrice + 1;
  amountInput.value = lot.currentPrice + 10000;
  amountInput.disabled = isFinished;
  bidForm.querySelector("button").disabled = isFinished;
  bidForm.onsubmit = (event) => {
    event.preventDefault();
    sendBid(lot._id, amountInput.value, bidForm.querySelector("button"));
  };

  const history = card.querySelector(".history-list");
  history.replaceChildren();
  const bids = [...lot.bids].reverse();
  if (!bids.length) {
    const item = document.createElement("li");
    item.textContent = "Ставок ещё не было";
    history.append(item);
  }
  bids.forEach((bid) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const price = document.createElement("strong");
    name.textContent = bid.bidder;
    price.textContent = formatPrice(bid.amount);
    item.append(name, price);
    history.append(item);
  });

  if (isNew) lotsElement.prepend(card);
  updateTimer(card);
  updateEmptyState();
}

function sendBid(lotId, amount, button) {
  const bidder = bidderInput.value.trim();
  if (bidder.length < 2) {
    bidderInput.focus();
    showMessage("Сначала введите имя участника", true);
    return;
  }

  button.disabled = true;
  socket.timeout(5000).emit("place bid", { lotId, bidder, amount }, (error, response) => {
    button.disabled = false;
    if (error) {
      showMessage("Сервер не ответил. Попробуйте ещё раз.", true);
      return;
    }
    if (!response.ok) {
      showMessage(response.message, true);
      return;
    }
    renderLot(response.lot);
    showMessage(`Ставка принята: ${formatPrice(response.lot.currentPrice)}`);
  });
}

async function loadLots() {
  try {
    const response = await fetch("/api/lots");
    if (!response.ok) throw new Error("Ошибка загрузки");
    const lots = await response.json();
    lots.reverse().forEach(renderLot);
  } catch (error) {
    showMessage("Не удалось загрузить лоты", true);
  }
}

lotForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(lotForm));

  try {
    const response = await fetch("/api/lots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Ошибка создания лота");

    renderLot(result);
    lotForm.reset();
    lotForm.elements.year.value = 2020;
    lotForm.elements.startPrice.value = 500000;
    lotForm.classList.add("hidden");
    showMessage("Автомобиль выставлен на торги");
  } catch (error) {
    showMessage(error.message, true);
  }
});

document.getElementById("toggle-form").addEventListener("click", () => {
  lotForm.classList.toggle("hidden");
});

function updateTimer(card) {
  const remaining = new Date(card.dataset.endsAt) - Date.now();
  const timer = card.querySelector(".lot-timer");

  if (remaining <= 0) {
    timer.textContent = "Торги окончены";
    card.querySelectorAll("button, input").forEach((element) => (element.disabled = true));
    const badge = card.querySelector(".live-badge");
    badge.textContent = "ЗАВЕРШЁН";
    badge.classList.add("finished");
    return;
  }

  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  timer.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

setInterval(() => {
  document.querySelectorAll(".lot-card").forEach(updateTimer);
}, 1000);

socket.on("connect", () => {
  document.getElementById("connection-text").textContent = "Онлайн";
  document.getElementById("connection-dot").className = "dot online";
});

socket.on("disconnect", () => {
  document.getElementById("connection-text").textContent = "Нет соединения";
  document.getElementById("connection-dot").className = "dot offline";
});

socket.on("new bid", (lot) => {
  renderLot(lot);
  showMessage(`${lot.leader}: новая ставка ${formatPrice(lot.currentPrice)}`);
});

socket.on("lot created", renderLot);
loadLots();
