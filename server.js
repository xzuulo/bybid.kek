import express from "express";
import mongoose from "mongoose";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import { MONGO_URL, PORT } from "./config.js";
import lotSchema from "./schemas/lot.js";

const app = express();
const server = createServer(app);
const io = new Server(server);
const Lot = mongoose.model("Lot", lotSchema);
const currentDir = dirname(fileURLToPath(import.meta.url));

app.use(express.json());
app.use(express.static(join(currentDir, "public")));

app.get("/", (req, res) => {
  res.sendFile(join(currentDir, "public", "index.html"));
});

app.get("/api/lots", async (req, res) => {
  const lots = await Lot.find().sort({ createdAt: -1 });
  res.json(lots);
});

app.post("/api/lots", async (req, res) => {
  const { title, year, startPrice } = req.body;
  const lot = await Lot.create({
    title,
    year,
    startPrice,
    currentPrice: startPrice,
    endsAt: new Date(Date.now() + 5 * 60 * 1000),
  });

  io.emit("lot created", lot);
  res.status(201).json(lot);
});

async function placeBid({ lotId, bidder, amount }) {
  const price = Number(amount);
  const name = String(bidder || "").trim();

  if (!mongoose.isValidObjectId(lotId)) {
    throw new Error("Некорректный номер лота");
  }
  if (name.length < 2 || name.length > 30) {
    throw new Error("Введите имя от 2 до 30 символов");
  }
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error("Введите корректную ставку");
  }

  const lot = await Lot.findOneAndUpdate(
    {
      _id: lotId,
      currentPrice: { $lt: price },
      endsAt: { $gt: new Date() },
    },
    {
      currentPrice: price,
      leader: name,
      $push: {
        bids: {
          $each: [{ bidder: name, amount: price }],
          $slice: -5,
        },
      },
    },
    { new: true, runValidators: true },
  );

  if (!lot) {
    throw new Error("Лот завершён или ставка должна быть выше текущей цены");
  }

  return lot;
}

app.post("/api/lots/:id/bids", async (req, res) => {
  try {
    const lot = await placeBid({
      lotId: req.params.id,
      bidder: req.body.bidder,
      amount: req.body.amount,
    });
    io.emit("new bid", lot);
    res.json(lot);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

io.on("connection", (socket) => {
  console.log("user connected");

  socket.on("place bid", async (data, callback) => {
    try {
      const lot = await placeBid(data);
      io.emit("new bid", lot);
      if (callback) callback({ ok: true, lot });
    } catch (error) {
      if (callback) callback({ ok: false, message: error.message });
    }
  });

  socket.on("disconnect", () => {
    console.log("user disconnected");
  });
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(400).json({ message: error.message || "Ошибка сервера" });
});

async function createStartLots() {
  if (await Lot.countDocuments()) return;

  await Lot.create([
    {
      title: "BMW 320i",
      year: 2019,
      startPrice: 1450000,
      currentPrice: 1450000,
      endsAt: new Date(Date.now() + 10 * 60 * 1000),
    },
    {
      title: "Kia Rio",
      year: 2021,
      startPrice: 980000,
      currentPrice: 980000,
      endsAt: new Date(Date.now() + 8 * 60 * 1000),
    },
    {
      title: "Volkswagen Polo",
      year: 2018,
      startPrice: 820000,
      currentPrice: 820000,
      endsAt: new Date(Date.now() + 6 * 60 * 1000),
    },
  ]);
}

try {
  await mongoose.connect(MONGO_URL);
  console.log("База данных подключена");
  await createStartLots();

  server.listen(PORT, () => {
    console.log(`server running at http://localhost:${PORT}`);
  });
} catch (error) {
  console.error("Ошибка запуска:", error);
  process.exit(1);
}
