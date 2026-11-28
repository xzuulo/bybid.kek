import mongoose from "mongoose";

const bidSchema = new mongoose.Schema(
  {
    bidder: { type: String, required: true, trim: true, maxlength: 30 },
    amount: { type: Number, required: true, min: 1 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const lotSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 60 },
    year: { type: Number, required: true, min: 1950, max: 2100 },
    startPrice: { type: Number, required: true, min: 1000 },
    currentPrice: { type: Number, required: true, min: 1000 },
    leader: { type: String, default: "Пока нет" },
    endsAt: { type: Date, required: true },
    bids: { type: [bidSchema], default: [] },
  },
  { timestamps: true },
);

export default lotSchema;
