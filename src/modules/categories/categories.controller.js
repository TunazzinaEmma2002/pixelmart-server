function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toSlug(str) {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function listCategories(req, res, next) {
  try {
    const db = req.app.locals.db || (await req.app.locals.getDb?.());
    if (!db) {
      return res.status(500).json({ message: "Database connection unavailable" });
    }
    const rows = await db.collection("categories").find({ active: true }).toArray();
    return res.status(200).json({ data: rows });
  } catch (err) {
    next(err);
  }
}

export async function createAdminCategory(req, res, next) {
  try {
    const db = req.app.locals.db || (await req.app.locals.getDb?.());
    if (!db) {
      return res.status(500).json({ message: "Database connection unavailable" });
    }

    const rawName = String(req.body?.name ?? "").trim();
    if (!rawName) {
      return res.status(400).json({ message: "Category name is required" });
    }

    const slug = req.body?.slug ? toSlug(String(req.body.slug)) : toSlug(rawName);
    const active = typeof req.body?.active === "boolean" ? req.body.active : true;

    const existing = await db.collection("categories").findOne({
      $or: [
        { name: { $regex: new RegExp(`^${escapeRegex(rawName)}$`, "i") } },
        { slug },
      ],
    });

    if (existing) {
      return res.status(409).json({ message: "Category already exists" });
    }

    const doc = {
      name: rawName,
      slug,
      active,
      createdAt: new Date(),
    };

    const result = await db.collection("categories").insertOne(doc);

    return res.status(201).json({
      data: {
        _id: result.insertedId,
        ...doc,
      },
    });
  } catch (err) {
    next(err);
  }
}
