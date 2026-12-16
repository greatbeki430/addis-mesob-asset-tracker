// ============================================================
// FILE:   backend/src/controllers/asset.controller.js
// STATUS: UPDATED - existing file, replace its whole content with this
// ============================================================
const Asset = require("../models/Asset");
const Employee = require("../models/Employee");
const GateLog = require("../models/GateLog");
const ApiError = require("../utils/ApiError");
const asyncHandler = require("../utils/asyncHandler");
const { escapeRegex, parsePagination, buildMeta } = require("../utils/helpers");
const { extractCandidates, MAX_CODE } = require("../utils/scanCodes");

// Fields of the assigned owner that the front end needs (name card, active check)
const OWNER_FIELDS = "employeeId fullName department phone isActive";

// The owner must be a real, active employee (only checked when it is being set / changed)
const ensureOwner = async (employeeId) => {
  if (!employeeId) return;
  const owner = await Employee.findOne({ _id: employeeId, isActive: true });
  if (!owner) throw new ApiError(404, "employee.inactiveOrMissing");
};

// GET /api/assets
exports.listAssets = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = {};

  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.type) filter.type = String(req.query.type);
  if (req.query.isActive === "true") filter.isActive = true;
  if (req.query.isActive === "false") filter.isActive = false;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(String(req.query.q).trim()), "i");
    filter.$or = [
      { serialNumber: rx },
      { assetTag: rx },
      { brand: rx },
      { model: rx },
    ];
  }

  const [items, total] = await Promise.all([
    Asset.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("assignedTo", OWNER_FIELDS),
    Asset.countDocuments(filter),
  ]);

  res.json({ success: true, data: items, meta: buildMeta(total, page, limit) });
});

// GET /api/assets/lookup/:code
// Used by the gate desk. :code can be typed by hand OR be the raw text of a scanned QR code / barcode:
// a serial number, an asset tag, a manufacturer URL, "S/N: ..." text or JSON (see utils/scanCodes.js).
exports.lookupAsset = asyncHandler(async (req, res) => {
  const raw = String(req.params.code ?? "");
  const candidates = extractCandidates(raw);

  let asset = null;
  let matchedCode = null;
  if (candidates.length) {
    const found = await Asset.find({
      $or: [
        { serialNumber: { $in: candidates } },
        { assetTag: { $in: candidates } },
      ],
    }).populate("assignedTo", OWNER_FIELDS);
    // Best (earliest) candidate wins; a serial match beats an asset-tag match for the same code
    for (const code of candidates) {
      asset =
        found.find((a) => a.serialNumber === code) ||
        found.find((a) => a.assetTag === code) ||
        null;
      if (asset) {
        matchedCode = code;
        break;
      }
    }
  }

  if (!asset) {
    // Show the most likely code (not a whole URL) in the "not registered" message
    const code = candidates[0] || raw.trim().slice(0, MAX_CODE).toUpperCase();
    throw new ApiError(404, "asset.notFoundCode", { code });
  }

  let openLog = null;
  if (asset.status === "checked_out") {
    openLog = await GateLog.findOne({
      asset: asset._id,
      status: "OUT",
    }).populate("checkOutBy", "fullName");
  }

  // How many other items the owner already has outside (shown as a hint at the gate)
  const ownerItemsOut = asset.assignedTo
    ? await GateLog.countDocuments({
        employee: asset.assignedTo._id,
        status: "OUT",
      })
    : 0;

  res.json({
    success: true,
    data: { asset, openLog, matchedCode, ownerItemsOut },
  });
});

// POST /api/assets
exports.createAsset = asyncHandler(async (req, res) => {
  await ensureOwner(req.body.assignedTo);
  const asset = await Asset.create(req.body);
  await asset.populate("assignedTo", OWNER_FIELDS);
  res.status(201).json({ success: true, data: asset });
});

// PATCH /api/assets/:id
exports.updateAsset = asyncHandler(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw new ApiError(404, "asset.notFound");

  if (req.body.isActive === false && asset.status === "checked_out") {
    throw new ApiError(409, "asset.isOutside");
  }

  // Only validate the owner when it actually changes (an already-assigned owner who was
  // deactivated later must not block unrelated edits such as fixing a typo in the model)
  if (
    "assignedTo" in req.body &&
    String(req.body.assignedTo ?? "") !== String(asset.assignedTo ?? "")
  ) {
    await ensureOwner(req.body.assignedTo);
  }

  Object.assign(asset, req.body);
  await asset.save();
  await asset.populate("assignedTo", OWNER_FIELDS);
  res.json({ success: true, data: asset });
});

// DELETE /api/assets/:id  (soft delete - history must be preserved)
exports.deactivateAsset = asyncHandler(async (req, res) => {
  const asset = await Asset.findById(req.params.id);
  if (!asset) throw new ApiError(404, "asset.notFound");
  if (asset.status === "checked_out") {
    throw new ApiError(409, "asset.isOutside");
  }

  asset.isActive = false;
  await asset.save();
  res.json({ success: true, data: asset, message: req.t("asset.deactivated") });
});
